import { db } from "./core";
import type { SharedTrip } from "../shared/model";

export async function publicTrip(token?: string): Promise<SharedTrip | null> {
  if (!token || !/^[\w-]{43}$/.test(token)) return null;
  // Select only public fields, including in nested queries.
  const trip = await db.trip.findFirst({
    relationLoadStrategy: "join",
    where: { status: "active", publicLink: { is: { token } } },
    select: {
      title: true,
      place: true,
      pic: true,
      start: true,
      end: true,
      zone: true,
      days: {
        orderBy: { date: "asc" },
        where: { activities: { some: {} } },
        select: {
          date: true,
          activities: {
            orderBy: [{ start: "asc" }, { position: "asc" }],
            select: { title: true, location: true, start: true, end: true },
          },
        },
      },
    },
  });
  if (!trip) return null;
  const date = (d: Date) => d.toISOString().slice(0, 10);
  const time = (d: Date) => d.toISOString().slice(11, 16);
  return {
    title: trip.title,
    place: trip.place,
    pic: trip.pic,
    zone: trip.zone,
    start: date(trip.start),
    end: date(trip.end),
    days: trip.days.map((day) => ({
      date: date(day.date),
      activities: day.activities.map((a) => ({
        title: a.title,
        location: a.location,
        start: time(a.start),
        end: time(a.end),
      })),
    })),
  };
}
