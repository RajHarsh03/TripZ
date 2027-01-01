import { allocate, ensure, fmt, money, paise, type Trip } from "./model";
import { matchMember, type ActionDraft } from "./action-draft";
import { UserError } from "./user-error";

type Edit = Extract<ActionDraft, { kind: "edit" }>;

export class ChooseRecord extends UserError {
  constructor(readonly options: [string, string][]) {
    super("More than one record matches. Choose which one to update.");
  }
}

const normalize = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, " ").trim();

function findRecord<T extends { title: string; id: string }>(rows: T[], title: string,
  selected: string | undefined, describe: (row: T) => string, aliases: (row: T) => string[] = () => []) {
  const key = normalize(title);
  ensure(!!key, "Send the existing title.");
  const exact = rows.filter(r => [r.title, ...aliases(r)].some(s => normalize(s) === key));
  const matches = exact.length ? exact : rows.filter(r =>
    [r.title, ...aliases(r)].some(s => normalize(s).includes(key)));
  ensure(matches.length > 0, "No matching record. Send the existing title as shown in your trip.");
  if (matches.length > 1) {
    const picked = matches.find(r => r.id === selected);
    if (picked) return picked;
    throw new ChooseRecord(matches.map((r, i) => [r.id, (i + 1) + ". " + describe(r)]));
  }
  ensure(!selected || matches[0].id === selected, "That record changed. Request the edit again.");
  return matches[0];
}

function timeMinutes(value: string) {
  ensure(/^([01]\d|2[0-3]):[0-5]\d$/.test(value), "Send a start time like 5 PM or 17:00.");
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}

// The model supplies labels only. Resolve IDs and untouched fields from this trip.
export function editPreview(edit: Edit, t: Trip, selected?: string) {
  const me = t.members.find(m => m.id === t.myMemberId);
  ensure(!t.archived && !!me && me.role !== "Viewer", "You can’t edit this trip.");
  const { title, value, date } = edit;
  switch (edit.field) {
    case "activityTime": {
      const a = findRecord(t.activities.filter(a => !date || a.date === date), title, selected,
        a => [a.title, a.location, fmt(a.date, true), a.start].filter(Boolean).join(" · "),
        a => [a.location, a.title + " " + a.location]);
      const finish = timeMinutes(value) + timeMinutes(a.end) - timeMinutes(a.start);
      ensure(finish < 1440, "This would cross midnight. Choose an earlier time.");
      const end = [Math.floor(finish / 60), finish % 60].map(n => String(n).padStart(2, "0")).join(":");
      const overlap = t.activities.some(b => b.id !== a.id && b.date === a.date && b.start < end && b.end > value);
      return { title: a.title, path: "/activities/" + a.id, message: "Activity updated",
        details: [[a.location, fmt(a.date, true), t.zone].filter(Boolean).join(" · "), a.start + "–" + a.end + " → " + value + "–" + end,
          ...(overlap ? ["Overlaps another activity."] : [])],
        body: { title: a.title, date: a.date, start: value, end, notes: a.notes, cost: a.cost, location: a.location } };
    }
    case "expenseAmount": {
      const e = findRecord(t.expenses.filter(e => !e.void && (!date || e.date === date)), title, selected,
        e => [e.title, fmt(e.date, true), money(e.amount)].join(" · "));
      ensure(e.by === t.myMemberId, "Only the person who added this expense can edit it.");
      ensure(!e.locked, "This expense is locked after repayment.");
      ensure(e.method !== "Exact", "Update the exact shares and total together in Edit expense.");
      const amount = paise(value);
      const shares = allocate(amount, e.method, e.weights);
      return { title: e.title, path: "/expenses/" + e.id, message: "Expense updated",
        details: [fmt(e.date, true) + " · " + e.method + " split", money(e.amount) + " → " + money(amount),
          ...Object.entries(shares).map(([id, n]) => (t.members.find(m => m.id === id)?.name ?? "Former member") + " · " + money(n))],
        body: { title: e.title, date: e.date, category: e.category, amount, payer: e.payer, weights: e.weights, method: e.method } };
    }
    case "bookingStatus": {
      ensure(["Confirmed", "Pending", "Canceled"].includes(value), "Choose Confirmed, Pending or Canceled.");
      const rows = t.bookings.filter(b => !date || b.start.startsWith(date));
      const b = findRecord(rows, title, selected,
        b => [b.title, fmt(b.start, true), b.start.slice(11,16), b.status, b.ref].join(" · "), b => [b.type]);
      ensure(b.status !== value, b.title + " is already " + value.toLowerCase() + ".");
      return { title: b.title, path: "/reservations/" + b.id, message: "Booking updated",
        details: [fmt(b.start, true), b.status + " → " + value, "Updates TripZ only. Your reservation won’t change."],
        body: { title: b.title, status: value, type: b.type, start: b.start, end: b.end, ref: b.ref, notes: b.notes } };
    }
    case "taskAssignee": {
      const item = findRecord(t.lists.flatMap(l => l.items.map(i => ({ ...i, list: l.title }))), title, selected,
        i => [i.list, i.title, t.members.find(m => m.id === i.who)?.name ?? "Unassigned"].join(" · "),
        i => [i.list + " " + i.title]);
      const person = value === "UNASSIGNED" ? undefined : matchMember(value, t, me.id);
      ensure(value === "UNASSIGNED" || !!person, "Send the member’s full name as shown in Members.");
      const old = t.members.find(m => m.id === item.who);
      ensure(item.who !== (person?.id ?? ""), person ? "Already assigned to " + person.name + "." : "Already unassigned.");
      return { title: item.title, path: "/items/" + item.id, message: "Assignment updated",
        details: [item.list, (old?.name ?? "Unassigned") + " → " + (person?.name ?? "Unassigned")],
        body: { title: item.title, who: person?.id ?? "" } };
    }
  }
}
