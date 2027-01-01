import { cleanup } from "./files";
import { cleanupChats } from "./ai/history";
import { clerkMiddleware, getAuth, clerkClient } from "@clerk/express";
import { settings, db, HttpError } from "./core";
import { application } from "./app";
const env = settings();
// Cache only the subject-to-ID mapping. Every request still checks the token and live membership.
const identities = new Map<string, string>();
const resolving = new Map<string, Promise<import("@prisma/client").User>>();
async function syncProfile(userId: string) {
  // Overlap the database connection with Clerk verification on cold starts.
  const [profile, existing] = await Promise.all([
    clerkClient.users.getUser(userId).catch(() => null),
    db.user.findUnique({ where: { clerkId: userId } }),
  ]);
  if (!profile) throw new HttpError(503, "Identity service unavailable");
  const primary = profile.primaryEmailAddress;
  if (primary?.verification?.status !== "verified")
    throw new HttpError(403, "Verify your primary email");
  const data = {
    email: primary.emailAddress.toLowerCase(),
    name: profile.fullName || primary.emailAddress.split("@")[0],
  };
  const user =
    existing && existing.email === data.email && existing.name === data.name
      ? existing
      : await db.user.upsert({
          where: { clerkId: userId },
          create: { clerkId: userId, ...data },
          update: data,
        });

  if (!identities.has(userId)) {
    identities.set(userId, user.id);
    setTimeout(() => identities.delete(userId), 60000).unref();
  }
  return user;
}
const app = application(
  [
    (r, _s, next) => {
      delete r.headers.cookie;
      next();
    },
    clerkMiddleware({
      authorizedParties: [env.WEB_ORIGIN],
      publishableKey: env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
      secretKey: env.CLERK_SECRET_KEY,
    }),
    async (r, s, next) => {
      const { userId } = getAuth(r);
      if (!userId) return next(new HttpError(401, "Sign in required"));

      // Only the inbox and invite responses rely on a verified email.
      const known = identities.get(userId);
      if (
        known &&
        /^\/api\/(trips|items|expenses|activities|settlements|reservations|attachments)(\/|$)/.test(
          r.path,
        )
      ) {
        s.locals.user = { id: known };
      } else {
        const pending =
          resolving.get(userId) ??
          syncProfile(userId).finally(() => resolving.delete(userId));
        resolving.set(userId, pending);
        s.locals.user = await pending;
      }
      next();
    },
  ],
  env.WEB_ORIGIN,
);
app.listen(env.API_PORT, env.host, () =>
  console.log("TripZ API listening on", env.API_PORT),
);

function expireChats() {
  cleanupChats().catch(() => console.error("Chat cleanup unavailable"));
}
expireChats();
setInterval(expireChats, 60 * 60 * 1000).unref();

setInterval(
  () => cleanup().catch(() => console.error("Cleanup unavailable")),
  300000,
).unref();
