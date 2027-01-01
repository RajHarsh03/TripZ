import { z } from "zod";
import { tripFields } from "./model";
import { zones } from "./storage";

// A draft can fill visible fields only. IDs, roles and API commands are never accepted.
export const tripDraft = tripFields.omit({ pic: true }).extend({
  budget: z.string().regex(/^\d{1,10}(\.\d{1,2})?$/),
  zone: z.string().refine((zone) => zones.includes(zone)),
  preferences: z.string().trim().max(300).optional(),
}).strict().refine(({ start, end }) => start >= "0001-01-01" && start <= end);

export type TripDraft = z.infer<typeof tripDraft>;

export function wantsTrip(text: string) {
  return /(?:\btrip\b|ट्रिप|यात्रा)/i.test(text) &&
    /\b(?:create|make|start|new|bana\w*|bn[a-z]+)\b|बना|बनाओ|क्रिएट/i.test(text) &&
    !cancelDraft(text);
}

export function cancelDraft(text: string) {
  return /\b(cancel|stop|forget|choro|chhodo|mat banao|don't create|do not create)\b|मत बनाओ/i.test(text);
}
