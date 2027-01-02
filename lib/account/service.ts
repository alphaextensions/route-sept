import "server-only";
import { databaseFault } from "@/lib/attempts/database";
import { noLevel, scoreOf } from "@/lib/exam/evidence";
import type { ExtraTime } from "@/lib/exam/extra-time";
import { ServerFault } from "@/lib/attempts/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { everyRow } from "@/lib/supabase/every-row";

// The admin client skips row level security, so every query names the user.

/** `testDate` as YYYY-MM-DD. */
export type Settings = { testDate: string | null; dailyMinutes: number | null; extraTime: ExtraTime };

export async function getSettings(userId: string): Promise<Settings> {
  const { data, error } = await createAdminClient()
    .from("profiles")
    .select("testDate:test_date, dailyMinutes:daily_minutes, extraTime:extra_time")
    .eq("id", userId)
    .single<Settings>();
  if (error) throw databaseFault(error);
  return data;
}

/** The modules that the learner has put at the end of their plan, by id. */
export async function getLeftOut(userId: string): Promise<string[]> {
  const { data, error } = await createAdminClient().from("profiles").select("left_out").eq("id", userId).single<{ left_out: string[] }>();
  if (error) throw databaseFault(error);
  return data.left_out;
}
export async function saveLeftOut(userId: string, modules: string[]): Promise<void> {
  const { error } = await createAdminClient().from("profiles").update({ left_out: modules }).eq("id", userId);
  if (error) throw databaseFault(error);
}

/** What the learner has on top of the exam's time, in every timed part. */
export async function getExtraTime(userId: string): Promise<ExtraTime> {
  return (await getSettings(userId)).extraTime;
}

export async function saveSettings(userId: string, { testDate, dailyMinutes, extraTime }: Settings): Promise<void> {
  const { error } = await createAdminClient()
    .from("profiles")
    .update({ test_date: testDate, daily_minutes: dailyMinutes, extra_time: extraTime })
    .eq("id", userId);
  if (error) throw databaseFault(error);
}

/**
 * What the download holds: for each table, the column that says whose a row is, what is given, and an order that never
 * changes. Left out are ids of staff, and the order of a test's options, which would give away one that is still running.
 */
const tables = {
  profiles: { owner: "id", columns: "display_name, ui_lang, exam, test_date, target_nclc, daily_minutes, extra_time, left_out, created_at", order: ["id"] },
  lesson_progress: {
    owner: "user_id",
    columns: "lesson_id, run, step, answers, run_first_right, run_marked, first_right, marked, done_at, started_at, updated_at",
    order: ["lesson_id"],
  },
  lesson_work: { owner: "user_id", columns: "lesson_id, step_id, body, updated_at", order: ["lesson_id", "step_id"] },
  review_cards: { owner: "user_id", columns: "card_id, fr, en, due, stage, answered_at, updated_at", order: ["card_id"] },
  attempts: {
    owner: "user_id",
    columns: "id, exam, paper, set_kind, mode, item_ids, read_as_text, started_at, deadline_at, finished_at, points, nclc, responses(item_id, choice, correct, answered_at)",
    order: ["id"],
  },
  checks: { owner: "user_id", columns: "id, listening_id, reading_id, submission_id, speaking_skipped, speaking, started_at, finished_at", order: ["id"] },
  submissions: {
    owner: "user_id",
    columns: "id, paper, task_id, body, word_count, created_at, feedback(status, score, nclc, result, created_at)",
    order: ["id"],
  },
  drafts: { owner: "user_id", columns: "task_id, body, updated_at", order: ["task_id"] },
  official_results: { owner: "user_id", columns: "exam, taken_on, listening, reading, writing, speaking, consent_at", order: ["id"] },
  entitlements: { owner: "user_id", columns: "product, starts_at, expires_at, revoked_at", order: ["id"] },
  access_requests: { owner: "user_id", columns: "note, created_at, handled_at", order: ["user_id"] },
  problem_reports: { owner: "user_id", columns: "lesson_id, step_id, note, created_at, resolved_at", order: ["id"] },
  usage_daily: { owner: "user_id", columns: "day, kind, used", order: ["day", "kind"] },
};
type Table = keyof typeof tables;
export const exportedTables = Object.keys(tables) as Table[];

function rowsOf(userId: string, table: Table): Promise<Record<string, unknown>[]> {
  const { owner, columns, order } = tables[table];
  return everyRow((from, to) => {
    let query = createAdminClient().from(table).select(columns).eq(owner, userId);
    for (const column of order) query = query.order(column);
    return query.range(from, to).overrideTypes<Record<string, unknown>[], { merge: false }>();
  });
}

/** The learner's own rows, and nothing about anyone else. What is left out is said on the account page. */
export async function exportData(userId: string, email: string, now = new Date()) {
  const all = await Promise.all(exportedTables.map(async (table) => [table, await rowsOf(userId, table)] as const));
  const data = Object.fromEntries(all) as Record<Table, Record<string, unknown>[]>;
  // Until a test is finished nobody is told which answers are right, its own learner included.
  // A level that the site doesn't show isn't here either.
  data.attempts = data.attempts.map((attempt) => {
    if (!attempt.finished_at) return { ...attempt, responses: null };
    return noLevel(scoreOf(attempt as Parameters<typeof scoreOf>[0])) ? { ...attempt, nclc: null } : attempt;
  });
  return { exportedAt: now.toISOString(), account: { id: userId, email }, data };
}

/**
 * Deletes the learner for good. Every table of ours refers to the user and is emptied of their rows by the database,
 * in the same step. The record of what staff did keeps the bare id.
 */
export async function deleteAccount(userId: string): Promise<void> {
  const { error } = await createAdminClient().auth.admin.deleteUser(userId);
  // Gone already: the button was pressed twice.
  if (error && error.code !== "user_not_found") throw new ServerFault(error.code ?? String(error.status ?? error.name));
}
