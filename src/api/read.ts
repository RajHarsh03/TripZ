import type { Prisma } from "@prisma/client";
import { db, id, requireThat, type Tx } from "./core";
import { money, totals, type Trip } from "../shared/model";
import { Temporal } from "@js-temporal/polyfill";
import { page, route, router } from "./access";
export const date = (v: Date) => v.toISOString().slice(0, 10);
router.get("/notifications", async (_, s) => {
  const rows = await db.$queryRaw<
    {
      id: string;
      created: Date;
      name: string;
      trip: string;
      tripId: string;
      entity: string;
      action: string;
      title: string | null;
      amount: string | null;
      paymentMethod: string | null;
      done: boolean | null;
    }[]
  >`
    SELECT p.amount::text AS amount,p."paymentMethod",a.id, a.created, u.name, t.id AS "tripId", CASE WHEN a.entity='members' THEN a.summary->>'tripTitle' ELSE t.title END AS trip, a.entity, a.action,
      coalesce(a.summary->>'responder',a.summary->>'title',e.title,c.title,i.title) AS title, (a.summary->>'done')::boolean AS done
    FROM trip_members m
    JOIN trips t ON t.id=m."tripId" AND t.status <> 'deleted'
    JOIN audit_logs a ON a."tripId"=m."tripId"
    JOIN trip_members actor ON actor.id=a."actorId"
    JOIN users u ON u.id=actor."userId"
    LEFT JOIN settlements p ON p.id=a.target AND p."tripId"=t.id AND a.entity IN ('settlements','confirm','cancel','reject')
    LEFT JOIN expenses e ON a.entity='expenses' AND e.id=a.target AND e."tripId"=t.id
    LEFT JOIN checklists c ON a.entity='checklists' AND c.id=a.target AND c."tripId"=t.id
    LEFT JOIN checklist_items i ON a.entity='items' AND i.id=a.target
    WHERE m."userId"=${s.locals.user.id}::uuid AND (
      (m.status='removed' AND a.entity='members' AND a.action='delete' AND a.target=m.id
        AND a.created >= m.created AND a.summary ? 'tripTitle')
      OR (m.status='active' AND a.created >= m.created
      AND ((m.role='Owner' AND a.entity='invite' AND (a.action='accepted' OR (a.action='decline_received' AND a."actorId"=m.id)))
      OR (p.id IS NOT NULL AND (m.role='Owner' OR m.id IN (p."senderId",p."recipientId"))
        AND actor.id IN (p."senderId",p."recipientId") AND actor.id<>m.id)
      OR (a.entity IN ('expenses','checklists','items','reservations','polls','details','activities','leave','budget')
      AND actor."userId" <> m."userId"
      AND (a.entity <> 'expenses' OR m.role='Owner' OR e."payerId"=m.id
        OR EXISTS (SELECT FROM expense_splits x WHERE x."expenseId"=e.id AND x."memberId"=m.id))
      AND (a.entity <> 'items' OR a.action <> 'patch' OR a.summary->>'done' IS NULL
        OR m.role='Owner' OR (m.role='Editor' AND a.summary->>'completedByAssignee'='true'))
      AND CASE
        -- Older editor entries only recorded the owner. The expense check
        -- above still limits access to its current payer and split members.
        WHEN a.entity='expenses' AND a.action='post' AND e.version=1 THEN true
        WHEN a.summary ? 'recipients'
        THEN (a.summary->'recipients') ? m.id::text
        ELSE a.entity IN ('expenses','checklists','items') AND m.created <= a.created AND (actor.role='Owner' OR m.role='Owner')
      END))))
    ORDER BY a.created DESC, a.id DESC LIMIT 30`;
  s.json(
    rows.map(
      ({
        id,
        created,
        name,
        trip,
        tripId,
        entity,
        action,
        title,
        done,
        amount,
        paymentMethod,
      }) => {
        if (entity === "invite")
          return {
            id,
            time: created.getTime(),
            msg:
              trip +
              " · " +
              (action === "accepted"
                ? name + " accepted your invitation and joined the trip"
                : title + " declined your invitation"),
          };
        if (amount !== null) {
          const verb =
            entity === "settlements"
              ? "recorded"
              : entity === "confirm"
                ? "confirmed"
                : entity === "reject"
                  ? "rejected"
                  : "canceled";
          return {
            id,
            time: created.getTime(),
            msg:
              trip +
              " · " +
              name +
              " " +
              verb +
              " a " +
              money(Number(amount)) +
              " repayment" +
              (paymentMethod ? " via " + paymentMethod : "") +
              (entity === "settlements" ? " · Check your payment history" : ""),
          };
        }
        if (entity === "members")
          return {
            id,
            time: created.getTime(),
            removedTripId: tripId,
            msg: trip + " · " + name + " removed you from the trip",
          };
        if (entity === "budget")
          return {
            id,
            time: created.getTime(),
            msg: trip + " · " + name + " updated the trip budget",
          };
        if (entity === "leave")
          return {
            id,
            time: created.getTime(),
            msg: trip + " · " + name + " left the trip",
          };
        const subject =
          entity === "activities"
            ? "itinerary activity"
            : entity === "reservations"
              ? "booking"
              : ["polls", "details"].includes(entity)
                ? "poll"
                : entity === "items"
                  ? "checklist item"
                  : entity === "expenses"
                    ? "expense"
                    : "checklist";
        const verb =
          entity === "polls" && action === "patch"
            ? "voted in"
            : action === "post"
              ? "added"
              : action === "delete"
                ? "deleted"
                : done === true
                  ? "completed"
                  : done === false
                    ? "reopened"
                    : entity === "checklists"
                      ? "renamed"
                      : "updated";
        return {
          id,
          time: created.getTime(),
          msg:
            trip +
            " · " +
            name +
            " " +
            verb +
            " " +
            subject +
            (title ? " “" + title + "”" : ""),
        };
      },
    ),
  );
});
const time = (v: Date) => v.toISOString().slice(11, 16);

const relations = {
  memberships: {
    where: { status: "active" },
    include: { user: { select: { email: true, name: true } } },
    orderBy: { created: "asc" },
  },
  settlements: { orderBy: { created: "desc" } },
  expenses: { orderBy: { created: "desc" }, include: { splits: true } },
} satisfies Prisma.TripInclude;

export async function ledger(tx: Tx, tripId: string, userId?: string) {
  return project(
    await tx.trip.findUniqueOrThrow({
      where: { id: tripId },
      include: relations,
    }),
    userId,
  );
}
function project(rows: Prisma.TripGetPayload<{ include: typeof relations }>, userId?: string) {
  const members = rows.memberships.map((m) => ({
    id: m.id,
    name: m.user.name,
    email: m.user.email,
    pic: 0,
    role: m.role as Trip["members"][number]["role"],
  }));
  const groupedPayments = new Set(rows.groupedPaymentIds);
  const groupedExpenses = new Set(rows.groupedExpenseIds);
  const payments = rows.settlements.map((p) => ({
    id: p.id,
    grouped: groupedPayments.has(p.id),
    from: p.senderId,
    to: p.recipientId,
    amount: Number(p.amount),
    state: p.state,
    paymentMethod: p.paymentMethod,
  }));
  const expenses = rows.expenses.map((e) => ({
    id: e.id,
    amount: Number(e.amount),
    title: e.title,
    category: e.category,
    date: date(e.date),
    payer: e.payerId,
    by: e.authorId,
    method: e.method,
    grouped: groupedExpenses.has(e.id),
    locked: e.status === "locked",
    void: e.status === "void",
    weights: Object.fromEntries(
      e.splits.map((s) => [s.memberId, Number(s.weight)]),
    ),
    shares: Object.fromEntries(
      e.splits.map((s) => [s.memberId, Number(s.amount)]),
    ),
  }));
  const data = { members, payments, expenses, autoManagePayments: rows.autoManagePayments };
  const summary = totals(data);
  // Transactions and owners need the complete ledger. Match repayments before
  // filtering so both parties see the same suggested transfers.
  if (userId === undefined) return { ...data, summary };
  const member = rows.memberships.find((m) => m.userId === userId);
  requireThat(member, 403, "Access denied");
  if (member.role === "Owner") return { ...data, summary };
  const me = member.id;
  const involved = (p: { from: string; to: string }) => p.from === me || p.to === me;
  const visible = {
    members,
    expenses: expenses.filter((e) => e.payer === me || Object.hasOwn(e.shares, me)),
    payments: payments.filter(involved),
  };
  return {
    ...visible,
    autoManagePayments: rows.autoManagePayments,
    summary: {
      ...totals(visible),
      net: { [me]: summary.net[me] },
      owed: { [me]: summary.owed[me] },
      paid: { [me]: summary.paid[me] },
      suggestions: summary.suggestions.filter(involved),
    },
  };
}
const historyQuery = {
  orderBy: [{ created: "desc" }, { id: "desc" }],
  take: 6,
  select: {
    id: true,
    action: true,
    entity: true,
    actor: { select: { user: { select: { name: true } } } },
  },
} satisfies Prisma.AuditFindManyArgs;
const descriptions: Record<string, string> = {
  "post sharing": "Enabled public access",
  "delete sharing": "Disabled public access",
  "created trip": "Created the trip",
  "patch trips": "Updated trip details",
  "patch budget": "Updated trip budget",
  "post polls": "Created a poll",
  "patch polls": "Voted in a poll",
  "patch details": "Edited a poll",
  "delete polls": "Deleted a poll",
  "post invites": "Sent an invitation",
  "delete invites": "Revoked an invitation",
  "accepted invite": "Joined the trip",
  "decline_received invite": "Received an invitation decline",
  "patch members": "Changed a member’s role",
  "delete leave": "Left the trip",
  "delete members": "Removed a member",
  "post settlements": "Recorded a payment",
  "post confirm": "Confirmed a payment",
  "post reject": "Rejected a payment",
  "post cancel": "Canceled a payment",
  "post init": "Started a file upload",
  "post finalize": "Attached a file",
  "delete attachments": "Deleted a file",
  "patch checklists": "Renamed a checklist",
};
const subjects: Record<string, string> = {
  activities: "an activity",
  reservations: "a booking",
  expenses: "an expense",
  items: "a checklist item",
  checklists: "a checklist",
};
function historyPage(rows: Prisma.AuditGetPayload<typeof historyQuery>[]) {
  return {
    log: rows.slice(0, 5).map(({ actor, action, entity }) => {
      const verb =
        action === "post"
          ? "Added"
          : action === "delete"
            ? "Deleted"
            : "Updated";
      const description =
        descriptions[action + " " + entity] ??
        (subjects[entity] ? verb + " " + subjects[entity] : "Updated the trip");
      return actor.user.name + " · " + description;
    }),
    nextHistory: rows.length > 5 ? rows[4].id : null,
  };
}
route(
  "get",
  "/trips/:trip/history",
  async ({ tx, trip, r }) => {
    const cursor = id.parse(r.query.before);
    return historyPage(
      await tx.audit.findMany({
        ...historyQuery,
        where: { tripId: trip.id },
        cursor: { id: cursor, tripId: trip.id },
        skip: 1,
      }),
    );
  },
  true,
);
export async function detail(tx: Tx, tripId: string, userId: string) {
  const t = await tx.trip.findFirst({
    relationLoadStrategy: "join",
    where: {
      id: tripId,
      status: { not: "deleted" },
      memberships: { some: { userId, status: "active" } },
    },
    include: {
      ...relations,
      polls: {
        orderBy: { created: "desc" },
        include: { votes: { select: { memberId: true, choice: true } } },
      },
      days: {
        include: {
          activities: { orderBy: [{ start: "asc" }, { position: "asc" }] },
        },
        orderBy: { date: "asc" },
      },
      reservations: { where: { deleted: false }, orderBy: { start: "asc" } },
      attachments: {
        where: {
          OR: [
            { status: "ready" },
            { status: "pending", uploader: { userId } },
          ],
        },
      },
      checklists: {
        orderBy: { created: "asc" },
        include: { items: {
          orderBy: { created: "asc" },
          include: { completions: { select: { memberId: true } } },
        } },
      },
      invitations: {
        where: { status: "pending", expires: { gt: new Date() } },
      },
      audits: historyQuery,
      publicLink: { select: { token: true } },
    },
  });
  if (!t) {
    await tx.trip.findUniqueOrThrow({
      where: { id: tripId, status: { not: "deleted" } },
      select: { id: true },
    });
    requireThat(false, 403, "Access denied");
  }
  const myMemberId = t.memberships.find((m) => m.userId === userId)!.id;
  const local = (v: Date) =>
    Temporal.Instant.fromEpochMilliseconds(v.getTime())
      .toZonedDateTimeISO(t.zone)
      .toPlainDateTime()
      .toString({ smallestUnit: "minute" });
  const data = project(t, userId),
    owner = data.members.some((m) => m.id === myMemberId && m.role === "Owner");
  return {
    id: t.id,
    myMemberId,
    ...(owner && t.status === "active" && t.publicLink
      ? { shareToken: t.publicLink.token }
      : {}),
    version: t.version,
    title: t.title,
    place: t.place,
    start: date(t.start),
    end: date(t.end),
    budget: Number(t.budget),
    pic: t.pic,
    zone: t.zone,
    archived: t.status === "archived",
    ...data,
    polls: t.polls.map(({ id, authorId, question, options, votes }) => ({
      id,
      authorId,
      question,
      total: votes.length,
      options: options.map((label, i) => ({
        label,
        count: votes.filter((v) => v.choice === i).length,
      })),
      mine: votes.find((v) => v.memberId === myMemberId)?.choice ?? null,
    })),
    activities: t.days.flatMap((d) =>
      d.activities.map((a) => ({
        id: a.id,
        title: a.title,
        start: time(a.start),
        end: time(a.end),
        date: date(d.date),
        cost: Number(a.cost),
        notes: a.notes,
        location: a.location,
      })),
    ),
    bookings: t.reservations.map((b) => ({
      id: b.id,
      title: b.title,
      type: b.type,
      status: b.status,
      ref: b.ref,
      notes: b.notes,
      start: local(b.start),
      end: local(b.end),
    })),
    lists: t.checklists.map((l) => {
      const counts = new Map<string, number>();
      let total = 0;
      const items = l.items.map((i) => {
        if (!i.assigneeId) {
          total++;
          for (const { memberId } of i.completions)
            counts.set(memberId, (counts.get(memberId) ?? 0) + 1);
        }
        return {
          id: i.id, title: i.title, who: i.assigneeId || "",
          done: i.assigneeId ? i.done : i.completions.some(c => c.memberId === myMemberId),
        };
      });
      const progress = owner && total ? data.members.map(m => ({
        memberId: m.id, done: counts.get(m.id) ?? 0, total,
      })) : undefined;
      return { id: l.id, title: l.title, items, progress };
    }),
    files: t.attachments.filter((f) => owner || !f.expenseId ||
      data.expenses.some((e) => e.id === f.expenseId)).map((f) => ({
      id: f.id,
      pending: f.status === "pending",
      parent: (f.expenseId || f.reservationId)!,
      by: f.uploaderId,
      name: f.name,
      url: "/api/attachments/" + f.id + "/download",
    })),
    invites: owner
      ? t.invitations.map((i) => ({
          id: i.id,
          email: i.email,
          role: i.role as "Editor" | "Viewer",
          expires: i.expires.getTime(),
        }))
      : [],
    ...historyPage(owner ? t.audits : []),
  } satisfies Trip;
}
// Membership and the entire snapshot are checked in one PostgreSQL statement.
router.get("/trips/:trip/revision", async (r, s) => {
  s.json(
    await db.trip.findFirstOrThrow({
      where: {
        id: id.parse(r.params.trip),
        status: { not: "deleted" },
        memberships: { some: { userId: s.locals.user.id, status: "active" } },
      },
      select: { version: true },
    }),
  );
});
router.get("/trips/:trip", async (r, s) => {
  s.json(await detail(db, id.parse(r.params.trip), s.locals.user.id));
});
for (const name of [
  "members",
  "activities",
  "checklists",
  "polls",
  "expenses",
  "settlements",
  "reservations",
  "invites",
] as const) {
  route(
    "get",
    "/trips/:trip/" + name,
    async ({ tx, trip, actor, r }) => {
      const t = await detail(tx, trip.id, actor.userId);
      const { skip, take } = page(r);
      return t[
        name === "checklists"
          ? "lists"
          : name === "reservations"
            ? "bookings"
            : name === "settlements"
              ? "payments"
              : name
      ].slice(skip, skip + take);
    },
    name === "invites",
  );
}
route(
  "get",
  "/trips/:trip/balances",
  async ({ tx, trip, actor }) => (await ledger(tx, trip.id, actor.userId)).summary,
);
route("get", "/trips/:trip/budget", async ({ tx, trip, actor }) => {
  const { summary, members } = await ledger(tx, trip.id, actor.userId);
  return {
    ...summary,
    budget: Number(trip.budget),
    remaining: Number(trip.budget) - summary.spent,
    perPerson: actor.role === "Owner" ? summary.spent / members.length : summary.owed[actor.id],
  };
});
