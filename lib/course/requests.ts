import "server-only";
import { call, databaseFault } from "@/lib/attempts/database";
import { AttemptError } from "@/lib/attempts/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { premiumUntil } from "./access";
import { REQUEST_WAIT_DAYS } from "./limits";

/**
 * A learner's premium access, or how far they are in asking for it. `declined`: the last request got a no. `ended`: it got a
 * yes, and that access is over. `askFrom`: when a new request can be sent; null when it can be now.
 */
export type Access =
  | { state: "premium"; until: string; asked: boolean }
  | { state: "waiting"; since: string }
  | { state: "none" | "declined" | "ended"; askFrom: string | null };

const WAIT_MS = REQUEST_WAIT_DAYS * 24 * 60 * 60 * 1000;
const iso = (date: string) => new Date(date).toISOString();

export async function getAccess(userId: string, now = new Date()): Promise<Access> {
  const db = createAdminClient();
  const [until, request] = await Promise.all([
    premiumUntil(userId, now),
    db.from("access_requests").select("created_at, handled_at").eq("user_id", userId).maybeSingle<{ created_at: string; handled_at: string | null }>(),
  ]);
  if (request.error) throw databaseFault(request.error);
  const { created_at: since, handled_at: answered } = request.data ?? {};
  if (!answered) {
    if (until) return { state: "premium", until: until.toISOString(), asked: false };
    return since ? { state: "waiting", since: iso(since) } : { state: "none", askFrom: null };
  }
  // The answer itself isn't stored. A yes gave access from that very moment.
  const given = await db
    .from("entitlements")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("product", "course")
    .eq("starts_at", answered);
  if (given.error) throw databaseFault(given.error);
  const granted = !!given.count;
  if (until) return { state: "premium", until: until.toISOString(), asked: granted };
  const from = Date.parse(answered) + WAIT_MS;
  return { state: granted ? "ended" : "declined", askFrom: from > now.getTime() ? new Date(from).toISOString() : null };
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
