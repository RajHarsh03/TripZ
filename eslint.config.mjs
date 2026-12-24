import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";
export default defineConfig([
  ...next,
  ...ts,
  // TripZ uses pre-sized local images without an image optimization server.
  {
    files: ["src/app/page.tsx","src/components/trip-app.tsx", "src/components/ui.tsx", "src/components/workspace.tsx"],
    rules: { "@next/next/no-img-element": "off" },
  },
  globalIgnores([".next/**", "out/**", ".review/**", "next-env.d.ts"]),
]);
