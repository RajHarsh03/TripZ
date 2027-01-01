import { Temporal } from "@js-temporal/polyfill";
import { z } from "zod";
import { pollFields } from "../shared/model";
import { itinerary } from "../shared/itinerary";
import { route, member } from "./access";
import { id, title, minor, notes, requireThat, HttpError } from "./core";
import "./polls";
route(
  "patch",
  "/trips/:trip/polls/:key/details",
  async ({ tx, trip, actor, key, body }) => {
    const fields = pollFields.parse(body);
    const where = { id: key, tripId: trip.id };
    const poll = await tx.poll.findUniqueOrThrow({
      where,
      select: {
        authorId: true,
        options: true,
        _count: { select: { votes: true } },
      },
    });
    requireThat(
      actor.role === "Owner" || actor.id === poll.authorId,
      403,
      "Access denied",
    );
    if (
      poll._count.votes &&
      JSON.stringify(fields.options) !== JSON.stringify(poll.options)
    ) {
      throw new HttpError(409, "Poll options are locked after voting starts");
    }
    return tx.poll.update({
      where,
      data: fields,
      select: { id: true, question: true },
    });
  },
);
route("delete", "/trips/:trip/polls/:key", async ({ tx, trip, actor, key }) => {
  const where = { id: key, tripId: trip.id };
  const poll = await tx.poll.findUniqueOrThrow({
    where,
    select: { authorId: true },
  });
  requireThat(
    actor.role === "Owner" || actor.id === poll.authorId,
    403,
    "Access denied",
  );
  return tx.poll.delete({ where, select: { id: true, question: true } });
});
const clock = z.iso
  .time({ precision: -1 })
  .transform((t) => new Date("1970-01-01T" + t + ":00Z"));
const activity = z.strictObject({
  date: z.iso.date().transform((v) => new Date(v)),
  title,
  location: z.string().max(240),
  start: clock,
  end: clock,
  cost: minor,
  notes,
});
route("post", "/trips/:trip/plan/activities", async ({ tx, trip, body }) => {
  const plan = itinerary.parse(body).filter(d => d.stops.length);
  const dates = plan.map(d => new Date(d.date));
  requireThat(dates.length && dates.every(d => d >= trip.start && d <= trip.end),
    400, "Check activity dates and times");
  await tx.day.createMany({
    data: dates.map(date => ({ tripId: trip.id, date, title: "" })),
    skipDuplicates: true,
  });
  const days = await tx.day.findMany({
    where: { tripId: trip.id, date: { in: dates } },
    orderBy: { date: "asc" },
    select: { id: true, activities: { select: { start: true, end: true, position: true } } },
  });
  const rows = plan.flatMap(({ stops }, i) => {
    const day = days[i];
    const next = day.activities.reduce((n, a) => Math.max(n, a.position + 1), 0);
    return stops.map((s, j) => {
      const start = clock.parse(s.start), end = clock.parse(s.end);
      requireThat(!day.activities.some(a => a.start < end && a.end > start),
        400, "Check activity dates and times");
      return { id: crypto.randomUUID(), dayId: day.id, position: next + j, start, end,
        title: s.title, location: s.location, cost: s.estimate * 100, notes: "" };
    });
  });
  await tx.activity.createMany({ data: rows });
  return { id: rows[0].id, title: rows.length === 1 ? rows[0].title : rows.length + " itinerary stops" };
});
const booking = z.strictObject({
  title,
  type: z.enum(["Hotel", "Flight", "Train", "Car", "Experience", "Other"]),
  status: z.enum(["Pending", "Canceled", "Confirmed"]),
  ref: title,
  notes,
  start: z.iso.datetime({ local: true, precision: -1 }),
  end: z.iso.datetime({ local: true, precision: -1 }),
});
function instant(value: string, zone: string) {
  try {
    requireThat(!value.endsWith("Z"));
    return new Date(
      Temporal.PlainDateTime.from(value).toZonedDateTime(zone, {
        disambiguation: "reject",
      }).epochMilliseconds,
    );
  } catch {
    throw new HttpError(
      400,
      "Choose an unambiguous local time in the trip time zone",
    );
  }
}
for (const method of ["post", "patch"] as const) {
  route(
    method,
    method === "post" ? "/trips/:trip/activities" : "/activities/:key",
    async ({ tx, trip, body, key }) => {
      const { date, ...fields } = activity.parse(body);
      requireThat(
        date >= trip.start && date <= trip.end && fields.start < fields.end,
        400,
        "Check activity dates and times",
      );
      const tripId = trip.id;
      const day = await tx.day.upsert({
        where: { tripId_date: { tripId, date } },
        create: { tripId, date, title: "" },
        update: {},
      });
      const data = { ...fields, dayId: day.id };
      const overlap = await tx.activity.count({
        where: {
          dayId: day.id,
          ...(key ? { id: { not: key } } : {}),
          start: { lt: data.end },
          end: { gt: data.start },
        },
      });
      const row = key
        ? await tx.activity.update({
            where: { id: key },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.activity.create({
            data: {
              ...data,
              position: await tx.activity.count({ where: { dayId: day.id } }),
            },
          });
      return { id: row.id, title: row.title, overlap: !!overlap };
    },
  );
  route(
    method,
    method === "post" ? "/trips/:trip/reservations" : "/reservations/:key",
    async ({ tx, trip, body, key }) => {
      const d = booking.parse(body),
        data = {
          ...d,
          start: instant(d.start, trip.zone),
          end: instant(d.end, trip.zone),
        };
      requireThat(data.start < data.end);
      const row = key
        ? await tx.reservation.update({
            where: { id: key, deleted: false },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.reservation.create({ data: { tripId: trip.id, ...data } });
      return { id: row.id, title: row.title };
    },
  );
}
route("delete", "/activities/:key", async ({ tx, key }) =>
  tx.activity.delete({ where: { id: key }, select: { id: true, title: true } }),
);
route("delete", "/reservations/:key", async ({ tx, key }) => {
  await tx.attachment.updateMany({
    where: { reservationId: key },
    data: { status: "removing" },
  });
  return tx.reservation.update({
    where: { id: key, deleted: false },
    data: { deleted: true },
    select: { id: true, title: true },
  });
});
const task = z.strictObject({ title, who: z.union([id, z.literal("")]) });
route("post", "/trips/:trip/checklists", async ({ tx, trip, actor, body }) => {
  const entry = z.union([task, title.transform(title => ({ title, who: "" }))]);
  const list = z.strictObject({ title, items: z.array(entry).max(40).default([]) }).parse(body);
  const ids = [...new Set(list.items.map(item => item.who).filter(Boolean))];
  const members = ids.length ? await tx.membership.findMany({
    where: { tripId: trip.id, status: "active" }, select: { id: true, role: true },
  }) : [];
  requireThat(ids.every(id => members.some(m => m.id === id)), 400, "Choose a member of this trip");
  const created = await tx.checklist.create({
    data: { tripId: trip.id, title: list.title,
      items: { create: list.items.map(({ title, who }) => ({ title, assigneeId: who || null, done: false })) } },
    select: { id: true, title: true, items: { select: { id: true, title: true, assigneeId: true } } },
  });
  if (ids.length) {
    await tx.audit.createMany({ data: created.items.filter(item => item.assigneeId).map(item => ({
      tripId: trip.id, actorId: actor.id, action: "post", entity: "items", target: item.id,
      summary: { title: item.title, assignedTo: item.assigneeId,
        recipients: members.filter(m => m.id !== actor.id &&
          (actor.role === "Owner" || m.role === "Owner" || m.id === item.assigneeId)).map(m => m.id) },
    })) });
  }
  return { id: created.id, title: created.title };
});
route(
  "patch",
  "/trips/:trip/checklists/:key",
  async ({ tx, trip, key, body }) =>
    tx.checklist.update({
      where: { id: key, tripId: trip.id },
      data: z.strictObject({ title }).parse(body),
      select: { id: true, title: true },
    }),
);
route("delete", "/trips/:trip/checklists/:key", async ({ tx, trip, key }) => {
  const where = { id: key, tripId: trip.id };
  await tx.item.deleteMany({
    where: { listId: key, list: { tripId: trip.id } },
  });
  return tx.checklist.delete({ where, select: { id: true, title: true } });
});
route(
  "post",
  "/trips/:trip/checklists/:key/items",
  async ({ tx, trip, key, body }) => {
    const d = task.parse(body);
    await tx.checklist.findUniqueOrThrow({
      where: { id: key, tripId: trip.id },
    });
    if (d.who) await member(tx, trip.id, d.who);
    return tx.item.create({
      data: {
        title: d.title,
        assigneeId: d.who || null,
        listId: key,
        done: false,
      },
      select: { id: true, title: true, assigneeId: true },
    });
  },
);
route("patch", "/items/:key", async ({ tx, trip, actor, key, body }) => {
  const d = z.union([task, z.strictObject({ done: z.boolean() })]).parse(body);
  const { assigneeId, done, title } = await tx.item.findUniqueOrThrow({
    where: { id: key, list: { tripId: trip.id } },
    select: { assigneeId: true, done: true, title: true },
  });
  if ("done" in d) {
    requireThat(
      !assigneeId || assigneeId === actor.id,
      403,
      "You cannot check this item",
    );
    requireThat(d.done && (!assigneeId || !done), 409, "Completed items cannot be changed");
    if (!assigneeId) {
      const result = await tx.itemCompletion.createMany({
        data: [{ itemId: key, memberId: actor.id }],
        skipDuplicates: true,
      });
      requireThat(result.count === 1, 409, "Item already completed");
      return { id: key, title, assigneeId };
    }
  }
  if ("who" in d && d.who) await member(tx, trip.id, d.who);
  const data = "done" in d ? d : {
    title: d.title, assigneeId: d.who || null,
    done: (d.who || null) === assigneeId ? done : false,
  };
  const item = await tx.item.update({
    where: { id: key },
    data: { ...data, version: { increment: 1 } },
    select: { id: true, title: true, assigneeId: true },
  });
  return { ...item, assignmentChanged: item.assigneeId !== assigneeId };
});
route("delete", "/items/:key", async ({ tx, key }) =>
  tx.item.delete({ where: { id: key }, select: { id: true, title: true, assigneeId: true } }),
);
