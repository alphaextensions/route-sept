import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { vi } from "vitest";
import { createAdminClient } from "@/lib/supabase/admin";

/** Signs up a learner and returns their id. For tests only, which must delete the learner again. */
export async function newUser(): Promise<string> {
  const { data, error } = await createAdminClient().auth.admin.createUser({ email: `service-${randomUUID()}@example.test` });
  if (error) throw error;
  return data.user.id;
}

/** Gives the learner the premium course from long ago, as tests may move the clock back, until a year from now. For tests only. */
export async function givePremium(
  userId: string,
  dates: { starts_at?: string; expires_at?: string; revoked_at?: string } = {},
): Promise<void> {
  const { error } = await createAdminClient()
    .from("entitlements")
    .insert({
      user_id: userId,
      product: "course",
      starts_at: "2020-01-01T00:00:00Z",
      expires_at: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
      ...dates,
    });
  if (error) throw error;
}

/** For tests only. */
export async function makeStaff(userId: string): Promise<void> {
  const { error } = await createAdminClient().from("staff").insert({ user_id: userId });
  if (error) throw error;
}

/** A database session that stays open between commands, so a test can hold a lock. For tests only. */
export async function openSession() {
  const psql = spawn("docker", [
    ..."exec -i supabase_db_route-sept psql -X -q -A -t -U postgres -v ON_ERROR_STOP=1".split(" "),
  ]);
  const lines = createInterface({ input: psql.stdout })[Symbol.asyncIterator]();
  let errors = "";
  psql.stderr.on("data", (chunk) => (errors += chunk));

  return {
    /** Runs the statements and returns what they print. */
    async run(sql: string): Promise<string> {
      psql.stdin.write(`${sql}\nselect 'end of output';\n`);
      const output: string[] = [];
      for (;;) {
        const { value, done } = await lines.next();
        if (done) throw new Error(`The database session ended: ${errors}`);
        if (value === "end of output") return output.join("\n");
        output.push(value);
      }
    },
    /** Rolls back anything not committed. */
    close: () => void psql.stdin.end(),
  };
}

/**
 * Runs the requests while another session holds the rows that `rows` selects, and lets go once all of them wait.
 * `query`: a part of the text of the queries that will wait. For tests only.
 */
export async function atOnce<T>(rows: string, query: string, requests: (() => Promise<T>)[]): Promise<T[]> {
  const session = await openSession();
  try {
    await session.run(`begin; select from ${rows} for update;`);
    const results = Promise.all(requests.map((request) => request()));
    await vi.waitUntil(
      // Inside a transaction the list of sessions is read once and kept, so ask for a fresh one each time.
      async () =>
        (await session.run(
          `select from pg_stat_clear_snapshot(); select count(*) from pg_stat_activity where cardinality(pg_blocking_pids(pid)) > 0 and query like '%${query}%';`,
        )) === String(requests.length),
      { timeout: 10_000 },
    );
    await session.run("commit;");
    return await results;
  } finally {
    session.close();
  }
}
