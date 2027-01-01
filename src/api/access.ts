import { Router, type Request } from "express";
import type { Membership, Trip, User } from "@prisma/client";
import { createHash } from "node:crypto";
import { db, type Tx, id, requireThat } from "./core";
import { z } from "zod";
export const router = Router();
export const hash = (v: string) => createHash("sha256").update(v).digest("hex");
export function page(r: Request) {
  const { offset, limit } = z
    .object({
      offset: z.coerce.number().int().nonnegative().default(0),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    })
    .parse(r.query);
  return { skip: offset, take: limit };
}
export async function lock(tx: Tx, tripId: string) {
  await tx.$queryRaw`SELECT id FROM trips WHERE id=${tripId}::uuid FOR UPDATE`;
}
export function audit(
  tx: Tx,
  tripId: string,
  actorId: string,
  action: string,
  entity: string,
  target: string,
) {
  return tx.audit.create({
    data: { tripId, actorId, action, entity, target, summary: {} },
  });
}
type Context = {
  tx: Tx;
  trip: Trip;
  actor: Membership;
  user: User;
  key: string;
  body: unknown;
  r: Request;
  afterCommit: (send: () => Promise<void>) => void;
};
async function parent(tx: Tx, resource: string, key: string) {
  const where = { id: key };
  switch (resource) {
    case "items":
      return (
        await tx.item.findUniqueOrThrow({ where, include: { list: true } })
      ).list.tripId;
    case "activities":
      return (
        await tx.activity.findUniqueOrThrow({ where, include: { day: true } })
      ).day.tripId;
    case "expenses":
      return (await tx.expense.findUniqueOrThrow({ where })).tripId;
    case "settlements":
      return (await tx.settlement.findUniqueOrThrow({ where })).tripId;
    case "reservations":
      return (await tx.reservation.findUniqueOrThrow({ where })).tripId;
    case "attachments":
      return (await tx.attachment.findUniqueOrThrow({ where })).tripId;
    default:
      throw Error("Unknown resource");
  }
}
export function route(
  method: "get" | "post" | "patch" | "delete",
  path: string,
  fn: (ctx: Context) => Promise<unknown>,
  owner = false,
) {
  const write = method !== "get",
    entity = path
      .split("/")
      .filter((s) => s && !s.startsWith(":"))
      .at(-1)!;
  router[method](path, async (r, s) => {
    const user: User = s.locals.user,
      key = r.params.key ? id.parse(r.params.key) : "";
    let deliver: (() => Promise<void>) | undefined;
    const result = await db.$transaction(
      async (tx) => {
        const tripId = r.params.trip
          ? id.parse(r.params.trip)
          : await parent(tx, path.split("/")[1], key);
        if (write) await lock(tx, tripId);
        const trip = await tx.trip.findUniqueOrThrow({
          where: { id: tripId, status: { not: "deleted" } },
          include: {
            memberships: { where: { userId: user.id, status: "active" } },
          },
        });
        const actor = trip.memberships[0];
        const taskToggle = method === "patch" && path === "/items/:key" &&
          typeof r.body?.done === "boolean" && Object.keys(r.body).length === 1;
        requireThat(
          actor &&
            (!owner || actor.role === "Owner") &&
            (!write || actor.role !== "Viewer" || entity === "leave" || taskToggle ||
              (method === "post" && path === "/trips/:trip/settlements")),
          403,
          "Access denied",
        );
        const ctx = { tx, trip, actor, user, key, body: r.body, r,
          afterCommit(send: () => Promise<void>) { deliver = send; },
        };
        if (!write) return fn(ctx);
        const needsToken = method === "post" &&
          (["expenses", "settlements"].includes(entity) || path === "/trips/:trip/plan/activities");
        const token = needsToken ? id.parse(r.get("Idempotency-Key")) : null;
        const digest = hash(JSON.stringify([path, r.body]));
        if (token) {
          const prev = await tx.mutation.findUnique({
            where: {
              tripId_userId_key: { tripId, userId: user.id, key: token },
            },
          });
          if (prev) {
            requireThat(prev.hash === digest, 409, "Retry payload changed");
            return prev.result;
          }
        }
        requireThat(
          trip.status === "active" ||
            (method === "delete" && entity === "trips"),
          409,
          "Trip is archived",
        );
        requireThat(
          r.get("If-Match") === String(trip.version),
          409,
          "Trip changed. Refresh and try again.",
        );
        const data = (await fn(ctx)) as {
          id: string;
          title?: string;
          question?: string;
          overlap?: boolean;
          assigneeId?: string | null;
          assignmentChanged?: boolean;
        };
        const removal = entity === "members" && method === "delete";
        const auditEntity =
          entity === "trips" && method === "patch" &&
          typeof r.body.budget === "number" && r.body.budget !== Number(trip.budget)
            ? "budget"
            : entity;
        const notify =
          auditEntity === "budget" ||
          (entity === "activities" && actor.role === "Owner") ||
          [
            "leave",
            "expenses",
            "checklists",
            "items",
            "reservations",
            "polls",
            "details",
          ].includes(entity);
        const assignee = entity === "items" ? data.assigneeId ?? null : null;
        const summary = removal
          ? JSON.stringify({ tripTitle: trip.title })
          : notify
            ? JSON.stringify({
                title: data.title ?? data.question,
                done: entity === "items" ? r.body?.done : undefined,
                completedByAssignee: taskToggle && assignee === actor.id || undefined,
                assignedTo: entity === "items" && (method === "post" || data.assignmentChanged)
                  ? assignee : undefined,
              })
            : "{}";
        const result = {
          ...(notify ? { id: data.id } : data),
          ...(data.overlap !== undefined ? { overlap: data.overlap } : {}),
          version: trip.version + 1,
        };
        await tx.$executeRaw`
          WITH bumped AS (
            UPDATE trips SET version=version+1 WHERE id=${tripId}::uuid RETURNING id
          )
          INSERT INTO audit_logs(id,"tripId","actorId",action,entity,target,summary)
          SELECT gen_random_uuid(), id, ${actor.id}::uuid, ${method}, ${auditEntity}, ${data.id}::uuid,
          CASE WHEN ${notify} THEN ${summary}::jsonb || jsonb_build_object('recipients', (
            SELECT jsonb_agg(m.id) FROM trip_members m
            WHERE m."tripId"=bumped.id AND m.status='active' AND m.id <> ${actor.id}::uuid
              AND (${actor.role === "Owner" && !taskToggle} OR m.role='Owner'
                OR (${actor.role === "Editor" && !taskToggle} AND m.id=${assignee}::uuid)
                OR (${entity === "expenses" && actor.role === "Editor"} AND EXISTS (
                  SELECT FROM expenses e WHERE e.id=${data.id}::uuid AND e."tripId"=bumped.id
                    AND (e."payerId"=m.id OR EXISTS (
                      SELECT FROM expense_splits x WHERE x."expenseId"=e.id AND x."memberId"=m.id
                    ))
                ))
                OR (${taskToggle && assignee === actor.id} AND m.role='Editor' AND m.id=(
                  SELECT a."actorId" FROM audit_logs a
                  WHERE a."tripId"=bumped.id AND a.entity='items' AND a.target=${data.id}::uuid
                    AND a.summary ? 'assignedTo'
                  ORDER BY a.created DESC, a.id DESC LIMIT 1
                )))
          )) ELSE ${summary}::jsonb END
          FROM bumped`;
        if (token)
          await tx.mutation.create({
            data: {
              tripId,
              userId: user.id,
              key: token,
              hash: digest,
              result,
              resourceId: data.id,
              status: "complete",
            },
          });
        return result;
      },
      {
        isolationLevel: write ? undefined : "RepeatableRead",
        timeout: 20000,
      },
    );
    if (deliver) {
      let emailAccepted = false;
      try {
        await deliver();
        emailAccepted = true;
      } catch {
        // The in-app invitation is already committed.
        console.warn("Trip invitation email could not be submitted");
      }
      return s.json({ ...(result as object), emailAccepted });
    }
    s.json(result);
  });
}
export async function member(tx: Tx, tripId: string, id: string) {
  const m = await tx.membership.findFirst({
    where: { id, tripId, status: "active" },
  });
  requireThat(m, 400, "Choose a member of this trip");
  return m;
}
