import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";

test.each(["https://abcdefgh.supabase.co", "http://localhost.example.com:54321", "http://localhost@example.com", "not a url", ""])(
  "refuses a database that isn't on this computer: %j",
  (url) => {
    const result = spawnSync(process.execPath, ["scripts/staff.ts", "add", "learner@example.test"], {
      encoding: "utf8",
      env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: "key" },
    });
    expect(result.stderr).toBe("This works on the local database only.\n");
    expect(result.status).toBe(1);
  },
);
