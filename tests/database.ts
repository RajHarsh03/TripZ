import EmbeddedPostgres from "embedded-postgres";
import { randomBytes } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
const probe = createServer();
await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
const address = probe.address();
if (!address || typeof address === "string") throw Error("No local port");
const port = address.port;
await new Promise<void>((resolve) => probe.close(() => resolve()));
const password = randomBytes(30).toString("hex");
const folder = await mkdtemp(join(process.cwd(), ".test-db-"));
const pg = new EmbeddedPostgres({
  databaseDir: folder,
  user: "postgres",
  password,
  port,
  persistent: false,
  initdbFlags: ["--encoding=UTF8"],
  postgresFlags: ["-h", "127.0.0.1"],
  onLog: () => {},
  onError: () => {},
});
process.env.NEON_DATABASE_URL =
  "postgresql://postgres:" + password + "@127.0.0.1:" + port + "/postgres";
process.env.TRIPZ_EPHEMERAL = "1";
delete process.env.RESEND_API_KEY;
async function run(file: string, args: string[]) {
  const child = spawn(process.execPath, [file, ...args], {
    stdio: "inherit",
    env: process.env,
  });
  await new Promise<void>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (n) =>
      n === 0 ? resolve() : reject(Error("Failed: " + file)),
    );
  });
}
await pg.initialise();
await pg.start();
try {
  await run("node_modules/prisma/build/index.js", ["migrate", "deploy"]);
  await run("node_modules/vitest/vitest.mjs", ["run", "--reporter=verbose"]);
  if (process.argv.includes("--browser"))
    await run("node_modules/tsx/dist/cli.mjs", ["tests/flows.mjs"]);
} finally {
  await pg.stop();
}
