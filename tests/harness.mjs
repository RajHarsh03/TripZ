import express from "express";
import { build } from "esbuild";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import { db } from "../src/api/core.ts";
import { application } from "../src/api/app.ts";

export async function start() {
  if (
    process.env.TRIPZ_EPHEMERAL !== "1" ||
    new URL(process.env.NEON_DATABASE_URL).hostname !== "127.0.0.1"
  )
    throw Error("Requires temporary database");
  const users = new Map();
  for (const [first, name] of [
    ["Arjun", "Arjun Mehta"],
    ["Riya", "Riya Shah"],
  ]) {
    users.set(
      randomUUID(),
      await db.user.create({
        data: {
          name,
          email: first.toLowerCase() + "@example.com",
          clerkId: randomUUID(),
        },
      }),
    );
  }
  const outer = express();
  const bundle = await build({
    bundle: true,
    outfile: "test.js",
    format: "esm",
    write: false,
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: {
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: `
 import {createRoot} from "react-dom/client"
 import Page from "./src/components/trip-app"
 import SharedItinerary from "./src/components/shared-itinerary"
 createRoot(document.getElementById("app")).render(location.pathname === "/share" ? <SharedItinerary /> : <Page getToken={async()=>location.pathname.slice(1)} signOut={async()=>{}}/>)
 `,
    },
  });
  outer.get("/icon.svg", (_, s) =>
    s.sendFile("src/app/icon.svg", { root: process.cwd() }),
  );
  outer.use(express.static("public"));
  for (const key of [...users.keys(), "share"])
    outer.get("/" + key, (_, s) =>
      s.send(
        '<!doctype html><meta name="viewport" content="width=device-width"><style>*{box-sizing:border-box}body{margin:0}' +
          readFileSync("src/app/style.css", "utf8").replace(
            '@import "tailwindcss";',
            "",
          ) +
          bundle.outputFiles[1].text +
          '</style><div id="app"></div><script type="module" src="/test.js"></script>',
      ),
    );
  outer.get("/test.js", (_, s) =>
    s.type("js").send(bundle.outputFiles[0].text),
  );
  const server = outer.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  outer.use(
    application(
      [
        (r, s, next) => {
          s.locals.user = users.get(r.headers.authorization.slice(7));
          if (s.locals.user) next();
          else s.sendStatus(401);
        },
      ],
      origin,
    ),
  );
  return {
    url: (name) =>
      origin + "/" + [...users].find(([, u]) => u.name.startsWith(name))[0],
    stop: async () => {
      server.close();
      await db.$disconnect();
    },
  };
}
