import { execFileSync } from "node:child_process";

function run(sql: string, variables: Record<string, string>): void {
  execFileSync(
    "docker",
    [
      ..."exec -i supabase_db_route-sept psql -X -q -U postgres -v ON_ERROR_STOP=1".split(" "),
      ...Object.entries(variables).flatMap(([name, value]) => ["-v", `${name}=${value}`]),
    ],
    { input: sql },
  );
}

/** Makes an attempt older, as if it had been started this many seconds earlier. */
export function shiftBack(id: string, seconds: number): void {
  run("update attempts set started_at = started_at - :'by'::interval, deadline_at = deadline_at - :'by'::interval where id = :'id';", {
    id,
    by: `${seconds} seconds`,
  });
}

/** Copies a finished attempt this many times, each a minute older than the one before. */
export function copyResult(id: string, times: number): void {
  run(
    `insert into attempts (id, user_id, paper, set_kind, mode, content_version, item_ids, option_order, started_at, deadline_at, finished_at, nclc)
     select gen_random_uuid(), user_id, paper, set_kind, mode, content_version, item_ids, option_order,
       started_at - n * interval '1 minute', deadline_at - n * interval '1 minute', finished_at - n * interval '1 minute', nclc
     from attempts, generate_series(1, :'times'::int) n where id = :'id';`,
    { id, times: String(times) },
  );
}

/** Finishes this learner's initial test without its speaking part. */
export function skipSpeaking(email: string): void {
  run(
    `update checks set speaking_skipped = true, finished_at = now()
     where finished_at is null and user_id = (select id from auth.users where email = :'email');`,
    { email },
  );
}

/** Deletes everything that this learner has submitted, as when a text is removed on request. */
export function deleteTexts(email: string): void {
  run("delete from submissions where user_id = (select id from auth.users where email = :'email');", { email });
}
