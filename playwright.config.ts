import { defineConfig, devices } from "@playwright/test";
import { startRun } from "./lib/supabase/test-users";

startRun();
const url = "http://localhost:3100";

export default defineConfig({
  testDir: "e2e",
  globalTeardown: "./lib/supabase/playwright-teardown.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // CI keeps the report when a test fails.
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: url },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  // A production build, so the tests see what learners get.
  webServer: {
    command:
      "node scripts/with-local-env.ts npm run build && node scripts/with-local-env.ts npm run start -- -p 3100",
    url,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
