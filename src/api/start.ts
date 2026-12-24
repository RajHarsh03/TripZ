import { lookup } from "node:dns/promises";

const connection = process.env.NEON_DATABASE_URL;
if (connection && process.env.NODE_ENV !== "production") {
  const { hostname } = new URL(connection);
  if (hostname.endsWith(".aws.neon.tech")) {
    try {
      await lookup(hostname);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOTFOUND") throw error;
      process.env.TRIPZ_LOCAL_DNS = "1";
      console.info(
        "Local DNS could not resolve Neon. Using fallback for database connections.",
      );
    }
  }
}
await import("./server");
