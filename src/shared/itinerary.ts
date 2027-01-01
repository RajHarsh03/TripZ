import { z } from "zod";
import { tripDraft, type TripDraft } from "./trip-draft";
import { plus, today, type Trip } from "./model";

export function tripContext(t: Trip): TripDraft {
  return { title: t.title, place: t.place, start: t.start, end: t.end,
    zone: t.zone, budget: (t.budget / 100).toFixed(2) };
}

const clock = z.iso.time({ precision: -1 });
export const stop = z.strictObject({
  title: z.string().trim().min(1).max(100),
  location: z.string().trim().min(1).max(140),
  start: clock,
  end: clock,
  estimate: z.number().int().min(0).max(9999999),
}).refine(s => s.start < s.end);

export const plannedDay = z.strictObject({
  date: z.iso.date(),
  stops: z.array(stop).max(4).refine(stops =>
    stops.every((s, i) => !i || stops[i - 1].end <= s.start)),
});
export type PlannedDay = z.infer<typeof plannedDay>;
export const itinerary = z.array(plannedDay).max(100).refine(days =>
  days.every((d, i) => !i || days[i - 1].date < d.date));

export const planRequest = z.strictObject({
  trip: tripDraft,
  dates: z.array(z.iso.date()).min(1).max(10).optional(),
  preferences: z.string().trim().max(300),
  offset: z.number().int().min(0).max(99),
  occupied: z.array(z.strictObject({date: z.iso.date(), start: clock, end: clock})).max(500).optional(),
}).refine(({trip, offset, dates}) => offset < dayCount(trip) &&
  (!dates || (offset + dates.length <= 100 && dates.every((date, i) =>
    date >= trip.start && date <= trip.end && (!i || date > dates[i - 1])))));

export function freeDates(trip: Pick<Trip, "start" | "end" | "zone" | "activities">, now = today(trip.zone)) {
  const occupied = new Set(trip.activities.map(a => a.date));
  const dates: string[] = [];
  let date = now > trip.start ? now : trip.start;
  while (date <= trip.end && dates.length < 100) {
    if (!occupied.has(date)) dates.push(date);
    if (date === trip.end) break;
    date = plus(date, 1);
  }
  return dates;
}

export function dayCount(trip: {start: string; end: string}) {
  return 1 + (Date.parse(trip.end) - Date.parse(trip.start)) / 86400000;
}
