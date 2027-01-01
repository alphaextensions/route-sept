import "server-only";
import { call, databaseFault } from "@/lib/attempts/database";
import { AttemptError } from "@/lib/attempts/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { premiumUntil } from "./access";
import { REQUEST_WAIT_DAYS } from "./limits";

/** What staff answered to a request. `staffId`: null when a script did. `note` is for staff only: never show it to the learner. */
export type RequestAnswer = { granted: boolean; staffId: string | null; note: string | null };

/**
 * The latest answer that each of these learners got to a request, by learner, as staff's own record has it: nothing else says
 * whether it was a yes. A learner has one row for all their requests, so it is that row's answer once `handled_at` is set, and
 * an earlier request's while a new one waits. Learners without an answer on record are missing.
 */
export async function answersTo(userIds: string[]): Promise<Map<string, RequestAnswer>> {
  if (!userIds.length) return new Map();
  const { data, error } = await createAdminClient()
    .from("admin_audit")
    .select("target_user, action, staff_id, detail")
    .in("target_user", userIds)
    .in("action", ["request.grant", "request.decline"])
    .order("id", { ascending: false })
    .overrideTypes<{ target_user: string; action: string; staff_id: string | null; detail: { note?: string } }[], { merge: false }>();
  if (error) throw databaseFault(error);
  const answers = new Map<string, RequestAnswer>();
  for (const { target_user, action, staff_id, detail } of data) {
    if (!answers.has(target_user)) answers.set(target_user, { granted: action === "request.grant", staffId: staff_id, note: detail.note ?? null });
  }
  return answers;
}

/**
 * A learner's premium access, or how far they are in asking for it. `asked`: they got it by asking. `ended`: they had access,
 * asked for or not, until `on`. `declined`: their last request got a no, and they have had no access since. `none`: neither; they
 * may have asked, if the request was closed without an answer on record. `askFrom`: when a new request can be sent; null when it can be now.
 */
export type Access =
  | { state: "premium"; until: string; asked: boolean }
  | { state: "waiting"; since: string }
  | { state: "ended"; on: string; askFrom: string | null }
  | { state: "declined"; askFrom: string | null }
  | { state: "none"; askFrom: string | null };

const WAIT_MS = REQUEST_WAIT_DAYS * 24 * 60 * 60 * 1000;
const iso = (time: string | number) => new Date(time).toISOString();

export async function getAccess(userId: string, now = new Date()): Promise<Access> {
  const [until, request, lastEnd] = await Promise.all([
    premiumUntil(userId, now),
    createAdminClient()
      .from("access_requests")
      .select("created_at, handled_at")
      .eq("user_id", userId)
      .maybeSingle<{ created_at: string; handled_at: string | null }>(),
    lastEndOf(userId, now),
  ]);
  if (request.error) throw databaseFault(request.error);
  const { created_at: since, handled_at } = request.data ?? {};
  const answer = handled_at ? (await answersTo([userId])).get(userId) : undefined;
  if (until) return { state: "premium", until: until.toISOString(), asked: !!answer?.granted };
  if (since && !handled_at) return { state: "waiting", since: iso(since) };

  const answeredAt = handled_at ? Date.parse(handled_at) : null;
  const askFrom = answeredAt !== null && answeredAt + WAIT_MS > now.getTime() ? iso(answeredAt + WAIT_MS) : null;
  // Access that was over before a no is not what the learner last heard from us.
  if (lastEnd !== null && (answer?.granted !== false || lastEnd > answeredAt!)) return { state: "ended", on: iso(lastEnd), askFrom };
  return { state: answer?.granted === false ? "declined" : "none", askFrom };
}

/** When the learner's latest access ended, for someone who has none now. Null when they never had any. */
async function lastEndOf(userId: string, now: Date): Promise<number | null> {
  const { data, error } = await createAdminClient()
    .from("entitlements")
    .select("starts_at, expires_at, revoked_at")
    .eq("user_id", userId)
    .eq("product", "course")
    .lte("starts_at", now.toISOString())
    .overrideTypes<{ starts_at: string; expires_at: string; revoked_at: string | null }[], { merge: false }>();
  if (error) throw databaseFault(error);
  const ends = data.flatMap(({ starts_at, expires_at, revoked_at }) => {
    const end = Math.min(Date.parse(expires_at), revoked_at ? Date.parse(revoked_at) : Infinity);
    return end > Date.parse(starts_at) ? [end] : []; // else it was taken back before it began
  });
  return ends.length ? Math.max(...ends) : null;
}

/**
 * Keeps a request for staff to answer. The note may be empty. `testDate`, as YYYY-MM-DD, becomes the account's exam date.
 * Anything but "ok" says why nothing was kept: see the database function.
 */
export async function askForAccess(
  userId: string,
  { note, testDate }: { note: string; testDate: string | null },
  now = new Date(),
): Promise<"ok" | "open" | "premium" | "too soon"> {
  const outcome: "ok" | "open" | "premium" | "too soon" | "missing" = await call("request_access", {
    p_user: userId, p_note: note || null, p_test_date: testDate, p_now: now.toISOString(), p_wait_days: REQUEST_WAIT_DAYS,
  });
  if (outcome === "missing") throw new AttemptError("NOT_FOUND");
  return outcome;
}
