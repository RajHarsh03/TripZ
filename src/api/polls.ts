import { Prisma } from "@prisma/client";
import { z } from "zod";
import { pollFields } from "../shared/model";
import { router } from "./access";
import { db, id, requireThat } from "./core";

// Each write, trip revision and audit event commit together in one round trip.
async function writePoll(
  trip: string,
  user: string,
  revision: string | undefined,
  action: "post" | "patch",
  write: Prisma.Sql,
) {
  const version = z.coerce.number().int().positive().parse(revision);
  const [result] = await db.$queryRaw<
    { allowed: boolean; active: boolean; current: boolean; id: string | null }[]
  >`
    WITH member AS (
      SELECT t.id,t.status,t.version,m.id AS actor,m.role
      FROM trips t JOIN trip_members m ON m."tripId"=t.id
      WHERE t.id=${trip}::uuid AND t.status <> 'deleted'
        AND m."userId"=${user}::uuid AND m.status='active'
        AND (m.role IN ('Owner','Editor') OR ${action === "patch"})
      FOR UPDATE OF t
    ), allowed AS (
      SELECT * FROM member WHERE status='active' AND version=${version}
    ), saved AS (${write}), bumped AS (
      UPDATE trips SET version=version+1 WHERE id=${trip}::uuid AND EXISTS(SELECT FROM saved)
    ), logged AS (
      INSERT INTO audit_logs(id,"tripId","actorId",action,entity,target,summary)
      SELECT gen_random_uuid(),a.id,a.actor,${action},'polls',s.id,
        jsonb_build_object('title',s.question,'recipients',(
          SELECT jsonb_agg(m.id) FROM trip_members m
          WHERE m."tripId"=a.id AND m.status='active' AND m.id<>a.actor
          AND (a.role='Owner' OR m.role='Owner' OR
            (${action === "patch"} AND m.role='Editor' AND EXISTS (
              SELECT FROM polls p WHERE p.id=s.id AND p."tripId"=a.id AND p."authorId"=m.id
            )))
        )) FROM allowed a CROSS JOIN saved s
    )
    SELECT EXISTS(SELECT FROM member) AS allowed,
      EXISTS(SELECT FROM member WHERE status='active') AS active,
      EXISTS(SELECT FROM allowed) AS current, (SELECT id FROM saved) AS id`;
  requireThat(result.allowed, 403, "Access denied");
  requireThat(result.active, 409, "Trip is archived");
  requireThat(result.current, 409, "Trip changed. Refresh and try again.");
  requireThat(result.id, 400, "Invalid poll option");
  return { id: result.id, version: version + 1 };
}

router.post("/trips/:trip/polls", async (r, s) => {
  const { question, options } = pollFields.parse(r.body);
  const write = Prisma.sql`
    INSERT INTO polls(id,"tripId","authorId",question,options)
    SELECT gen_random_uuid(),id,actor,${question},ARRAY[${Prisma.join(options)}]::text[] FROM allowed
    RETURNING id,question`;
  s.json(
    await writePoll(
      id.parse(r.params.trip),
      s.locals.user.id,
      r.get("If-Match"),
      "post",
      write,
    ),
  );
});

router.patch("/trips/:trip/polls/:key", async (r, s) => {
  const { choice } = z
    .strictObject({ choice: z.number().int().min(0).max(9) })
    .parse(r.body);
  const key = id.parse(r.params.key);
  const write = Prisma.sql`
    INSERT INTO poll_votes("pollId","memberId",choice)
    SELECT p.id,a.actor,${choice}::int FROM allowed a JOIN polls p ON p."tripId"=a.id
    WHERE p.id=${key}::uuid AND ${choice}<cardinality(p.options)
    ON CONFLICT ("pollId","memberId") DO NOTHING
    RETURNING "pollId" AS id,(SELECT question FROM polls WHERE id=poll_votes."pollId") AS question`;
  s.json(
    await writePoll(
      id.parse(r.params.trip),
      s.locals.user.id,
      r.get("If-Match"),
      "patch",
      write,
    ),
  );
});
