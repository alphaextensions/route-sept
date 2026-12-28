import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { expect, test } from "vitest";

test("says what to do when supabase status fails", () => {
  // A stand-in npx that fails, as `supabase status` does while the database is stopped.
  const bin = mkdtempSync(join(tmpdir(), "no-supabase-"));
  writeFileSync(join(bin, "npx"), "#!/bin/sh\nexit 1\n");
  chmodSync(join(bin, "npx"), 0o755);
  const result = spawnSync(process.execPath, ["scripts/with-local-env.ts", "true"], {
    encoding: "utf8",
    env: { ...process.env, PATH: bin + delimiter + process.env.PATH },
  });
  rmSync(bin, { recursive: true });

  expect(result.status).toBe(1);
  expect(result.stderr).toBe(
    "Could not read the local Supabase keys. Is the local database running? Start it with: npm run db:start\n",
  );
});
