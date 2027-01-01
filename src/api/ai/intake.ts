import { z } from "zod";
import { tripDraft } from "../../shared/trip-draft";
import { zones } from "../../shared/storage";
import { cancelDraft, wantsTrip } from "../../shared/trip-draft";

export function intakeQuestions(earlier: string[], history: {question:string; answer:string}[], current: string) {
  const reset = history.findLastIndex(t => t.answer.startsWith("Proposed trip: ") || cancelDraft(t.question));
  const questions = [
    ...(reset < 0 ? earlier : []),
    ...history.slice(reset + 1).map(t => t.question),
    current,
  ];
  return !cancelDraft(current) && questions.some(wantsTrip) ? questions : null;
}

export const extraction = {
  responseMimeType: "application/json",
  responseJsonSchema: {
    type: "object",
    properties: {
      place: {type: "string", description: "Destination only"},
      start: {type: "string", description: "Start date YYYY-MM-DD"},
      end: {type: "string", description: "Explicit inclusive end date YYYY-MM-DD, empty for duration"},
      days: {type: "integer", description: "Trip duration in days, 0 if absent"},
      budget: {type: "string", description: "Total INR as decimal digits. 35k means 35000. No currency symbols."},
      zone: {type: "string", description: "Destination IANA time zone, Asia/Kolkata for India"},
      language: {type: "string", enum: ["English", "Hinglish", "Hindi"]},
      preferences: {type: "string", description: "Only explicit group size and travel interests, up to 200 characters. Empty if none."},
    },
    required: ["place", "start", "end", "days", "budget", "zone", "language", "preferences"],
  },
};

const details = z.strictObject({
  place: z.string().trim().max(80),
  start: z.union([z.literal(""), z.iso.date()]),
  end: z.union([z.literal(""), z.iso.date()]),
  days: z.number().int().min(0).max(3660),
  budget: z.string().regex(/^(?:\d{1,10}(?:\.\d{1,2})?)?$/),
  zone: z.string(),
  language: z.enum(["English", "Hinglish", "Hindi"]),
  preferences: z.string().trim().max(300).optional(),
});

export function reviewDetails(raw: string) {
  const { place, start, end, days, budget, zone, language, preferences } = details.parse(JSON.parse(raw));
  const hindi = language === "Hindi";
  const missing = [];
  if (!place) missing.push(hindi ? "जगह" : "destination");
  if (!start) missing.push(hindi ? "शुरुआत की तारीख" : "start date");
  if (!end && !days) missing.push(hindi ? "कितने दिन" : "end date or duration");
  if (!budget) missing.push(hindi ? "कुल बजट (₹)" : "total budget (₹)");
  if (place && !zones.includes(zone)) missing.push(hindi ? "समय क्षेत्र" : "time zone");
  if (missing.length) {
    const fields = missing.join(", ");
    return { reply: hindi ? "ये जानकारी बताएं — " + fields : language === "Hinglish"
      ? "Trip ke liye bas ye details batao — " + fields : "Please share your " + fields + "." };
  }
  const last = new Date(start);
  last.setUTCDate(last.getUTCDate() + days - 1);
  const calculated = last.toISOString().slice(0, 10);
  if (end && (end < start || (days && end !== calculated)))
    return { reply: "The dates don’t match. What are the exact start and end dates?" };
  const draft = tripDraft.parse({
    title: place.length <= 65 ? place + " Trip" : place.slice(0, 70),
    place, start, end: end || calculated, budget, zone,
    ...(preferences ? { preferences } : {}),
  });
  return { draft };
}
