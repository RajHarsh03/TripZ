import { Router } from "express";
import { z } from "zod";
import { db, id, requireThat, title, version } from "../core";
import { itinerary } from "../../shared/itinerary";
import { tripDraft } from "../../shared/trip-draft";
import { actionDraft } from "../../shared/action-draft";
import { covers } from "../../shared/storage";
import { lookup } from "../../shared/trip-answers";

const content = z.strictObject({
  turns: z.array(z.strictObject({
    question: z.string().min(1).max(2000),
    answer: z.string().max(50000),
    read: lookup.optional(),
    draft: tripDraft.optional(),
    action: actionDraft.optional(),
    cover: z.number().int().refine(n => covers.includes(n)).optional(),
    assigned: z.record(z.string().regex(/^(?:[0-9]|[1-3][0-9])$/), z.union([id, z.literal("")])).optional(),
  })).min(1),
  planning: z.string().max(2000),
  proposal: z.strictObject({ trip: tripDraft, days: itinerary }).nullable(),
  version: version.optional(),
  notice: z.string().max(500),
});
const summary = { id: true, title: true, updated: true, revision: true } as const;
export const history = Router();

function cutoff() {
  return new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
}

export function cleanupChats() {
  return db.assistantChat.deleteMany({ where: { updated: { lte: cutoff() } } });
}

history.use(async (r, s, next) => {
  s.set("Cache-Control", "private, no-store");
  const userId = id.parse(s.locals.user.id);
  const tripId = r.query.trip === undefined ? null : id.parse(r.query.trip);
  if (tripId) {
    const member = await db.membership.findFirst({
      where: { tripId, userId, status: "active", trip: { status: { not: "deleted" } } },
      select: { id: true },
    });
    requireThat(member, 404, "Not found");
  }
  s.locals.scope = { userId, tripId };
  // Keep expired chats inaccessible even while the cleanup worker is asleep.
  s.locals.activeChats = { userId, tripId, updated: { gt: cutoff() } };
  next();
});

history.get("/", async (r, s) => {
  const where = s.locals.activeChats;
  const orderBy = { updated: "desc" } as const;
  if (r.query.latest === "1") {
    const chat = await db.assistantChat.findFirst({ where, orderBy, select: { ...summary, content: true } });
    return s.json({ chat });
  }
  const skip = z.coerce.number().int().nonnegative().parse(r.query.offset ?? 0);
  s.json(await db.assistantChat.findMany({ where, orderBy, select: summary, skip, take: 30 }));
});

history.get("/:id", async (r, s) => {
  const chat = await db.assistantChat.findFirst({
    where: { ...s.locals.activeChats, id: id.parse(r.params.id) }, select: { ...summary, content: true },
  });
  requireThat(chat, 404, "Not found");
  s.json({ chat });
});

history.put("/:id", async (r, s) => {
  const where = { ...s.locals.scope, id: id.parse(r.params.id) };
  const data = content.parse(r.body.content);
  const revision = z.number().int().nonnegative().parse(r.body.revision);
  if (!revision) {
    const name = data.turns[0].question.replace(/\s+/g, " ").trim();
    await db.assistantChat.create({ data: { ...where, title: Array.from(name).slice(0, 64).join(""), content: data } });
  } else {
    const result = await db.assistantChat.updateMany({
      where: { ...where, revision, updated: { gt: cutoff() } },
      data: { content: data, updated: new Date(), revision: { increment: 1 } },
    });
    requireThat(result.count, 409, "Chat changed");
  }
  s.json({ revision: revision + 1 });
});

history.patch("/:id", async (r, s) => {
  const result = await db.assistantChat.updateMany({
    where: { ...s.locals.activeChats, id: id.parse(r.params.id) },
    data: { title: title.parse(r.body.title) },
  });
  requireThat(result.count, 404, "Not found");
  s.json({ ok: true });
});

history.delete("/:id", async (r, s) => {
  const result = await db.assistantChat.deleteMany({
    where: { ...s.locals.scope, id: id.parse(r.params.id) },
  });
  requireThat(result.count, 404, "Not found");
  s.json({ ok: true });
});
