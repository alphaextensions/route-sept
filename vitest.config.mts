import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";
import { startRun } from "./lib/supabase/test-users.ts";

startRun();
const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

// These need the local Supabase: npm run test:db
const needsDatabase = [
  "lib/account/service.test.ts",
  "lib/admin/service.test.ts",
  "lib/admin/staff.test.ts",
  "lib/attempts/service.test.ts",
  "lib/checks/service.test.ts",
  "lib/course/access.test.ts",
  "lib/course/cards.test.ts",
  "lib/course/progress.test.ts",
  "lib/course/reports.test.ts",
  "lib/course/requests.test.ts",
  "lib/course/today.test.ts",
  "lib/course/weak-spots-store.test.ts",
  "lib/emailed-link.test.ts",
  "lib/sign-in-limit.test.ts",
  "lib/supabase/passwords.test.ts",
];

export default defineConfig({
  resolve: {
    alias: {
      "@": path("."),
      // Outside the Next.js server build, `server-only` throws on import.
      "server-only": path("./node_modules/server-only/empty.js"),
    },
  },
  test: {
    projects: [
      { extends: true, test: { name: "unit", exclude: [...configDefaults.exclude, "reference/**", "e2e/**", ...needsDatabase] } },
      { extends: true, test: { name: "db", include: needsDatabase, testTimeout: 30_000, globalSetup: "./lib/supabase/vitest-teardown.ts" } },
    ],
  },
});
