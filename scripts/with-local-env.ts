// Runs a command with the local Supabase keys, read at run time so they are never written to a file.
// Usage: node scripts/with-local-env.ts npx next dev -p 3100
import { execFileSync, spawnSync } from "node:child_process";

function localStatus(): string {
  try {
    return execFileSync("npx", ["--no-install", "supabase", "status", "-o", "env"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    console.error("Could not read the local Supabase keys. Is the local database running? Start it with: npm run db:start");
    process.exit(1);
  }
}

const status = localStatus();

function read(name: string): string {
  const value = status.match(new RegExp(`^${name}="(.*)"$`, "m"))?.[1];
  if (!value) throw new Error(`supabase status gave no ${name}. Is the local database running? (npm run db:start)`);
  return value;
}

const [command, ...args] = process.argv.slice(2);
const result = spawnSync(command, args, {
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: read("API_URL"),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: read("PUBLISHABLE_KEY"),
    SUPABASE_SERVICE_ROLE_KEY: read("SECRET_KEY"),
    // Must match auth.site_url in supabase/config.toml.
    SITE_URL: "http://localhost:3100",
    // Longer than auth.email.max_frequency in supabase/config.toml, and short enough for the tests.
    LINK_WAIT_SECONDS: "5",
  },
});
process.exit(result.status ?? 1);
