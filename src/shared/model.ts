import { z } from "zod";
import { UserError } from "./user-error";
export const pollFields = z.strictObject({
  question: z.string().trim().min(1, "Enter a question.").max(120),
  options: z
    .array(z.string().trim().min(1, "Fill in every option.").max(80))
    .min(2)
    .max(10)
    .refine(
      (values) =>
        new Set(values.map((v) => v.toLowerCase())).size === values.length,
      "Each option must be different.",
    ),
});
export const money = (n: number) =>
  "₹" +
  (n / 100).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
    minimumFractionDigits: n % 100 ? 2 : 0,
  });
export const paise = (s: string) => {
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(s))
    throw new UserError("Enter an amount with up to two decimal places.");
  const [a, b = ""] = s.split(".");
  return Number(a + b.padEnd(2, "0"));
};
export function ensure(ok: unknown, msg: string): asserts ok {
  if (!ok) throw new UserError(msg);
}
export const fmt = (d: string, year = false) =>
  new Date(d.slice(0, 10) + "T12:00:00").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(year ? { year: "numeric" } : {}),
  });
export const today = (zone = "Asia/Kolkata") =>
  new Date().toLocaleDateString("sv-SE", { timeZone: zone });
export function plus(d: string, n: number) {
  const date = new Date(d + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}
export const days = (t: Pick<Trip, "start" | "end">) =>
  Math.round((Date.parse(t.end) - Date.parse(t.start)) / 86400000) + 1;
export type SharedTrip = Pick<
  Trip,
  "title" | "place" | "pic" | "zone" | "start" | "end"
> & {
  days: {
    date: string;
    activities: {
      title: string;
      location: string;
      start: string;
      end: string;
    }[];
  }[];
};
export const range = (t: Pick<Trip, "start" | "end">) =>
  fmt(t.start, t.start.slice(0, 4) !== t.end.slice(0, 4)) +
  " – " +
  fmt(t.end, true);
export type Person = { id: string; name: string; email: string; pic: number };
type Role = "Owner" | "Editor" | "Viewer";
type Member = Person & { role: Role };
type Invite = { id: string; email: string; role: Role; expires: number };
type Activity = {
  id: string;
  date: string;
  start: string;
  end: string;
  title: string;
  location: string;
  notes: string;
  cost: number;
};
type Booking = {
  id: string;
  title: string;
  type: string;
  ref: string;
  start: string;
  end: string;
  notes: string;
  status: string;
};
type Attachment = {
  id: string;
  name: string;
  pending?: boolean;
  parent: string;
  url: string;
  by: string;
};
type Task = { id: string; title: string; done: boolean; who: string };
export type Shares = Record<string, number>;
type Expense = {
  id: string;
  title: string;
  date: string;
  payer: string;
  category: string;
  amount: number;
  by: string;
  method: string;
  weights: Shares;
  shares: Shares;
  grouped?: boolean;
  locked?: boolean;
  void?: boolean;
};
type Transfer = {
  grouped?: boolean;
  paymentMethod?: string | null;
  id: string;
  from: string;
  to: string;
  amount: number;
  state: string;
};
export type Trip = {
  autoManagePayments?: boolean;
  shareToken?: string;
  version?: number;
  myMemberId?: string;
  summary?: ReturnType<typeof totals>;
  id: string;
  title: string;
  place: string;
  start: string;
  end: string;
  zone: string;
  budget: number;
  pic: number;
  archived: boolean;
  members: Member[];
  invites: Invite[];
  activities: Activity[];
  bookings: Booking[];
  lists: {
    id: string;
    title: string;
    items: Task[];
    progress?: { memberId: string; done: number; total: number }[];
  }[];
  polls: {
    id: string;
    question: string;
    authorId: string;
    total: number;
    options: { label: string; count: number }[];
    mine: number | null;
  }[];
  files: Attachment[];
  expenses: Expense[];
  payments: Transfer[];
  log: string[];
  nextHistory?: string | null;
};
export const tripFields = z.object({
  title: z.string().trim().min(1).max(70),
  place: z.string().trim().min(1).max(80),
  start: z.iso.date(),
  end: z.iso.date(),
  zone: z.string(),
  pic: z.coerce.number().int(),
  budget: z.string(),
});
export const categories = [
  "Stay",
  "Transport",
  "Food",
  "Activities",
  "Shopping",
  "Other",
];
export function allocate(amount: number, method: string, weights: Shares) {
  const ids = Object.keys(weights).sort();
  ensure(
    Number.isSafeInteger(amount) && amount > 0 && ids.length,
    "Enter a positive amount and select participants.",
  );
  const total =
    method === "Equal" ? ids.length : method === "Exact" ? amount : 10000;
  ensure(
    ids.every((i) => Number.isSafeInteger(weights[i]) && weights[i] >= 0),
    "Invalid share.",
  );
  ensure(
    method === "Equal" || ids.reduce((s, i) => s + weights[i], 0) === total,
    method === "Exact"
      ? "Shares must add up to " + money(amount) + "."
      : "Percentages must total 100%.",
  );
  let left = amount;
  const rows = ids
    .map((i) => {
      const raw = BigInt(amount) * BigInt(method === "Equal" ? 1 : weights[i]),
        n = Number(raw / BigInt(total));
      left -= n;
      return { i, n, rem: Number(raw % BigInt(total)) };
    })
    .sort((a, b) => b.rem - a.rem);
  return Object.fromEntries(
    rows.map(({ i, n }, j) => [i, n + Number(j < left)]),
  ) as Shares;
}
type Ledger = Pick<Trip, "members" | "payments" | "expenses" | "autoManagePayments">;
type Debt = Pick<Transfer, "from" | "to" | "amount">;

// Keep each pair independent, including when someone both owes and is owed.
function directDebts(t: Ledger) {
  const pairs = new Map<string, Debt>();
  function add(from: string, to: string, amount: number) {
    if (!amount || from === to) return;
    const key = JSON.stringify(from < to ? [from, to] : [to, from]);
    const prior = pairs.get(key);
    const due = amount + (prior ? prior.from === from ? prior.amount : -prior.amount : 0);
    if (!due) pairs.delete(key);
    else pairs.set(key, due > 0 ? { from, to, amount: due } : { from: to, to: from, amount: -due });
  }
  // Preserve the locked group balance after switching back to direct mode.
  const grouped: Shares = {};
  function offset(from: string, to: string, amount: number) {
    grouped[from] = (grouped[from] ?? 0) - amount;
    grouped[to] = (grouped[to] ?? 0) + amount;
  }
  for (const x of t.expenses) {
    if (x.void) continue;
    for (const [id, value] of Object.entries(x.shares))
      (x.grouped ? offset : add)(id, x.payer, value);
  }
  for (const p of t.payments) {
    if (p.state !== "Confirmed" && p.state !== "Pending") continue;
    (p.grouped ? offset : add)(p.to, p.from, p.amount);
  }
  for (const p of groupDebts(grouped)) add(p.from, p.to, p.amount);
  return Array.from(pairs.values());
}

export function totals(t: Ledger) {
  const zero = (): Shares =>
    Object.fromEntries(t.members.map((m) => [m.id, 0]));
  const paid = zero(),
    owed = zero(),
    net = zero(),
    byDay: Shares = {},
    byCategory: Shares = {};
  let spent = 0;
  for (const x of t.expenses.filter((x) => !x.void)) {
    spent += x.amount;
    if (!(x.payer in paid)) paid[x.payer] = 0;
    net[x.payer] ??= 0;
    paid[x.payer] += x.amount;
    net[x.payer] += x.amount;
    byDay[x.date] = (byDay[x.date] || 0) + x.amount;
    byCategory[x.category] = (byCategory[x.category] || 0) + x.amount;
    for (const [i, v] of Object.entries(x.shares)) {
      if (!(i in owed)) owed[i] = 0;
      net[i] ??= 0;
      owed[i] += v;
      net[i] -= v;
    }
  }
  for (const p of t.payments)
    if (p.state === "Confirmed") {
      net[p.from] += p.amount;
      net[p.to] -= p.amount;
    }
  // Reserve pending transfers for matching without settling either balance.
  const available = { ...net };
  for (const p of t.payments) {
    if (p.state !== "Pending") continue;
    available[p.from] += p.amount;
    available[p.to] -= p.amount;
  }
  const suggestions = t.autoManagePayments ? groupDebts(available) : directDebts(t);
  return { spent, paid, owed, net, byDay, byCategory, suggestions };
}

function groupDebts(available: Shares) {
  const group = (sign: number) =>
    Object.keys(available)
      .map((id) => ({ id, n: available[id] * sign }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n);
  const credits = group(1),
    suggestions: Debt[] = [];
  let j = 0;
  for (const d of group(-1))
    while (d.n > 0) {
      const c = credits[j],
        amount = Math.min(d.n, c.n);
      suggestions.push({ from: d.id, to: c.id, amount });
      c.n -= amount;
      d.n -= amount;
      if (!c.n) j++;
    }
  return suggestions;
}
