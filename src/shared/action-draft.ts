import { z } from "zod";
import { allocate, categories, paise, pollFields, type Trip } from "./model";
import { UserError } from "./user-error";

const name = z.string().trim().min(1).max(120);
const rupees = z.string().regex(/^\d{1,10}(\.\d{1,2})?$/);
const time = z.iso.time({ precision: -1 });
export const actionDraft = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("edit"), title: name, date: z.iso.date().optional(),
    field: z.enum(["activityTime", "expenseAmount", "bookingStatus", "taskAssignee"]),
    value: name,
  }),
  pollFields.safeExtend({ kind: z.literal("poll") }),
  z.strictObject({
    kind: z.literal("checklist"), title: name, items: z.array(name).max(40),
    assignees: z.array(z.string().trim().max(120)).max(40).optional(),
  }).refine(d => !d.assignees?.length || d.assignees.length === d.items.length),
  z.strictObject({
    kind: z.literal("booking"), title: name,
    type: z.enum(["Hotel", "Flight", "Train", "Car", "Experience", "Other"]),
    status: z.enum(["Confirmed", "Pending", "Canceled"]),
    ref: name, notes: z.string().max(3000),
    start: z.iso.datetime({ local: true, precision: -1 }),
    end: z.iso.datetime({ local: true, precision: -1 }),
  }).refine(b => !b.start.endsWith("Z") && !b.end.endsWith("Z") && b.start < b.end),
  z.strictObject({
    kind: z.literal("activity"), title: name, date: z.iso.date(),
    start: time, end: time, location: z.string().max(240),
    notes: z.string().max(3000), cost: rupees,
  }).refine(a => a.start < a.end),
  z.strictObject({
    kind: z.literal("expense"), title: name, date: z.iso.date(),
    amount: rupees.refine(value => Number(value) > 0),
    category: z.enum(categories), payer: name, participants: z.array(name).min(1).max(100),
    method: z.enum(["Equal", "Exact", "Percentage"]).optional(),
    values: z.array(rupees).max(100).optional(),
    exclude: z.array(name).max(100).optional(),
  }),
]);
export type ActionDraft = z.infer<typeof actionDraft>;

// Only handle complete, unambiguous group instructions here. Leave dates,
// custom weights and more complex sentences to the conversational flow.
export function groupExpense(text: string, date: string) {
  const q = text.normalize("NFKC").trim().replace(/\s+/g, " ").replace(/[.!]+$/, "");
  const split = q.match(/^(.+?),? sab ?m(?:ein|e|en) (?:equally |equal )?split (?:karo|kro)(?:,? (.+?) ko chh?o+d ?(?:kar|ke))?$/iu);
  if (!split) return;
  const paid = split[1].match(/^([\p{L}\p{M} .'-]+?) ne ₹?\s*(\d+(?:\.\d{1,2})?) pay kiya$/iu);
  const bill = split[1].match(/^₹?\s*(\d+(?:\.\d{1,2})?) ka ([\p{L}\p{M} '-]+?) (?:expense|bill)$/iu);
  if (!paid && !bill) return;
  const payer = paid?.[1] ?? "SELF";
  const title = bill ? bill[2] + " expense" : payer + " expense";
  const category = /\b(hotel|stay|hostel)\b/i.test(title) ? "Stay"
    : /\b(dinner|lunch|breakfast|food)\b/i.test(title) ? "Food" : "Other";
  const result = actionDraft.safeParse({
    kind: "expense", title, date, amount: paid?.[2] ?? bill?.[1], category,
    payer, method: "Equal", participants: ["EVERYONE"], exclude: split[2] ? [split[2]] : [],
  });
  return result.success ? result.data : undefined;
}

export function matchMember(label: string, trip: Pick<Trip, "members">, self: string) {
  const normalize = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
  const key = normalize(label);
  if (!key) return undefined;
  if (key === "self") return trip.members.find(m => m.id === self);
  const exact = trip.members.filter(m => normalize(m.name) === key);
  if (exact.length) return exact.length === 1 ? exact[0] : undefined;
  const prefixes = trip.members.filter(m => normalize(m.name).startsWith(key + " "));
  return prefixes.length === 1 ? prefixes[0] : undefined;
}

function wholeGroup(labels: string[]) {
  return labels.length === 1 && /^(?:everyone|all|all members|sab|sab\s*m(?:ein|e|en))$/i.test(labels[0]);
}

export function expensePeople(draft: Extract<ActionDraft, { kind: "expense" }>, trip: Pick<Trip, "members">, self: string) {
  const resolve = (label: string) => matchMember(label, trip, self);
  const payer = resolve(draft.payer);
  const all = wholeGroup(draft.participants);
  const excluded = (draft.exclude ?? []).map(resolve);
  if (excluded.length && (!all || excluded.includes(undefined) || new Set(excluded).size !== excluded.length)) return null;
  const selected = all ? trip.members.filter(m => !excluded.includes(m)) : draft.participants.map(resolve);
  const members = selected.filter(m => m !== undefined);
  if (!payer || !members.length || members.length !== selected.length ||
      new Set(members.map(m => m.id)).size !== members.length) return null;
  return { payer, members };
}

export function expensePreview(draft: Extract<ActionDraft, { kind: "expense" }>, trip: Pick<Trip, "members">, self: string) {
  const method = draft.method ?? "Equal";
  const values = draft.values ?? [];
  if (method !== "Equal" && wholeGroup(draft.participants))
    throw new UserError("Send each person’s name with their amount or percentage.");
  const people = expensePeople(draft, trip, self);
  if (!people) {
    const labels = [draft.payer, ...(draft.exclude ?? []), ...(wholeGroup(draft.participants) ? [] : draft.participants)];
    const missing = labels.find(label => !matchMember(label, trip, self));
    if (missing) throw new UserError("Couldn’t match “" + missing + "”. Use full names from Members.");
    throw new UserError("Check the split. Use unique names and include at least one person.");
  }
  if (method === "Equal" && values.length)
    throw new UserError("Should I split equally, by amount or by percentage?");
  if (method !== "Equal" && values.length !== people.members.length)
    throw new UserError("Send one share for each person in the split.");
  const amount = paise(draft.amount);
  const weights = Object.fromEntries(people.members.map((m, i) => [m.id, method === "Equal" ? 1 : paise(values[i])]));
  if (Object.values(weights).some(weight => !weight))
    throw new UserError("Each share must be positive. Exclude anyone who pays no share.");
  const shares = allocate(amount, method, weights);
  const body = { title: draft.title, date: draft.date, amount, category: draft.category,
    payer: people.payer.id, method, weights };
  return { ...people, body, shares };
}
