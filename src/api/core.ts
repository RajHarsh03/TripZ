import { PrismaClient, type Prisma } from "@prisma/client";
import { z } from "zod";
import { localAdapter } from "./neon-local";
export const db = new PrismaClient(
  process.env.TRIPZ_LOCAL_DNS === "1" && process.env.NODE_ENV !== "production"
    ? { adapter: localAdapter(process.env.NEON_DATABASE_URL!) }
    : undefined,
);
export type Tx = Prisma.TransactionClient;
export const id = z.uuid(),
  title = z.string().trim().min(1).max(120),
  notes = z.string().max(3000).default(""),
  role = z.enum(["Editor", "Viewer"]);
export const minor = z.number().int().min(0).max(999999999999);
export const version = z.number().int().positive();
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function requireThat(
  value: unknown,
  status: number = 400,
  message = "Invalid request",
): asserts value {
  if (!value) throw new HttpError(status, message);
}
export const config = z.object({
  NEON_DATABASE_URL: z.url().refine((s) => /^postgres(ql)?:/.test(s)),
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().regex(/^pk_(test|live)_/),
  CLERK_SECRET_KEY: z.string().regex(/^sk_(test|live)_/),
  WEB_ORIGIN: z.url().default("http://127.0.0.1:3010"),
  API_PORT: z.coerce.number().int().positive().max(65535).default(4010),
});
export function settings() {
  const render = process.env.RENDER === "true";
  const env = config.safeParse({
    ...process.env,
    API_PORT: render ? process.env.PORT ?? "10000" : process.env.API_PORT,
  });
  if (!env.success)
    throw Error(
      "Missing or invalid environment variables: " +
        env.error.issues.map((i) => i.path.join(".")).join(", "),
    );
  const origin = new URL(env.data.WEB_ORIGIN);
  if (
    origin.origin !== env.data.WEB_ORIGIN ||
    (!["localhost", "127.0.0.1"].includes(origin.hostname) &&
      origin.protocol !== "https:")
  )
    throw Error("Use an exact HTTPS WEB_ORIGIN or a local development origin");
  return { ...env.data, host: render ? "0.0.0.0" : "127.0.0.1" };
}
