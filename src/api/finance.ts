import { z } from "zod";
import { route, member } from "./access";
import { ledger } from "./read";
import { id, title, minor, requireThat, HttpError, type Tx } from "./core";
import { allocate, categories } from "../shared/model";
const expense = z.strictObject({
  title,
  amount: minor.positive(),
  date: z.iso.date(),
  category: z.enum(categories),
  payer: id,
  method: z.enum(["Equal", "Exact", "Percentage"]),
  weights: z.record(id, minor),
});
async function checkOwner(tx: Tx, key: string, actor: string) {
  const e = await tx.expense.findUniqueOrThrow({ where: { id: key } });
  requireThat(
    e.authorId === actor,
    403,
    "Only the author may change this expense",
  );
  requireThat(e.status === "active", 409, "Expense is locked or void");
  return e.title;
}
async function reconcile(tx: Tx, tripId: string) {
  const { summary, payments } = await ledger(tx, tripId);
  requireThat(
    Number.isSafeInteger(summary.spent),
    400,
    "Trip spending exceeds supported range",
  );
  const net = { ...summary.net };
  for (const p of payments.reverse()) {
    if (p.state !== "Pending") continue;
    if (net[p.from] > -p.amount || net[p.to] < p.amount)
      await tx.settlement.update({
        where: { id: p.id },
        data: { state: "Canceled" },
      });
    else {
      net[p.from] += p.amount;
      net[p.to] -= p.amount;
    }
  }
}
for (const method of ["post", "patch"] as const) {
  route(
    method,
    method === "post" ? "/trips/:trip/expenses" : "/expenses/:key",
    async ({ tx, trip, actor, key, body }) => {
      const { payer, weights, date, ...d } = expense.parse(body);
      const tripId = trip.id;
      if (key) await checkOwner(tx, key, actor.id);
      const ids = [...new Set([payer, ...Object.keys(weights)])];
      requireThat(
        (await tx.membership.count({
          where: { id: { in: ids }, tripId, status: "active" },
        })) === ids.length,
        400,
        "Invalid participant",
      );
      let shares;
      try {
        shares = allocate(d.amount, d.method, weights);
      } catch {
        throw new HttpError(400, "Check split amounts and participants");
      }
      requireThat(
        Object.values(shares).reduce((a, b) => a + b, 0) === d.amount,
      );
      const data = { ...d, date: new Date(date), payerId: payer };
      const row = key
        ? await tx.expense.update({
            where: { id: key },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.expense.create({
            data: { ...data, authorId: actor.id, tripId, status: "active" },
          });
      if (key) await tx.split.deleteMany({ where: { expenseId: key } });
      await tx.split.createMany({
        data: Object.entries(shares).map(([memberId, amount]) => ({
          expenseId: row.id,
          memberId,
          amount,
          weight: d.method === "Equal" ? 1 : weights[memberId],
        })),
      });
      await reconcile(tx, tripId);
      return { id: row.id, title: row.title };
    },
  );
}
route("delete", "/expenses/:key", async ({ tx, actor, key, trip }) => {
  const removedTitle = await checkOwner(tx, key, actor.id);
  await tx.expense.update({
    where: { id: key },
    data: { status: "void", version: { increment: 1 } },
  });
  await tx.attachment.updateMany({
    where: { expenseId: key },
    data: { status: "removing" },
  });
  await reconcile(tx, trip.id);
  return { id: key, title: removedTitle };
});
route("post", "/trips/:trip/settlements", async ({ tx, actor, trip, body }) => {
  const { to, amount, paymentMethod } = z
    .strictObject({
      to: id,
      amount: minor.positive(),
      paymentMethod: z.enum(["UPI", "Cash"]),
    })
    .parse(body);
  const tripId = trip.id,
    from = actor.id;
  requireThat(
    (await member(tx, tripId, to)).role !== "Viewer",
    409,
    "Recipient needs editor access to confirm",
  );
  const { summary, payments } = await ledger(tx, tripId);
  const net = { ...summary.net };
  for (const p of payments.filter((p) => p.state === "Pending")) {
    requireThat(
      p.from !== from || p.to !== to,
      409,
      "Repayment already pending",
    );
    net[p.from] += p.amount;
    net[p.to] -= p.amount;
  }
  requireThat(
    net[from] <= -amount && net[to] >= amount,
    409,
    "Check outstanding balances",
  );
  return tx.settlement.create({
    data: {
      tripId,
      senderId: from,
      proposerId: from,
      recipientId: to,
      paymentMethod,
      amount,
      state: "Pending",
    },
    select: { id: true },
  });
});
for (const action of ["confirm", "reject", "cancel"]) {
  route(
    "post",
    "/settlements/:key/" + action,
    async ({ tx, actor, trip, key }) => {
      const where = { id: key },
        p = await tx.settlement.findUniqueOrThrow({ where });
      requireThat(
        actor.id === (action === "cancel" ? p.senderId : p.recipientId),
        403,
        "Not your action",
      );
      requireThat(p.state === "Pending", 409, "Already resolved");
      if (action === "confirm") {
        const { net } = (await ledger(tx, trip.id)).summary;
        requireThat(
          net[p.senderId] <= -Number(p.amount) &&
            net[p.recipientId] >= Number(p.amount),
          409,
          "Balance changed",
        );
        await tx.expense.updateMany({
          where: { tripId: trip.id, status: "active" },
          data: { status: "locked", version: { increment: 1 } },
        });
        await tx.settlement.update({
          where,
          data: {
            state: "Confirmed",
            confirmedAt: new Date(),
            confirmerId: actor.id,
          },
        });
      } else
        await tx.settlement.update({
          where,
          data: { state: action === "reject" ? "Rejected" : "Canceled" },
        });
      return where;
    },
  );
}
