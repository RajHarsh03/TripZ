import {
  DeleteObjectCommand,
  GetObjectCommand,
  CopyObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { z } from "zod";
import { privateBucket } from "./bucket";
import { db, id, requireThat } from "./core";
import { route, router } from "./access";
const formats = {
  "application/pdf": ["255044462d", /\.pdf$/i],
  "image/png": ["89504e470d0a1a0a", /\.png$/i],
  "image/jpeg": ["ffd8ff", /\.jpe?g$/i],
} as const;
const metadata = z.strictObject({
  mime: z.enum(["application/pdf", "image/png", "image/jpeg"]),
  size: z.number().int().positive().max(2097152),
  name: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .regex(/^[\p{L}\p{N} ._()-]+$/u),
  parent: id,
  kind: z.enum(["expense", "booking"]),
});
// Serialize reservations against the caller's trip revision, including quota checks.
router.post("/trips/:trip/attachments/init", async (r, s) => {
  const tripId = id.parse(r.params.trip);
  const version = z.coerce.number().int().positive().parse(r.get("If-Match"));
  const { parent, kind, ...data } = metadata.parse(r.body);
  requireThat(
    formats[data.mime][1].test(data.name),
    400,
    "Check file extension",
  );
  const { client, name: Bucket } = privateBucket();
  const key = tripId + "/" + crypto.randomUUID(),
    fileId = crypto.randomUUID();
  const expenseId = kind === "expense" ? parent : null,
    reservationId = kind === "booking" ? parent : null;
  const [result] = await db.$queryRaw<
    { permitted: boolean; space: boolean; saved: boolean }[]
  >`
 WITH initial AS MATERIALIZED (SELECT version FROM trips WHERE id=${tripId}::uuid), permitted AS (
   SELECT t.id,t.version,m.id AS actor FROM trips t
   JOIN trip_members m ON m."tripId"=t.id
   WHERE t.id=${tripId}::uuid AND t.status='active'
   AND m."userId"=${s.locals.user.id}::uuid AND m.status='active' AND m.role IN ('Owner','Editor')
   AND (EXISTS (SELECT FROM reservations b WHERE b.id=${reservationId}::uuid AND b."tripId"=t.id AND NOT b.deleted)
     OR EXISTS (SELECT FROM expenses e WHERE e.id=${expenseId}::uuid AND e."tripId"=t.id AND e.status<>'void' AND (m.role='Owner' OR e."authorId"=m.id)))
   FOR UPDATE OF t
 ), quota AS (
 SELECT coalesce(sum(size),0)+${data.size}<=52428800 AS fits FROM attachments WHERE "tripId"=${tripId}::uuid AND status IN ('pending','ready')
 ), reserved AS (
 INSERT INTO attachments(id,"tripId","expenseId","reservationId",key,mime,size,name,"uploaderId",status)
 SELECT ${fileId}::uuid,p.id,${expenseId}::uuid,${reservationId}::uuid,${key},${data.mime},${data.size},${data.name},p.actor,'pending'
 FROM permitted p,quota WHERE p.version=${version} AND p.version=(SELECT version FROM initial) AND quota.fits
 RETURNING id,"tripId","uploaderId"
 ), bumped AS (
 UPDATE trips t SET version=t.version+1 FROM reserved a WHERE t.id=a."tripId"
 ), logged AS (
 INSERT INTO audit_logs(id,"tripId","actorId",action,entity,target,summary)
 SELECT gen_random_uuid(),"tripId","uploaderId",'post','init',id,'{}'::jsonb FROM reserved
 )
 SELECT EXISTS(SELECT FROM permitted) AS permitted,(SELECT fits FROM quota) AS space,EXISTS(SELECT FROM reserved) AS saved`;
  requireThat(result.permitted, 403, "Attachment access denied");
  requireThat(result.space, 409, "Trip file limit reached");
  requireThat(result.saved, 409, "Trip changed. Refresh and try again.");
  const url = await getSignedUrl(
    client,
    new PutObjectCommand({
      Bucket,
      Key: "pending/" + key,
      ContentType: data.mime,
      ContentLength: data.size,
    }),
    {
      expiresIn: 180,
      signableHeaders: new Set(["content-type", "content-length"]),
    },
  );
  s.json({ id: fileId, url, version: version + 1 });
});

async function discard(key: string) {
  const { client, name: Bucket } = privateBucket();
  await client
    .send(new DeleteObjectCommand({ Bucket, Key: "private/" + key }))
    .catch(() => console.error("Unpublished copy cleanup failed"));
}

// Validate a server-side snapshot. A replayed upload can only change the staging key.
async function snapshot(f: import("@prisma/client").Attachment) {
  const { client, name: Bucket } = privateBucket();
  const key = f.key + "/" + crypto.randomUUID();
  const Key = "private/" + key;
  try {
    await client.send(
      new CopyObjectCommand({
        Bucket,
        Key,
        CopySource: Bucket + "/pending/" + f.key,
      }),
      { abortSignal: AbortSignal.timeout(30000) },
    );
    const header = await client.send(
      new GetObjectCommand({ Bucket, Key, Range: "bytes=0-7" }),
      { abortSignal: AbortSignal.timeout(15000) },
    );
    const bytes = await header.Body?.transformToByteArray();
    requireThat(
      header.ContentRange?.endsWith("/" + f.size) &&
        header.ContentType === f.mime &&
        bytes &&
        Buffer.from(bytes)
          .toString("hex")
          .startsWith(formats[f.mime as keyof typeof formats][0]),
      400,
      "Unexpected file type or size",
    );
    return key;
  } catch (e) {
    await discard(key);
    throw e;
  }
}
export async function finalize(key: string, userId: string) {
  const f = await db.attachment.findFirstOrThrow({
    where: {
      id: key,
      uploader: { userId, status: "active", role: { in: ["Editor", "Owner"] } },
      trip: { status: "active" },
      status: { in: ["pending", "ready"] },
    },
    include: { trip: { select: { version: true } } },
  });
  if (f.status === "ready") return { id: key, version: f.trip.version };
  const copy = await snapshot(f);
  // Recheck authorization and the parent after remote I/O. Only the winning
  // pending-to-ready transition increments the trip revision and records an audit.
  const [published] = await db.$queryRaw<{ version: number }[]>`
 WITH locked AS (
 SELECT id FROM trips WHERE id=${f.tripId}::uuid AND status='active' FOR UPDATE
 ), published AS (
 UPDATE attachments a SET status='ready', key=${copy}
 FROM locked t,trip_members m
 WHERE a.id=${key}::uuid AND a.status='pending' AND a."tripId"=t.id
 AND m.id=a."uploaderId" AND m."tripId"=t.id AND m."userId"=${userId}::uuid
 AND m.status='active' AND m.role IN ('Owner','Editor')
 AND (EXISTS(SELECT FROM reservations b WHERE b.id=a."reservationId" AND b."tripId"=t.id AND NOT b.deleted)
 OR EXISTS(SELECT FROM expenses e WHERE e.id=a."expenseId" AND e."tripId"=t.id AND e.status<>'void' AND (m.role='Owner' OR e."authorId"=m.id)))
 RETURNING a.id,a."tripId",a."uploaderId"
 ), logged AS (
 INSERT INTO audit_logs(id,"tripId","actorId",action,entity,target,summary)
 SELECT gen_random_uuid(),"tripId","uploaderId",'post','finalize',id,'{}'::jsonb FROM published
 )
 UPDATE trips t SET version=version+1 FROM published p WHERE t.id=p."tripId" RETURNING t.version`;
  if (published) return { id: key, version: published.version };
  await discard(copy);
  const existing = await db.attachment.findFirstOrThrow({
    where: { id: key, status: "ready", uploader: { userId, status: "active" } },
    select: { trip: { select: { version: true } } },
  });
  return { id: key, version: existing.trip.version };
}
router.post("/attachments/:key/finalize", async (r, s) => {
  s.json(await finalize(id.parse(r.params.key), s.locals.user.id));
});
router.get("/attachments/:key/download", async (r, s) => {
  const member = { userId: s.locals.user.id, status: "active" } as const;
  const f = await db.attachment.findFirstOrThrow({
    where: {
      id: id.parse(r.params.key),
      status: "ready",
      trip: {
        status: { not: "deleted" },
        memberships: { some: member },
      },
      OR: [
        { expenseId: null },
        { trip: { memberships: { some: { ...member, role: "Owner" } } } },
        { expense: { payer: member } },
        { expense: { splits: { some: { member } } } },
      ],
    },
    select: { key: true, name: true },
  });
  const { client, name: Bucket } = privateBucket();
  s.json({
    url: await getSignedUrl(
      client,
      new GetObjectCommand({
        Bucket,
        Key: "private/" + f.key,
        ResponseContentDisposition:
          "attachment; filename*=UTF-8''" + encodeURIComponent(f.name),
      }),
      { expiresIn: 60 },
    ),
  });
});
route("delete", "/attachments/:key", async ({ tx, key, actor }) => {
  const f = await tx.attachment.findUniqueOrThrow({
    where: { id: key, status: { in: ["pending", "ready"] } },
  });
  requireThat(
    actor.role === "Owner" || actor.id === f.uploaderId,
    403,
    "Only owner or uploader may delete",
  );
  return tx.attachment.update({
    where: { id: key },
    data: { status: "removing" },
    select: { id: true },
  });
});
export async function cleanup() {
  const created = { lt: new Date(Date.now() - 900000) };
  await db.attachment.updateMany({
    where: {
      status: "pending",
      created: { lt: new Date(Date.now() - 86400000) },
    },
    data: { status: "removing" },
  });
  const rows = await db.attachment.findMany({
    where: {
      created,
      OR: [{ staged: true, status: "ready" }, { status: "removing" }],
    },
    take: 50,
  });
  for (const row of rows) {
    const { client, name: Bucket } = privateBucket();
    const remove = (prefix: string) =>
      client.send(
        new DeleteObjectCommand({
          Bucket,
          Key:
            prefix +
            (prefix === "pending/"
              ? row.key.split("/").slice(0, 2).join("/")
              : row.key),
        }),
      );
    try {
      await remove("pending/");
      if (row.status === "removing") await remove("private/");
      await db.attachment.update({
        where: { id: row.id },
        data: {
          staged: false,
          ...(row.status === "removing" ? { status: "removed" } : {}),
        },
      });
    } catch {
      console.error("File cleanup pending", row.id);
    }
  }
}
