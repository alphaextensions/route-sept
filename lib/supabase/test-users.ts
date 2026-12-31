import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

// For tests only: the accounts that they make in the local database, and taking them away again.

/** Names this run of tests in the emails it makes up. The two test configurations set it, and their workers inherit it. */
export const startRun = () => void (process.env.TEST_RUN ??= randomUUID().slice(0, 8));

export const testEmail = (kind: "e2e" | "service") => `${kind}-${randomUUID()}-${process.env.TEST_RUN}@example.test`;

/**
 * Deletes the accounts of this run, with all that belongs to them. Another run may be going on, so its accounts stay. Those of
 * runs that were broken off go after a day.
 */
export function deleteTestUsers(): void {
  const run = process.env.TEST_RUN;
  if (!run) throw new Error("This run of tests has no name");
  execFileSync(
    "docker",
    [..."exec -i supabase_db_route-sept psql -X -q -U postgres -v ON_ERROR_STOP=1 -v".split(" "), `run=${run}`],
    {
      input: `begin;
        create temporary table gone on commit drop as select id from auth.users where email like '%@example.test' and (
          email like '%-' || :'run' || '@example.test'
          or (email ~ '^(e2e|service|admin|password|staff)-[0-9a-f]{8}-' and created_at < now() - interval '1 day')
        );
        delete from public.admin_audit where target_user in (select id from gone) or staff_id in (select id from gone);
        delete from auth.users where id in (select id from gone);
        commit;`,
      stdio: ["pipe", "ignore", "inherit"],
    },
  );
}
