import { db, HttpError } from "../core";

function dailyLimit() {
  const value = Number(process.env.AI_DAILY_LIMIT);
  return Number.isSafeInteger(value) && value > 0 && value <= 100000 ? value : 20;
}

export async function usage(userId: string) {
  const limit = dailyLimit();
  const [row] = await db.$queryRaw<{ used: number }[]>`
    SELECT used FROM ai_usage WHERE "userId" = ${userId}::uuid
      AND day = (now() AT TIME ZONE 'Asia/Kolkata')::date`;
  return { limit, remaining: Math.max(0, limit - (row?.used ?? 0)) };
}

// Reserve atomically before generation, including across workers. A new IST
// day replaces the previous counter instead of creating a daily usage log.
export async function reserveRequest(userId: string) {
  const limit = dailyLimit();
  const count = await db.$executeRaw`
    INSERT INTO ai_usage ("userId", day, used)
    VALUES (${userId}::uuid, (now() AT TIME ZONE 'Asia/Kolkata')::date, 1)
    ON CONFLICT ("userId") DO UPDATE SET
      day = EXCLUDED.day,
      used = CASE WHEN ai_usage.day < EXCLUDED.day THEN 1 ELSE ai_usage.used + 1 END
    WHERE ai_usage.day < EXCLUDED.day
       OR (ai_usage.day = EXCLUDED.day AND ai_usage.used < ${limit})`;
  if (!count) throw new HttpError(429, "Daily AI limit reached");
}
