import "./files";
import { router } from "./access";
import "./trips";
import "./planning";
import "./finance";
import express, {
  type ErrorRequestHandler,
  type RequestHandler,
} from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { HttpError, db } from "./core";
import { publicTrip } from "./public-trip";
import { aiChat } from "./ai/chat";
import { usage } from "./ai/usage";
import { history } from "./ai/history";

export function application(identity: RequestHandler[], origin: string) {
  const app = express();
  app.disable("x-powered-by");
  app.use(
    helmet(),
    rateLimit({
      windowMs: 60000,
      limit: 360,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: "Too many requests" },
    }),
  );
  app.get(["/health", "/api/health"], (_, s) =>
    s.set("Cache-Control", "no-store").json({ status: "ok" }),
  );
  app.get("/ready", async (_, s) => {
    await db.$queryRaw`SELECT 1 FROM trips LIMIT 1`;
    s.json({ status: "ready" });
  });
  app.get("/api/public-trip", async (r, s) => {
    s.set("Cache-Control", "private, no-store");
    const trip = await publicTrip(r.get("X-Trip-Link"));
    if (!trip) throw new HttpError(404, "Not found");
    s.json(trip);
  });
  app.use(
    "/api",
    (r, s, next) => {
      s.set("Cache-Control", "private, no-store");
      if (r.headers.origin && r.headers.origin !== origin)
        return next(new HttpError(403, "Origin denied"));
      if (!/^Bearer [^\s]+$/.test(r.headers.authorization || ""))
        return next(new HttpError(401, "Sign in required"));
      next();
    },
    ...identity,
  );
  app.use("/api/ai/history", express.json({ limit: "2mb" }), history);
  app.use("/api", express.json({ limit: "80kb" }));
  app.get("/api/me", (_, s) => {
    const { id, email, name } = s.locals.user;
    s.json({ id, email, name, pic: 0 });
  });
  app.get("/api/ai/usage", async (_, res) => {
    res.json(await usage(res.locals.user.id));
  });
  app.post(["/api/ai/chat", "/api/ai/itinerary"], ...aiChat());
  app.use("/api", router);
  app.use((_, s) => s.status(404).json({ error: "Not found" }));
  const errors: ErrorRequestHandler = (e, r, s, next) => {
    if (s.headersSent) return next(e);
    const status =
      e instanceof HttpError
        ? e.status
        : e instanceof z.ZodError || e.type === "entity.parse.failed"
          ? 400
          : e.type === "entity.too.large"
            ? 413
            : e.code === "P2025"
              ? 404
              : ["P2002", "P2034", "P2003"].includes(e.code)
                ? 409
                : 500;
    if (status >= 500)
      console.error("Request failed", r.method, e.name, e.code);
    const message =
      e instanceof HttpError
        ? e.message
        : status === 400
          ? "Invalid input. Check the fields."
          : status === 404
            ? "Not found"
            : status === 409
              ? "Conflict. Refresh and try again."
              : status === 413
                ? "Request too large"
                : "Service unavailable";
    s.status(status).json({ error: message });
  };
  app.use(errors);
  return app;
}
