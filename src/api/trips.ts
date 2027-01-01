import { randomBytes } from "node:crypto";
import { z } from "zod";
import { type Tx, db, requireThat, id, role, minor } from "./core";
import { audit, hash, lock, member, page, route, router } from "./access";
import { date, ledger } from "./read";
import { tripFields } from "../shared/model";
import { covers } from "../shared/storage";
import { sendInvitation } from "../shared/mail";
import { itinerary } from "../shared/itinerary";
const fields = tripFields
  .extend({
    budget: minor,
    pic: z
      .number()
      .int()
      .refine((n) => covers.includes(n)),
    zone: z
      .string()
      .refine(
        (s) =>
          s === "UTC" ||
          Intl.supportedValuesOf("timeZone").includes(s) ||
          s === "Asia/Kolkata",
      ),
  })
  .strict()
  .refine((v) => v.start <= v.end && v.start >= "0001-01-01")
  .transform((v) => ({ ...v, start: new Date(v.start), end: new Date(v.end) }));
router.get("/trips", async (r, s) => {
  const userId = s.locals.user.id;
  const rows = await db.trip.findMany({
    ...page(r),
    where: {
      status: { not: "deleted" },
      memberships: { some: { userId, status: "active" } },
    },
    orderBy: [{ created: "desc" }, { id: "asc" }],
    include: {
      memberships: {
        where: { status: "active" },
        select: {
          id: true, userId: true, role: true,
          user: { select: { name: true, email: true } },
        },
      },
    },
  });
  s.json(
    rows.map(({ memberships, status, created, currency, ...t }) => ({
      ...t,
      currency,
      created,
      budget: Number(t.budget),
      start: date(t.start),
      end: date(t.end),
      archived: status === "archived",
      myMemberId: memberships.find((m) => m.userId === userId)!.id,
      members: memberships.map((m) => ({
        id: m.id,
        name: m.user.name,
        email: m.user.email,
        pic: 0,
        role: m.role,
      })),
    })),
  );
});
router.post("/trips", async (r, s) => {
  const { plan, ...values } = z.object({ plan: itinerary.optional() }).passthrough().parse(r.body);
  const fieldsIn = fields.parse(values);
  const tripId = crypto.randomUUID(),
    actorId = crypto.randomUUID();
  const { title, place, start, end, zone, budget, pic } = fieldsIn;
  const create = db.$executeRaw`
    WITH created AS (
      INSERT INTO trips(id,title,place,"start","end",zone,budget,pic,status)
      VALUES(${tripId}::uuid,${title},${place},${start}::date,${end}::date,${zone},${budget},${pic},'active') RETURNING id
    ), owner AS (
      INSERT INTO trip_members(id,"tripId","userId",role,status)
      SELECT ${actorId}::uuid,id,${s.locals.user.id}::uuid,'Owner','active' FROM created RETURNING id,"tripId"
    )
    INSERT INTO audit_logs(id,"tripId","actorId",action,entity,target,summary)
    SELECT gen_random_uuid(),"tripId",id,'created','trip',"tripId",'{}'::jsonb FROM owner`;
  if (plan?.length) {
    const days = plan.map(({date}) => ({ id: crypto.randomUUID(), tripId, date: new Date(date), title: "" }));
    requireThat(days.every(day => day.date >= start && day.date <= end), 400, "Check activity dates and times");
    const activities = plan.flatMap(({stops}, i) => stops.map((stop, position) => ({
      dayId: days[i].id, position, title: stop.title, location: stop.location,
      start: new Date("1970-01-01T" + stop.start + ":00Z"),
      end: new Date("1970-01-01T" + stop.end + ":00Z"),
      cost: stop.estimate * 100, notes: "",
    })));
    await db.$transaction([
      create, db.day.createMany({ data: days }), db.activity.createMany({ data: activities }),
    ]);
  } else {
    await create;
  }
  s.json({ id: tripId, version: 1 });
});
route(
  "post",
  "/trips/:trip/sharing",
  async ({ tx, trip }) => {
    await tx.publicLink.upsert({
      where: { tripId: trip.id },
      create: { tripId: trip.id, token: randomBytes(32).toString("base64url") },
      update: {},
    });
    return { id: trip.id };
  },
  true,
);
route(
  "delete",
  "/trips/:trip/sharing",
  async ({ tx, trip }) => {
    await tx.publicLink.deleteMany({ where: { tripId: trip.id } });
    return { id: trip.id };
  },
  true,
);
route(
  "patch",
  "/trips/:trip",
  async ({ tx, trip, body }) => {
    const where = { id: trip.id };
    const budget = z.strictObject({ budget: minor }).safeParse(body);
    const mode = z.strictObject({ autoManagePayments: z.boolean() }).safeParse(body);
    if (mode.success) {
      requireThat(
        !(await tx.settlement.count({ where: { tripId: trip.id, state: "Pending" } })),
        409, "Resolve pending payments first",
      );
      await tx.trip.update({ where, data: mode.data });
    } else if (budget.success) {
      await tx.trip.update({ where, data: budget.data });
    } else if (
      z.strictObject({ archived: z.literal(true) }).safeParse(body).success
    ) {
      const { summary, payments } = await ledger(tx, trip.id);
      requireThat(
        !summary.suggestions.length && !Object.values(summary.net).some(Boolean) &&
          !payments.some((p) => p.state === "Pending"),
        409,
        "Settle balances first",
      );
      await tx.publicLink.deleteMany({ where: { tripId: trip.id } });
      await tx.trip.update({ where, data: { status: "archived" } });
    } else {
      const data = fields.parse(body);
      requireThat(
        !(await tx.day.count({
          where: {
            tripId: trip.id,
            activities: { some: {} },
            OR: [{ date: { lt: data.start } }, { date: { gt: data.end } }],
          },
        })),
        409,
        "Move activities inside the new dates first",
      );
      await tx.day.deleteMany({
        where: { tripId: trip.id, activities: { none: {} } },
      });
      await tx.trip.update({ where, data });
    }
    return where;
  },
  true,
);
route(
  "delete",
  "/trips/:trip",
  async ({ tx, trip }) => {
    const where = { id: trip.id };
    await tx.publicLink.deleteMany({ where: { tripId: trip.id } });
    await tx.trip.update({ where, data: { status: "deleted" } });
    await tx.attachment.updateMany({
      where: { tripId: trip.id },
      data: { status: "removing" },
    });
    await tx.invitation.updateMany({
      where: { tripId: trip.id, status: "pending" },
      data: { status: "revoked" },
    });
    return where;
  },
  true,
);
async function depart(tx: Tx, tripId: string, key: string) {
  const target = await member(tx, tripId, key);
  requireThat(target.role !== "Owner", 403, "Owner role is permanent");
  const { summary, payments } = await ledger(tx, tripId);
  requireThat(
    summary.net[key] === 0 &&
      !summary.suggestions.some((p) => p.from === key || p.to === key) &&
      !payments.some(
        (p) => p.state === "Pending" && [p.from, p.to].includes(key),
      ),
    409,
    "Settle this member’s balance first",
  );
  // Prevent later edits from creating debt for someone who no longer has access.
  await tx.expense.updateMany({
    where: {
      tripId,
      status: "active",
      OR: [{ payerId: key }, { splits: { some: { memberId: key } } }],
    },
    data: { status: "locked" },
  });
  await tx.item.updateMany({
    where: { assigneeId: key },
    data: { assigneeId: null },
  });
  await tx.pollVote.deleteMany({ where: { memberId: key } });
  return tx.membership.update({
    where: { id: key },
    data: { status: "removed" },
    select: { id: true },
  });
}
route(
  "delete",
  "/trips/:trip/members/:key",
  ({ tx, trip, key }) => depart(tx, trip.id, key),
  true,
);
route("delete", "/trips/:trip/leave", ({ tx, trip, actor }) =>
  depart(tx, trip.id, actor.id),
);
route(
  "patch",
  "/trips/:trip/members/:key",
  async ({ tx, trip, key, body }) => {
    const data = z.strictObject({ role }).parse(body);
    const m = await member(tx, trip.id, key);
    requireThat(m.role !== "Owner", 403, "Owner role is permanent");
    if (data.role === "Viewer") {
      const l = await ledger(tx, trip.id);
      requireThat(
        !l.summary.net[key] &&
          !l.summary.suggestions.some((p) => p.from === key || p.to === key) &&
          !l.payments.some(
            (p) => p.state === "Pending" && [p.to, p.from].includes(key),
          ),
        409,
        "Settle this member’s balance first",
      );
    }
    await tx.membership.update({ where: { id: key }, data });
    return { id: key };
  },
  true,
);
route("get", "/trips/:trip/members/:key", async ({ tx, trip, key }) =>
  member(tx, trip.id, key),
);
route(
  "post",
  "/trips/:trip/invites",
  async ({ tx, trip, body, actor, user, afterCommit }) => {
    const data = z
      .strictObject({ email: z.email().toLowerCase(), role })
      .parse(body);
    const tripId = trip.id,
      token = randomBytes(32).toString("hex");
    requireThat(
      !(await tx.membership.count({
        where: { tripId, status: "active", user: { email: data.email } },
      })),
      409,
      "Already a member",
    );
    await tx.invitation.updateMany({
      where: { tripId, status: "pending", expires: { lte: new Date() } },
      data: { status: "expired" },
    });
    const invite = await tx.invitation.create({
      data: {
        ...data,
        tripId,
        tokenHash: hash(token),
        inviterId: actor.id,
        status: "pending",
        expires: new Date(Date.now() + 7 * 86400000),
      },
    });
    afterCommit(() => sendInvitation(invite, trip, user.name));
    return { id: invite.id, token };
  },
  true,
);

// Lock first, then condition both the revision and audit on a successful revoke.
router.delete("/trips/:trip/invites/:key", async (r, s) => {
  const tripId = id.parse(r.params.trip),
    key = id.parse(r.params.key);
  const version = z.coerce.number().int().positive().parse(r.get("If-Match"));
  const [row] = await db.$queryRaw<{ owner: boolean; revoked: boolean }[]>`
 WITH allowed AS (
  SELECT t.id,t.version,m.id AS actor FROM trips t
  JOIN trip_members m ON m."tripId"=t.id
  WHERE t.id=${tripId}::uuid AND t.status='active'
    AND m."userId"=${s.locals.user.id}::uuid AND m.status='active' AND m.role='Owner'
  FOR UPDATE OF t
 ), revoked AS (
  UPDATE trip_invites i SET status='revoked' FROM allowed a
  WHERE i.id=${key}::uuid AND i."tripId"=a.id AND i.status='pending' AND a.version=${version}
  RETURNING i.id,i."tripId",a.actor
 ), bumped AS (
  UPDATE trips t SET version=t.version+1 FROM revoked v WHERE t.id=v."tripId"
 ), logged AS (
 INSERT INTO audit_logs (id,"tripId","actorId",action,entity,target,summary)
 SELECT gen_random_uuid(),"tripId",actor,'delete','invites',id,'{}'::jsonb FROM revoked
 )
 SELECT EXISTS(SELECT FROM allowed) AS owner, EXISTS(SELECT FROM revoked) AS revoked`;
  requireThat(row.owner, 403, "Access denied");
  requireThat(row.revoked, 409, "Trip changed. Refresh and try again.");
  s.json({ id: key, version: version + 1 });
});
router.get("/invites", async (r, s) => {
  s.json(
    await db.invitation.findMany({
      ...page(r),
      orderBy: { id: "asc" },
      where: {
        email: s.locals.user.email,
        status: "pending",
        expires: { gt: new Date() },
        trip: { status: "active" },
      },
      select: {
        id: true,
        role: true,
        expires: true,
        trip: { select: { title: true, place: true } },
        inviter: { select: { user: { select: { name: true } } } },
      },
    }),
  );
});
for (const action of ["accept", "decline"]) {
  router.post("/invites/" + action, async (r, s) => {
    const input = z
      .union([
        z.strictObject({ id }),
        z.strictObject({ token: z.string().length(64) }),
      ])
      .parse(r.body);
    const { id: userId, email } = s.locals.user;
    s.json(
      await db.$transaction(async (tx) => {
        const inv = await tx.invitation.findFirstOrThrow({
          where: {
            ...("id" in input ? input : { tokenHash: hash(input.token) }),
            email,
          },
        });
        const { tripId } = inv;
        await lock(tx, tripId);
        await tx.invitation.update({
          where: {
            id: inv.id,
            status: "pending",
            expires: { gt: new Date() },
            trip: { status: "active" },
          },
          data: { status: action === "accept" ? "accepted" : "declined" },
        });
        if (action === "accept") {
          const m = await tx.membership.upsert({
            where: { tripId_userId: { tripId, userId } },
            update: { status: "active", role: inv.role, created: new Date() },
            create: { tripId, userId, role: inv.role, status: "active" },
          });
          await audit(tx, tripId, m.id, "accepted", "invite", inv.id);
        } else {
          // A declined invitation has no membership for the responder.
          // Record receipt against the inviter without granting trip access.
          await tx.audit.create({
            data: {
              tripId,
              actorId: inv.inviterId,
              action: "decline_received",
              entity: "invite",
              target: inv.id,
              summary: { responder: s.locals.user.name },
            },
          });
        }
        await tx.trip.update({
          where: { id: tripId },
          data: { version: { increment: 1 } },
        });
        return { id: tripId };
      }),
    );
  });
}
