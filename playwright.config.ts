import { defineConfig, devices } from "@playwright/test";

const url = "http://localhost:3100";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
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
