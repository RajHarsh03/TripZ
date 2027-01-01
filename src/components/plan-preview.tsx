import { X } from "lucide-react";
import { dayCount, itinerary, type PlannedDay } from "@/shared/itinerary";
import { fmt, money, plus, type Trip } from "@/shared/model";
import type { TripDraft } from "@/shared/trip-draft";
import type { transport } from "@/client/transport";
import { Button } from "./ui";
import { UserError } from "@/shared/user-error";

export type Plan = { trip: TripDraft; days: PlannedDay[] };

export function matchesPlan(plan: Plan, trip: TripDraft) {
  return plan.trip.place === trip.place && plan.trip.start === trip.start &&
    plan.trip.end === trip.end && plan.trip.zone === trip.zone;
}

export type Send = ReturnType<typeof transport>["send"];

export async function generatePlan(send: Send, trip: TripDraft, preferences: string,
  days: PlannedDay[], offset: number, existing?: Trip["activities"], dates?: string[]) {
  const occupied = dates ? [] : existing?.filter(a => a.date >= plus(trip.start, offset) &&
    a.date <= plus(trip.start, offset + 9)).map(({ date, start, end }) => ({ date, start, end }));
  const result = await send<{ days: PlannedDay[] }>({
    path: "/ai/itinerary", method: "POST", body: { trip, offset, preferences, occupied, dates },
  });
  const proposed = itinerary.parse(result.days);
  if (dates && (proposed.length !== dates.length || proposed.some((day, i) => day.date !== dates[i])))
    throw new UserError("The dates didn’t match your free days. Please regenerate.", 409);
  let skipped = 0;
  for (const day of proposed) {
    day.stops = day.stops.filter(s => {
      const conflict = existing?.some(a => a.date === day.date &&
        ((a.start < s.end && a.end > s.start) || a.title.toLowerCase() === s.title.toLowerCase()));
      if (conflict) skipped++;
      return !conflict;
    });
  }
  return {
    plan: { trip: { ...trip, preferences }, days: itinerary.parse([...days.slice(0, offset), ...proposed]) },
    notice: skipped ? "Skipped " + skipped + " stops already planned or overlapping." : "",
  };
}

export function planError(error: unknown) {
  const status = error instanceof UserError ? error.status : undefined;
  if (status === 404) return "Itinerary planning is unavailable right now. Please try again later.";
  if (status === 422) return "The suggested times didn’t fit the trip. Please generate another plan.";
  if (error instanceof UserError && status !== undefined && status < 500) return error.message;
  return "The travel assistant couldn’t finish the itinerary. Please try again.";
}

export function PlanDays({plan, update, loading, more, freeCount}: {
  freeCount?: number;
  plan: Plan; update: (plan: Plan) => void; loading: boolean; more: (button: HTMLButtonElement) => void;
}) {
  const days = plan.days;
  const total = freeCount ?? dayCount(plan.trip);
  const next = Math.min(10, total - days.length, 100 - days.length);
  const first = days.findIndex(day => day.stops.length > 0);
  const estimate = days.flatMap(d => d.stops).reduce((sum, s) => sum + s.estimate, 0);

  return <>
      <p>{days.length} of {total} {freeCount !== undefined && "free "}{total === 1 ? "day" : "days"} · {money(estimate * 100)} estimated</p>
      {estimate > Number(plan.trip.budget) && Number(plan.trip.budget) > 0 &&
        <p role="status">These estimates exceed your budget.</p>}
      {days.map(({date, stops}, i) => (
        <details key={date} open={i === first}>
          <summary>Day {dayCount({ start: plan.trip.start, end: date })} · {fmt(date)} · {stops.length} stops</summary>
          {stops.map((s, j) => (
            <div key={s.start}>
              <div><small>{s.start} – {s.end}</small>
                <strong>{s.title}</strong>
                <p>{s.location} · {money(s.estimate * 100)}</p>
              </div>
              <Button variant="icon" disabled={loading} aria-label={"Remove " + s.title}
                onClick={() => update({ ...plan, days: days.map(day => day.date === date ?
                  { date, stops: stops.filter((_, index) => index !== j) } : day) })}><X /></Button>
            </div>
          ))}
        </details>
      ))}
      {next > 0 &&
        <Button variant="light" disabled={loading} onClick={e => more(e.currentTarget)}>
          Plan next {next} {next === 1 ? "day" : "days"}
        </Button>}
      <p>Check times and prices before you go. These estimates won’t be added as expenses.</p>
  </>;
}
