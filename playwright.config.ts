import { defineConfig, devices } from "@playwright/test";
import { startRun } from "./lib/supabase/test-users";

startRun();
const url = "http://localhost:3100";

export default defineConfig({
  testDir: "e2e",
  globalTeardown: "./lib/supabase/playwright-teardown.ts",
  fullyParallel: true,
  // All workers share one server and one local database, and each test makes its own accounts, so they don't meet. More
  // workers than this compete with the server, the database and the browsers for the processor, and time limits are missed.
  // GitHub's machines have 4 processors; there the suite is split over several machines instead (.github/workflows/ci.yml).
  workers: process.env.CI ? 2 : "50%",
  forbidOnly: !!process.env.CI,
  // CI keeps the report when a test fails.
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: url },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  // A production build, so the tests see what learners get. It is made only when something changed since the last one.
  webServer: {
    command:
      "node scripts/with-local-env.ts node scripts/e2e-build.ts && node scripts/with-local-env.ts npm run start -- -p 3100",
    url,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
