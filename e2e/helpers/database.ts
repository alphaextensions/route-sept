import { execFileSync } from "node:child_process";

/** Returns what the statements print. */
function run(sql: string, variables: Record<string, string>): string {
  return execFileSync(
    "docker",
    [
      ..."exec -i supabase_db_route-sept psql -X -q -A -t -U postgres -v ON_ERROR_STOP=1".split(" "),
      ...Object.entries(variables).flatMap(([name, value]) => ["-v", `${name}=${value}`]),
    ],
    { input: sql, encoding: "utf8" },
  ).trim();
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

/** Gives this learner the premium course for a year, or until this moment. */
export function givePremium(email: string, until = ""): void {
  run(
    `insert into entitlements (user_id, product, starts_at, expires_at)
     select id, 'course', now() - interval '1 minute', coalesce(nullif(:'until', '')::timestamptz, now() + interval '1 year')
     from auth.users where email = :'email';`,
    { email, until },
  );
}

/** Ends this learner's premium now. */
export function endPremium(email: string): void {
  run("update entitlements set revoked_at = now() where user_id = (select id from auth.users where email = :'email');", { email });
}

/** What this learner has reported, as "lesson step: note". */
export function reportsOf(email: string): string[] {
  const query = `select lesson_id || ' ' || step_id || ': ' || coalesce(note, '') from problem_reports
    where user_id = (select id from auth.users where email = :'email') order by id;`;
  return run(query, { email }).split("\n").filter(Boolean);
}

/** How many phrases this learner has in review. */
export const cardsOf = (email: string): number =>
  Number(run("select count(*) from review_cards where user_id = (select id from auth.users where email = :'email');", { email }));

/** The learner's answers in the current run of a lesson, by step id. */
export const answersOf = (email: string, lesson: string): Record<string, { right: boolean; tries: number }> =>
  JSON.parse(
    run(
      "select coalesce((select answers from lesson_progress where lesson_id = :'lesson' and user_id = (select id from auth.users where email = :'email')), '{}');",
      { email, lesson },
    ),
  );

/** What the server has of the text in a writing step. */
export const textOf = (email: string, lesson: string, step: string): string =>
  run(
    "select body from lesson_work where lesson_id = :'lesson' and step_id = :'step' and user_id = (select id from auth.users where email = :'email');",
    { email, lesson, step },
  );

/** Puts phrases into this learner's review. `due`: the day they come back, YYYY-MM-DD. */
export function addPhrases(email: string, phrases: { fr: string; en: string; due: string; stage?: number }[]): void {
  run(
    `insert into review_cards (user_id, card_id, fr, en, due, stage)
     select u.id, md5(p.fr), p.fr, p.en, p.due, coalesce(p.stage, 0)
     from auth.users u, jsonb_to_recordset(:'phrases') as p (fr text, en text, due date, stage int) where u.email = :'email';`,
    { email, phrases: JSON.stringify(phrases) },
  );
}

/** When each phrase of this learner comes back, by its French. */
export function reviewOf(email: string): Record<string, string> {
  const query = `select coalesce(jsonb_object_agg(fr, due), '{}') from review_cards
    where user_id = (select id from auth.users where email = :'email');`;
  return JSON.parse(run(query, { email }));
}

export const hasAccount = (email: string): boolean => run("select count(*) from auth.users where email = :'email';", { email }) === "1";

/** What this learner wrote in their request for access. Null when they have sent none. */
export function requestOf(email: string): { note: string | null; waiting: boolean } | null {
  const query = `select coalesce((select jsonb_build_object('note', note, 'waiting', handled_at is null) from access_requests
    where user_id = (select id from auth.users where email = :'email')), 'null');`;
  return JSON.parse(run(query, { email }));
}

/** Answers this learner's request as staff would, `daysAgo` days ago: yes for a year, or no. */
export function answerRequestOf(email: string, yes: boolean, daysAgo = 0): void {
  run(
    `begin;
     insert into auth.users (id, email) values (gen_random_uuid(), 'staff-' || gen_random_uuid() || '@example.test') returning id as staff \\gset
     insert into staff (user_id) values (:'staff');
     update access_requests set created_at = now() - :'ago'::interval - interval '1 hour' where user_id = (select id from auth.users where email = :'email');
     select staff_answer_request(:'staff', (select id from auth.users where email = :'email'),
       :'yes'::boolean, case when :'yes'::boolean then now() + interval '1 year' end, '', gen_random_uuid(), now() - :'ago'::interval);
     delete from auth.users where id = :'staff';
     commit;`,
    { email, yes: String(yes), ago: `${daysAgo} days` },
  );
}

/** Makes this learner staff, or ends it. */
export function setStaff(email: string, staff = true): void {
  run("select set_staff_by_script(id, :'staff'::boolean) from auth.users where email = :'email';", { email, staff: String(staff) });
}

/** Moves this account to another address, as only somebody with the database can. */
export function moveAccount(email: string, to: string): void {
  run("update auth.users set email = :'to' where email = :'email';", { email, to });
}

/** Whether the server has marked this account as safe, for whatever address. */
export const markOfAccount = (email: string): string => run("select coalesce(raw_app_meta_data ->> 'secured_for', '') from auth.users where email = :'email';", { email });

/** This account's id. */
export const idOf = (email: string): string => run("select id from auth.users where email = :'email';", { email });

/** Whether this learner has the premium course now. */
export const hasPremium = (email: string): boolean =>
  run(
    `select count(*) from entitlements where revoked_at is null and starts_at <= now() and expires_at > now()
       and user_id = (select id from auth.users where email = :'email');`,
    { email },
  ) !== "0";

/** How many times this learner was given the course, ended or not. */
export const timesGiven = (email: string): number =>
  Number(run("select count(*) from entitlements where user_id = (select id from auth.users where email = :'email');", { email }));

/** Files a request for access that has waited longer than any other, those of earlier runs too, so that it is at the top of the staff's list. */
export function askLongAgo(email: string, note: string): void {
  run(
    `insert into access_requests (user_id, note, created_at)
     select id, :'note', timestamptz '2001-01-01' - (now() - timestamptz '2001-01-01') from auth.users where email = :'email';`,
    { email, note },
  );
}

/** Files a problem report about a step. */
export function reportStep(email: string, lesson: string, step: string, note: string): void {
  run(
    `insert into problem_reports (user_id, lesson_id, step_id, note)
     select id, :'lesson', :'step', :'note' from auth.users where email = :'email';`,
    { email, lesson, step, note },
  );
}

/** How many reports of this learner are open. */
export const openReportsBy = (email: string): number =>
  Number(run("select count(*) from problem_reports where resolved_at is null and user_id = (select id from auth.users where email = :'email');", { email }));

/** Puts a text into a writing step of this learner. */
export function writeText(email: string, lesson: string, step: string, body: string): void {
  run(
    `insert into lesson_work (user_id, lesson_id, step_id, body, rev, writer)
     select id, :'lesson', :'step', :'body', 1, gen_random_uuid() from auth.users where email = :'email';`,
    { email, lesson, step, body },
  );
}
