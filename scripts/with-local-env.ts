// Runs a command with the local Supabase keys, read at run time so they are never written to a file.
// Usage: node scripts/with-local-env.ts npx next dev -p 3100
import { execFileSync, spawnSync } from "node:child_process";

const status = execFileSync("npx", ["--no-install", "supabase", "status", "-o", "env"], {
  encoding: "utf8",
  stdio: ["ignore", "pipe", "ignore"],
});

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
    NEXT_PUBLIC_SUPABASE_ANON_KEY: read("ANON_KEY"),
    SUPABASE_SERVICE_ROLE_KEY: read("SERVICE_ROLE_KEY"),
    // Must match auth.site_url in supabase/config.toml.
    SITE_URL: "http://localhost:3100",
  },
});
process.exit(result.status ?? 1);
