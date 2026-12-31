import "server-only";
import { call, databaseFault } from "@/lib/attempts/database";
import { answersTo } from "@/lib/course/requests";
import { itemIds } from "@/lib/exam/sets";
import { createAdminClient } from "@/lib/supabase/admin";

// What the staff pages show. The admin client reads everybody's rows, so every page calls requireStaff() before anything here.
// Nothing here reads what a learner wrote in a lesson, a test or a draft: staff see progress, not private work.

/** Rows on one page of a list. */
export const PER_PAGE = 25;
/** The latest few, on the page of one learner. */
export const LATEST = 20;
export type Page<Row> = { rows: Row[]; more: boolean };

const iso = (time: string) => new Date(time).toISOString();
const isoOrNull = (time: string | null) => time && iso(time);
const range = (page: number) => [(page - 1) * PER_PAGE, page * PER_PAGE] as const; // one too many, to know whether there are more
const pageOf = <Row>(rows: Row[]): Page<Row> => ({ rows: rows.slice(0, PER_PAGE), more: rows.length > PER_PAGE });

export type Overview = {
  learners: number;
  /** The rest is of the last 7 days, or of now where the name says "open" or "premium". */
  newLearners: number;
  active: number;
  premium: number;
  /** Initial tests, since the beginning. */
  testsFinished: number;
  lessonsFinished: number;
  openRequests: number;
  openReports: number;
};
export const getOverview = (now = new Date()): Promise<Overview> => call("admin_overview", { p_now: now.toISOString() });

export const ACCESS_FILTERS = ["all", "premium", "free"] as const;
export type AccessFilter = (typeof ACCESS_FILTERS)[number];
export type LearnerRow = { id: string; email: string; joined: string; premiumUntil: string | null; lessonsDone: number; lastActive: string | null };

/** Newest first. `search` is how the email begins, '' for everyone. `total`: how many match on all pages; 0 past the last one. */
export async function listLearners(
  { search, access, page }: { search: string; access: AccessFilter; page: number },
  now = new Date(),
): Promise<{ rows: LearnerRow[]; total: number }> {
  type Row = { id: string; email: string; joined: string; premium_until: string | null; lessons_done: number; last_active: string | null; total: number };
  const rows: Row[] = await call("admin_learners", {
    p_search: search,
    p_access: access,
    p_limit: PER_PAGE,
    p_offset: (page - 1) * PER_PAGE,
    p_now: now.toISOString(),
  });
  return {
    rows: rows.map(({ id, email, joined, premium_until, lessons_done, last_active }) => ({
      id,
      email,
      joined: iso(joined),
      premiumUntil: isoOrNull(premium_until),
      lessonsDone: lessons_done,
      lastActive: isoOrNull(last_active),
    })),
    total: rows[0]?.total ?? 0,
  };
}

type Person = { email: string; premiumUntil: string | null };
/** By id. Deleted accounts are missing. */
async function peopleOf(ids: (string | null)[], now = new Date()): Promise<Map<string, Person>> {
  const wanted = [...new Set(ids.filter((id) => id !== null))];
  if (!wanted.length) return new Map();
  const rows: { id: string; email: string; premium_until: string | null }[] = await call("admin_people", {
    p_ids: wanted,
    p_now: now.toISOString(),
  });
  return new Map(rows.map(({ id, email, premium_until }) => [id, { email, premiumUntil: isoOrNull(premium_until) }]));
}

type AuditRow = {
  id: number;
  staff_id: string | null;
  action: string;
  target_user: string | null;
  detail: { until?: string; note?: string; report?: number; lesson?: string; step?: string | null };
  at: string;
};
const AUDIT_COLUMNS = "id, staff_id, action, target_user, detail, at";
export type AuditEntry = {
  id: number;
  /** Null when a script did it, which `action` names, or when that account was deleted. */
  staff: string | null;
  action: string;
  /** `email` is null when the account was deleted. */
  learner: { id: string; email: string | null } | null;
  until: string | null;
  note: string | null;
  /** The step that a resolved report was about. */
  place: { lessonId: string; stepId: string | null } | null;
  at: string;
};

async function entriesOf(rows: AuditRow[]): Promise<AuditEntry[]> {
  const people = await peopleOf(rows.flatMap(({ staff_id, target_user }) => [staff_id, target_user]));
  const emailOf = (id: string) => people.get(id)?.email ?? null;
  return rows.map(({ id, staff_id, action, target_user, detail, at }) => ({
    id,
    staff: staff_id && emailOf(staff_id),
    action,
    learner: target_user ? { id: target_user, email: emailOf(target_user) } : null,
    until: detail.until ? iso(detail.until) : null,
    note: detail.note ?? null,
    place: detail.lesson ? { lessonId: detail.lesson, stepId: detail.step ?? null } : null,
    at: iso(at),
  }));
}

/** What staff did, newest first. */
export async function listAudit(page: number): Promise<Page<AuditEntry>> {
  const { data, error } = await createAdminClient()
    .from("admin_audit")
    .select(AUDIT_COLUMNS)
    .order("id", { ascending: false })
    .range(...range(page))
    .overrideTypes<AuditRow[], { merge: false }>();
  if (error) throw databaseFault(error);
  const { rows, more } = pageOf(data);
  return { rows: await entriesOf(rows), more };
}

async function auditOf(userId: string): Promise<AuditEntry[]> {
  const { data, error } = await createAdminClient()
    .from("admin_audit")
    .select(AUDIT_COLUMNS)
    .eq("target_user", userId)
    .order("id", { ascending: false })
    .limit(LATEST)
    .overrideTypes<AuditRow[], { merge: false }>();
  if (error) throw databaseFault(error);
  return entriesOf(data);
}

/**
 * Changes when staff did something about this learner, and when a form of theirs was used up without changing anything. Not when
 * a note was removed. For the name of a form (form-key.ts): what comes next needs a new one.
 */
async function formStateOf(userId: string): Promise<string> {
  const db = createAdminClient();
  const lastId = (table: "admin_audit" | "staff_used_forms", learner: string) => db.from(table).select("id").eq(learner, userId).order("id", { ascending: false }).limit(1);
  const [action, used] = await Promise.all([lastId("admin_audit", "target_user").neq("action", "note.remove"), lastId("staff_used_forms", "user_id")]);
  if (action.error) throw databaseFault(action.error);
  if (used.error) throw databaseFault(used.error);
  return `${action.data[0]?.id ?? 0}/${used.data[0]?.id ?? 0}`;
}

/** Who did something. `email`: null when that account was deleted. */
export type By = { email: string | null };
/** How something was answered. Without a record of it, `granted` or `by` is null. The note is for staff only. */
export type Answer = { granted: boolean | null; at: string; by: By | null; note: string | null };
export type RequestRow = {
  userId: string;
  email: string;
  premiumUntil: string | null;
  note: string | null;
  createdAt: string;
  answer: Answer | null;
};

/** Requests for access: those that wait first, the longest waiting at the top, then the answered ones, newest first. */
export async function listRequests(page: number, now = new Date()): Promise<Page<RequestRow>> {
  const db = createAdminClient();
  const { data, error } = await db
    .from("access_requests")
    .select("user_id, note, created_at, handled_at, handled_by")
    .order("handled_at", { ascending: false, nullsFirst: true })
    .order("created_at")
    .order("user_id")
    .range(...range(page))
    .overrideTypes<
      { user_id: string; note: string | null; created_at: string; handled_at: string | null; handled_by: string | null }[],
      { merge: false }
    >();
  if (error) throw databaseFault(error);
  const { rows, more } = pageOf(data);
  const answered = rows.filter(({ handled_at }) => handled_at).map(({ user_id }) => user_id);
  const [people, records] = await Promise.all([
    peopleOf(rows.flatMap(({ user_id, handled_by }) => [user_id, handled_by]), now),
    answersTo(answered),
  ]);
  return {
    rows: rows.map((row) => ({
      userId: row.user_id,
      email: people.get(row.user_id)?.email ?? "",
      premiumUntil: people.get(row.user_id)?.premiumUntil ?? null,
      note: row.note,
      createdAt: iso(row.created_at),
      answer: row.handled_at
        ? {
            granted: records.get(row.user_id)?.granted ?? null,
            at: iso(row.handled_at),
            by: row.handled_by ? { email: people.get(row.handled_by)?.email ?? null } : null,
            note: records.get(row.user_id)?.note ?? null,
          }
        : null,
    })),
    more,
  };
}

type ReportFields = { id: number; user_id: string; lesson_id: string; step_id: string | null; note: string | null; created_at: string; resolved_at: string | null };
const REPORT_COLUMNS = "id, user_id, lesson_id, step_id, note, created_at, resolved_at";
export type ReportRow = {
  id: number;
  userId: string;
  email: string;
  lessonId: string;
  stepId: string | null;
  note: string | null;
  createdAt: string;
  resolved: Omit<Answer, "granted"> | null;
};

async function reportsOf(rows: ReportFields[]): Promise<ReportRow[]> {
  const resolved = rows.filter(({ resolved_at }) => resolved_at);
  const records = new Map<number, AuditRow>();
  if (resolved.length) {
    const { data, error } = await createAdminClient()
      .from("admin_audit")
      .select(AUDIT_COLUMNS)
      .in("target_user", [...new Set(resolved.map(({ user_id }) => user_id))])
      .eq("action", "report.resolve")
      .in("detail->report", resolved.map(({ id }) => id))
      .overrideTypes<AuditRow[], { merge: false }>();
    if (error) throw databaseFault(error);
    for (const row of data) records.set(row.detail.report!, row);
  }
  const people = await peopleOf([...rows.map(({ user_id }) => user_id), ...[...records.values()].map(({ staff_id }) => staff_id)]);
  return rows.map((row) => {
    const record = records.get(row.id);
    return {
      id: row.id,
      userId: row.user_id,
      email: people.get(row.user_id)?.email ?? "",
      lessonId: row.lesson_id,
      stepId: row.step_id,
      note: row.note,
      createdAt: iso(row.created_at),
      resolved: row.resolved_at
        ? { at: iso(row.resolved_at), by: record?.staff_id ? { email: people.get(record.staff_id)?.email ?? null } : null, note: record?.detail.note ?? null }
        : null,
    };
  });
}

/** Problem reports: the open ones first, those about one step together, then the resolved ones, newest first. */
export async function listReports(page: number): Promise<Page<ReportRow>> {
  const { data, error } = await createAdminClient()
    .from("problem_reports")
    .select(REPORT_COLUMNS)
    .order("resolved_at", { ascending: false, nullsFirst: true })
    .order("lesson_id")
    .order("step_id")
    .order("id")
    .range(...range(page))
    .overrideTypes<ReportFields[], { merge: false }>();
  if (error) throw databaseFault(error);
  const { rows, more } = pageOf(data);
  return { rows: await reportsOf(rows), more };
}

/** How many reports are open about each step of a lesson, by step id. */
export async function openReportsOf(lessonId: string): Promise<Map<string, number>> {
  const rows: { step_id: string; open: number }[] = await call("admin_open_reports", { p_lesson: lessonId });
  return new Map(rows.map(({ step_id, open }) => [step_id, open]));
}

export type LearnerDetail = {
  id: string;
  email: string;
  joined: string;
  /** YYYY-MM-DD. */
  testDate: string | null;
  lastActive: string | null;
  /** Until when they have the course now. Null without access. */
  premiumUntil: string | null;
  /** Every time the course was given, newest first. */
  access: { id: string; startsAt: string; expiresAt: string; revokedAt: string | null }[];
  /** The last initial test that was finished: right answers of `outOf`. */
  initialTest: { finishedAt: string; listening: number; reading: number; outOf: number } | null;
  request: { note: string | null; createdAt: string; handledAt: string | null } | null;
  reports: ReportRow[];
  audit: AuditEntry[];
  /** For the names of the forms about this learner. */
  formState: string;
};

/** Null when there is no such account. */
export async function getLearner(id: string, now = new Date()): Promise<LearnerDetail | null> {
  type Account = { email: string; joined: string; test_date: string | null; last_active: string | null };
  const [account]: Account[] = await call("admin_learner", { p_user: id });
  if (!account) return null;
  const db = createAdminClient();
  const [people, access, initialTest, request, reports, audit, formState] = await Promise.all([
    peopleOf([id], now),
    db
      .from("entitlements")
      .select("id, startsAt:starts_at, expiresAt:expires_at, revokedAt:revoked_at")
      .eq("user_id", id)
      .eq("product", "course")
      .order("starts_at", { ascending: false })
      .order("id")
      .limit(LATEST)
      .overrideTypes<LearnerDetail["access"], { merge: false }>(),
    initialTestOf(id),
    db
      .from("access_requests")
      .select("note, createdAt:created_at, handledAt:handled_at")
      .eq("user_id", id)
      .maybeSingle<NonNullable<LearnerDetail["request"]>>(),
    db
      .from("problem_reports")
      .select(REPORT_COLUMNS)
      .eq("user_id", id)
      .order("id", { ascending: false })
      .limit(LATEST)
      .overrideTypes<ReportFields[], { merge: false }>(),
    auditOf(id),
    formStateOf(id),
  ]);
  if (access.error) throw databaseFault(access.error);
  if (request.error) throw databaseFault(request.error);
  if (reports.error) throw databaseFault(reports.error);
  return {
    id,
    email: account.email,
    joined: iso(account.joined),
    testDate: account.test_date,
    lastActive: isoOrNull(account.last_active),
    premiumUntil: people.get(id)?.premiumUntil ?? null,
    access: access.data.map((row) => ({
      id: row.id,
      startsAt: iso(row.startsAt),
      expiresAt: iso(row.expiresAt),
      revokedAt: isoOrNull(row.revokedAt),
    })),
    initialTest,
    request: request.data && {
      note: request.data.note,
      createdAt: iso(request.data.createdAt),
      handledAt: isoOrNull(request.data.handledAt),
    },
    reports: await reportsOf(reports.data),
    audit,
    formState,
  };
}

async function initialTestOf(userId: string): Promise<LearnerDetail["initialTest"]> {
  const db = createAdminClient();
  const { data: check, error } = await db
    .from("checks")
    .select("listening_id, reading_id, finished_at")
    .eq("user_id", userId)
    .not("finished_at", "is", null)
    .order("finished_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ listening_id: string; reading_id: string; finished_at: string }>();
  if (error) throw databaseFault(error);
  if (!check) return null;
  const { data: right, error: rightError } = await db
    .from("responses")
    .select("attempt_id")
    .in("attempt_id", [check.listening_id, check.reading_id])
    .eq("correct", true)
    .overrideTypes<{ attempt_id: string }[], { merge: false }>();
  if (rightError) throw databaseFault(rightError);
  const rightIn = (id: string) => right.filter(({ attempt_id }) => attempt_id === id).length;
  return {
    finishedAt: iso(check.finished_at),
    listening: rightIn(check.listening_id),
    reading: rightIn(check.reading_id),
    outOf: itemIds("L", "level").length,
  };
}

/** `firstRight` of `marked`: over the best runs of all who finished the lesson. */
export type LessonResult = { started: number; finished: number; firstRight: number; marked: number };

/** Of these lessons, by id. One that nobody has begun is missing. */
export async function lessonResults(lessonIds: string[]): Promise<Map<string, LessonResult>> {
  type Row = { lesson_id: string; started: number; finished: number; first_right: number; marked: number };
  const rows: Row[] = await call("admin_lesson_results", { p_lessons: lessonIds });
  return new Map(
    rows.map(({ lesson_id, started, finished, first_right, marked }) => [lesson_id, { started, finished, firstRight: first_right, marked }]),
  );
}

/** How many learners answered a step in their latest run, and how many of them were right first time. */
export type StepResult = { answered: number; firstRight: number };

/** By step id. A step that nobody has answered is missing. */
export async function stepResults(lessonId: string): Promise<Map<string, StepResult>> {
  const rows: { step_id: string; answered: number; first_right: number }[] = await call("admin_step_results", { p_lesson: lessonId });
  return new Map(rows.map(({ step_id, answered, first_right }) => [step_id, { answered, firstRight: first_right }]));
}
