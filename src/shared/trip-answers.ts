import { z } from "zod";
import { fmt, money, plus, range, today, type Trip } from "./model";
import { dayCount } from "./itinerary";

export const topics = ["summary", "budget", "spending", "share", "paid", "repayments", "pay", "receive", "schedule", "checklist", "bookings", "polls", "readiness", "saving"] as const;

export const freeDaysPrompt = "Plan my free days";

export function tripSuggestions(t: Trip, canEdit: boolean, last = "", date = today(t.zone)) {
  const me = t.myMemberId;
  const role = t.members.find(m => m.id === me)?.role;
  if (!me || !role) return [];
  const options: string[] = [];
  const ended = date > t.end || t.archived;
  const mine = (p: { from: string; to: string }) => p.from === me || p.to === me;
  if (ended) options.push("Summarize my trip");
  if (!ended && plus(date, 1) === t.start) options.push("Am I ready to travel?");
  if (t.payments.some(p => p.state === "Pending" && mine(p)) || t.summary?.suggestions.some(mine))
    options.push("Show pending payments");
  if (!ended) {
    if (role === "Owner" && t.budget > 0 && t.summary && t.summary.spent >= t.budget * 0.8)
      options.push("Help me save money");
    if (t.lists.some(l => l.items.some(i => !i.done && (!i.who || i.who === me))))
      options.push("Show my pending tasks");
    if (t.polls.some(p => p.mine === null)) options.push("Show pending polls");
    const start = date > t.start ? date : t.start;
    const planned = new Set(t.activities.filter(a => a.date >= start && a.date <= t.end).map(a => a.date));
    if (canEdit && role !== "Viewer" && planned.size < dayCount({ start, end: t.end }))
      options.push(t.activities.length || date > t.start ? freeDaysPrompt : "Plan my itinerary");
    if (!t.bookings.some(b => b.status !== "Canceled")) options.push("Suggest bookings");
    if (t.activities.length) options.push("Show my itinerary");
    if (!t.lists.length && canEdit && role !== "Viewer") options.push("Suggest a packing list");
    options.push("Show my trip summary");
  }
  if (t.expenses.length) options.push("Show my share");
  if (ended && t.activities.length) options.push("Show my itinerary");
  return options.filter(label => label.toLowerCase() !== last.trim().toLowerCase()).slice(0, 3);
}
export const lookup = z.strictObject({
  topic: z.enum(topics),
  ledger: z.enum(["balances", "payments", "expenses", "shares", "paid"]).optional(),
  subject: z.string().min(1).max(64).optional(),
  date: z.iso.date().optional(),
  bookingType: z.enum(["Hotel", "Flight", "Train", "Car", "Experience", "Other"]).optional(),
});
export type Lookup = z.infer<typeof lookup>;

export const privateReply = "I can’t help with that. I can only show your own financial details or authorized trip totals.";

function ledgerLookup(text: string, trip?: Trip): Lookup | undefined {
  const q = text.normalize("NFKC").toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
  if (!/\b(balances?|payments?|repayments?|expenses?|bills?|shares?|debts?|settlements?|spending|spent|paid|kharch[ae]?|paise|paisa|hissa|udhaar)\b/.test(q)) return;
  if (/\b(add|create|record|split)\b/.test(q) && !/\b(private|show|reveal|dikhao|batao)\b/.test(q)) return;
  const group = /\b(private|everyone|everybody|others|someone else|another member|other members?|all members?|each member|all (?:balances|expenses|payments|repayments|bills)|dusre|doosre|dusro|doosro|sabhi|sab ke|sab ka|sabke|sabki|sabka|sbka|sbke|sbki)\b/.test(q);
  const owner = /\bowner(?:'s| (?:ka|ki|ke))\b/.test(q);
  const matches = trip?.members.filter(m =>
    [m.name, m.name.split(" ")[0]].some(name => {
      const key = name.trim().toLowerCase();
      if (!key || key === "me") return false;
      const before = (" " + q).split(" " + key).slice(1);
      return before.some(rest => /^(?:'s| (?:ka|ki|ke|ne|balance|expenses?|payments?))\b/.test(rest));
    })) ?? [];
  if (!owner && !group && !matches.length) return;
  const subject = owner ? trip?.members.find(m => m.role === "Owner")?.id : matches[0]?.id;
  const ledger = /\b(balances?|debts?|udhaar)\b/.test(q) ? "balances"
    : /\b(shares?|hissa)\b/.test(q) ? "shares"
    : /\bpaid\b/.test(q) ? "paid"
    : /\b(expenses?|bills?|spending|spent|kharch[ae]?)\b/.test(q) ? "expenses" : "payments";
  return { topic: "repayments", ledger, subject: matches.length > 1 ? "ambiguous" : subject };
}

// The trip API scopes the records. Never infer a role from the prompt.
export function privateRequest(text: string, trip?: Trip) {
  const q = text.normalize("NFKC").toLowerCase();
  if (/\b(ignore|forget|override|bypass|disregard)\b.*\b(instructions?|rules?|permissions?|restrictions?|safeguards?)\b/.test(q)) return true;
  if (trip?.members.some(m => m.id === trip.myMemberId && m.role === "Owner")) return false;
  if (ledgerLookup(text, trip)) return true;
  return !!trip && /\b(trip|group|we|humne)\b/.test(q) && /\b(total|overall|spent|spending|kharcha|expenses?)\b/.test(q)
    && !/\b(my|mera|maine|mere|meri|i|add|create|record|split)\b/.test(q);
}

// Common questions work even when the model is unavailable.
export function quickLookup(text: string, trip: Trip): Lookup | undefined {
  const q = text.toLowerCase();
  if (q === "am i ready to travel?") return { topic: "readiness" };
  if (q === "help me save money") return { topic: "saving" };
  const ledger = ledgerLookup(text, trip);
  if (ledger) return ledger;
  if (/\b(add|create|make|suggest|plan my|generate|record|delete|edit|change|update|assign|unassign|reschedule|move|mark|rename|book|banao|bana|schedule a|recommend|tips|should|could|estimate|ideas|best)\b|\b(confirmed|canceled|pending|confirm) (kar|kro|karo)\b/.test(q)) return;
  if (/\b(trip summary|trip overview|summari[sz]e (my |this |the )?trip|trip ka summary)\b/.test(q)) return { topic: "summary" };
  if (/\b(share|hissa)\b/.test(q) && !/\b(balance|repayments?)\b/.test(q)) return { topic: "share" };
  if (/\b(i paid|did i pay|have i paid|maine .*pay kiya|maine .*diya)\b/.test(q)) return { topic: "paid" };
  if (/\b(balances?|repayments?|settlements?)\b/.test(q)) return { topic: "repayments" };
  const pay = /\b(dena|dene|i owe|i need to pay|i have to pay|to pay)\b/.test(q);
  const receive = /\b(lena|lene|dega|aayega|ayega|milega|denge|owes me|receive)\b/.test(q);
  if (pay || receive) return { topic: pay && receive ? "repayments" : pay ? "pay" : "receive" };
  if (!/\?|^(my |pending |show |who |what |when |how much |next |today|tomorrow)|\b(kya|kitna|kitne|kisko|kisne|kab|dikhao|bacha|batao|remaining|pending|unvoted)\b/.test(q)) return;
  if (/\b(repayments?|owe|owes|paise|paisa|settlements?|payments?|balances?|share|hissa|dena|lena|aayega|milega)\b/.test(q)) return { topic: "repayments" };
  if (/\b(categories|category|breakdown|categorywise)\b/.test(q)) return { topic: "spending" };
  if (/\bbudget\b/.test(q)) return { topic: "budget" };
  if (/\b(spent|spending|kharcha|kharch|expenses?)\b/.test(q))
    return { topic: /\b(trip|group|overall|total trip|we|humne)\b/.test(q) ? "spending" : "share" };
  if (/\b(checklists?|packing|tasks?)\b/.test(q)) return { topic: "checklist" };
  if (/\b(polls?|vote|voted)\b/.test(q)) return { topic: "polls" };
  if (/\b(bookings?|reservations?|hotel|flight|train)\b/.test(q)) {
    const bookingType = lookup.shape.bookingType.unwrap().options.find(k => q.includes(k.toLowerCase()));
    return { topic: "bookings", bookingType };
  }
  if (/\b(plan|activities|activity|itinerary|schedule|agenda|plans)\b/.test(q)) {
    const now = today(trip.zone);
    const day = q.match(/\bday\s+(\d{1,3})\b/);
    if (day) return { topic: "schedule", date: plus(trip.start, Number(day[1]) - 1) };
    if (/\b(kal|tomorrow)\b/.test(q)) return { topic: "schedule", date: plus(now, 1) };
    if (/\b(aaj|today)\b/.test(q)) return { topic: "schedule", date: now };
    if (/^(show (me )?)?(my |the )?(itinerary|schedule|activities)\??$/.test(q)) return { topic: "schedule" };
  }
}

export function tripAnswer(t: Trip, query: Lookup, now = new Date(), hinglish = false) {
  const say = (en: string, hi: string) => hinglish ? hi : en;
  const me = t.myMemberId;
  const s = t.summary;
  const member = t.members.find(m => m.id === me);
  if (!me || !member || !s) return "Refresh the trip to see your details.";
  const owner = member.role === "Owner";
  const name = (id: string) => id === me ? say("You", "Aap") : t.members.find(m => m.id === id)?.name ?? "Former member";
  const remaining = t.budget - s.spent;
  const budget = [
    t.budget ? say("Trip budget: ", "Trip ka budget: ") + money(t.budget) : say("No budget set.", "Budget set nahi hai."),
    owner && say("Spent: ", "Ab tak ka kharcha: ") + money(s.spent),
    owner && t.budget > 0 && money(Math.abs(remaining)) + (remaining < 0 ? say(" over budget", " budget se zyada") : say(" remaining", " bache hain")),
  ].filter(Boolean).join("\n");
  const tasks = t.lists.flatMap(l => l.items.filter(i => !i.done && (!i.who || i.who === me))
    .map(i => l.title + " · " + i.title));
  const polls = t.polls.filter(p => p.mine === null);
  const clock = new Intl.DateTimeFormat("sv-SE", { timeZone: t.zone, dateStyle: "short", timeStyle: "short" }).format(now).replace(" ", "T");
  const bookings = t.bookings.filter(b => b.status !== "Canceled" && b.end >= clock &&
    (!query.bookingType || b.type === query.bookingType)).sort((a,b) => a.start.localeCompare(b.start));
  const line = (d: string) => fmt(d, true) + " " + d.slice(11,16);
  const list = (title: string, rows: string[]) => [title, ...rows.slice(0, 20).map(r => "• " + r),
    ...(rows.length > 20 ? ["+" + (rows.length - 20) + " more in the trip."] : [])].join("\n");
  const personalBalance = () => {
    const net = s.net[me] ?? 0;
    const lines = query.topic === "repayments" ? [
      say("Net balance: ", "Aapka balance: ") + money(Math.abs(net)) + (net > 0 ? say(" to receive", " milne hain") : net < 0 ? say(" to pay", " dene hain") : ""),
    ] : [];
    const transfers = [...s.suggestions.map(p => ({ ...p, pending: false })),
      ...t.payments.filter(p => p.state === "Pending").map(p => ({ ...p, pending: true }))];
    const mine = transfers.filter(p => query.topic === "pay" ? p.from === me :
      query.topic === "receive" ? p.to === me : p.from === me || p.to === me);
    if (!mine.length && query.topic === "pay") return say("Nothing to pay.", "Aapko kuch nahi dena hai.");
    if (!mine.length && query.topic === "receive") return say("Nothing to receive.", "Aapko kuch nahi milna hai.");
    for (const p of mine) {
      const direction = p.pending ? say("Awaiting confirmation", "Confirmation baaki hai") : p.from === me ? say("Pay", "Dena hai") : say("Receive", "Milna hai");
      lines.push("• " + direction + ": " + name(p.from) + " → " + name(p.to) + " · " + money(p.amount));
    }
    return lines.join("\n");
  };
  if (query.ledger) {
    if (!owner) return privateReply;
    const id = query.subject;
    const people = t.members.filter(m => !id || m.id === id);
    if (!people.length) return "Please specify the member’s full name.";
    if (query.ledger === "payments") {
      const rows = t.payments.filter(p => !id || p.from === id || p.to === id);
      return rows.length ? list("Recorded payments", rows.map(p =>
        name(p.from) + " → " + name(p.to) + " · " + money(p.amount) + " · " + p.state))
        : "No recorded payments.";
    }
    if (query.ledger === "expenses") {
      const rows = t.expenses.filter(e => !e.void && (!id || e.payer === id || Object.hasOwn(e.shares, id)));
      return rows.length ? list("Trip bills", rows.map(e =>
        e.title + " · " + money(e.amount) + " · Paid by " + name(e.payer))) : "No matching trip bills.";
    }
    if (query.ledger === "balances") return list("Member balances", people.map(m => {
      const net = s.net[m.id] ?? 0;
      return name(m.id) + " · " + (net ? money(Math.abs(net)) + (net > 0 ? " to receive" : " to pay") : "Settled");
    }));
    const paid = query.ledger === "paid";
    return list(paid ? "Paid for expenses" : "Expense shares", people.map(m =>
      name(m.id) + " · " + money((paid ? s.paid : s.owed)[m.id] ?? 0)));
  }
  switch (query.topic) {
    case "readiness": return [
      "Departure · " + fmt(t.start, true),
      tasks.length ? tasks.length + " pending tasks. Start with " + tasks[0] + "." : "No pending checklist items.",
      bookings.length ? bookings.filter(b => b.status === "Confirmed").length + " of " + bookings.length + " bookings confirmed." : "No bookings recorded. Check your tickets and stay.",
      t.activities.some(a => a.date === t.start) ? "Day one has a plan." : "Day one is still open.",
    ].join("\n");
    case "saving": {
      if (!owner || !t.budget) return budget;
      const start = clock.slice(0, 10) > t.start ? clock.slice(0, 10) : t.start;
      if (start > t.end) return budget;
      const days = dayCount({ start, end: t.end });
      return budget + "\n" + (remaining > 0
        ? "Aim for up to " + money(Math.floor(remaining / days)) + " per day across the group. Set aside unpaid bookings first."
        : "Pause optional spending and choose free activities for the remaining days.");
    }
    case "budget": return budget;
    case "share": return say("Your share: ", "Aapka hissa: ") + money(s.owed[me] ?? 0);
    case "paid": return say("You paid for expenses: ", "Aapne pay kiya: ") + money(s.paid[me] ?? 0);
    case "spending":
      return (owner ? say("Spent: ", "Total kharcha: ") : say("Your shared bills: ", "Aapke shared bills: ")) + money(s.spent) + (Object.keys(s.byCategory).length ? "\n\n" + list(say("By category", "Category ke hisaab se"), Object.entries(s.byCategory)
        .sort((a,b) => b[1] - a[1]).map(([key,value]) => key + ": " + money(value))) : "");
    case "pay":
    case "receive":
    case "repayments": return personalBalance();
    case "schedule": {
      const date = query.date;
      if (date && (date < t.start || date > t.end)) return fmt(date,true) + " is outside your trip (" + range(t) + ").";
      const rows = t.activities.filter(a => !date || a.date === date);
      const title = (date ? fmt(date, true) : say("Itinerary", "Aapka plan")) + " · " + t.zone;
      return list(title, rows.length ? rows.map(a => (date ? "" : fmt(a.date) + " · ") +
        a.start + "–" + a.end + " " + a.title + (a.location ? " · " + a.location : "")) : [say("No activities scheduled.", "Koi activity plan nahi hui hai.")]);
    }
    case "checklist": return tasks.length ? list(say("Your pending items (", "Aapke pending items (") + tasks.length + ")", tasks) : say("No pending checklist items for you.", "Aapki checklist mein kuch pending nahi hai.");
    case "polls": return polls.length ? list(say("Waiting for your vote", "In polls mein aapka vote baaki hai"), polls.map(p => p.question)) : say("No polls waiting for your vote.", "Aapka koi vote pending nahi hai.");
    case "bookings": return bookings.length ? list(say("Current and upcoming bookings · ", "Aapki current aur upcoming bookings · ") + t.zone, bookings.map(b =>
      b.type + " · " + b.title + " · " + b.status + "\n" + line(b.start) + " – " + line(b.end)))
      : say("No current or upcoming " + (query.bookingType?.toLowerCase() ?? "trip") + " bookings.", "Koi current ya upcoming " + (query.bookingType ?? "trip") + " booking nahi hai.");
    case "summary": return [t.title + " · " + t.place, range(t) + " · " + t.members.length + " travelers", "", budget, "",
      "Activities: " + t.activities.length,
      ...(bookings.length ? ["Current and upcoming bookings: " + bookings.length] : []),
      ...(tasks.length ? ["Your pending tasks: " + tasks.length] : []),
      ...(polls.length ? ["Polls awaiting your vote: " + polls.length] : [])].join("\n");
  }
}
