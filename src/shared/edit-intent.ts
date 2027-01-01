import { actionDraft, type ActionDraft } from "./action-draft";

type Edit = Extract<ActionDraft, { kind: "edit" }>;

function proposal(field: Edit["field"], title: string, value: string): Edit | undefined {
  const parsed = actionDraft.safeParse({ kind: "edit", field, title, value });
  if (parsed.success && parsed.data.kind === "edit") return parsed.data;
}

export function editIntent(text: string) {
  const q = text.normalize("NFKC").trim().replace(/\s+/g, " ").replace(/[.!]+$/, "");
  if (/\b(add|create|new|nayi|naya|banao)\b/i.test(q)) return;
  const booking = q.match(/^(.+?) booking (?:ka status )?(confirm(?:ed)?|pending|cancel(?:led|ed)?) (?:mark |set )?(?:karo|kro|kar do|kr do)$/i);
  if (booking) return proposal("bookingStatus", booking[1],
    /^confirm/i.test(booking[2]) ? "Confirmed" : /^pending/i.test(booking[2]) ? "Pending" : "Canceled");
  const time = q.match(/^(.+?) activity (?:ka time )?(\d{1,2})(?::([0-5]\d))? *(am|pm)? (?:kar do|kr do|karo|kro)$/i);
  if (time && (time[4] || time[3])) {
    let hour = Number(time[2]);
    if (time[4]) {
      if (hour < 1 || hour > 12) return;
      hour = hour % 12 + (time[4].toLowerCase() === "pm" ? 12 : 0);
    }
    if (hour < 24) return proposal("activityTime", time[1], String(hour).padStart(2, "0") + ":" + (time[3] ?? "00"));
  }
  const unassign = q.match(/^(.+?)(?: checklist(?: item)?)?(?: ko)? unassign(?:ed)? (?:kar do|kr do|karo|kro)$/i);
  if (unassign) return proposal("taskAssignee", unassign[1], "UNASSIGNED");
  const assign = q.match(/^(.+?) (?:checklist(?: item)?|ko) (.+?) ko assign (?:kar do|kr do|karo|kro)$/i);
  if (assign) return proposal("taskAssignee", assign[1], assign[2]);
  const amount = q.match(/^(.+?) (?:expense|bill) (?:ka amount )?(?:₹?[\d,.]+ se )?₹?([\d,]+(?:\.\d{1,2})?) (?:kar do|kr do|karo|kro)$/i);
  if (amount) return proposal("expenseAmount", amount[1], amount[2].replaceAll(",", ""));
}

export function requestsEdit(text: string) {
  return /\b(edit|change|update|reschedule|move|mark|assign|unassign(?:ed)?|badlo|badal|modify)\b|\bbooking\b.*\b(confirm(?:ed)?|pending|cancel(?:led|ed)?)\b|\b(activity|expense|bill)\b.*\b(kar do|kr do)\b/i.test(text)
    && !/\b(add|create|new|naya|nayi|banao)\b/i.test(text);
}
