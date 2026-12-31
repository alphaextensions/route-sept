import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { call, databaseFault, refuseUnlessOk } from "@/lib/attempts/database";
import { AttemptError } from "@/lib/attempts/errors";
import { verifiedUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

/** Asked once for each page view. */
export const isStaff = cache(async (userId: string): Promise<boolean> => {
  const { data, error } = await createAdminClient().from("staff").select("user_id").eq("user_id", userId).maybeSingle();
  if (error) throw databaseFault(error);
  return data !== null;
});

/** For every staff page and every staff action. Anyone else, signed in or not, is told that there is no such page. */
export async function requireStaff(): Promise<{ id: string; email: string }> {
  const user = await verifiedUser();
  if (!user?.email || !(await isStaff(user.id))) notFound();
  return { id: user.id, email: user.email };
}

// What staff do. Each is one database function, which refuses anyone who isn't staff (NOT_FOUND, as for a learner or report
// that doesn't exist) and records the action in admin_audit together with the change. ALREADY_FINISHED: nothing was left to change.
// `note` is for that record only: why, in a few words. The learner doesn't see it. Empty for none, at most NOTE_MAX_LENGTH.
// `form` names the form that was sent (lib/admin/form-key.ts). They return false when that form was sent before, whatever came of it.

type Outcome = Parameters<typeof refuseUnlessOk>[0] | "repeated";
function wasDone(outcome: Outcome): boolean {
  if (outcome === "repeated") return false;
  refuseUnlessOk(outcome);
  return true;
}

function refuseUnlessLater(until: Date, now: Date) {
  if (!(until > now)) throw new AttemptError("INVALID");
}

/** Gives the course from now until `until`. Longer access that the learner has stays; then it is ALREADY_FINISHED. */
export async function giveAccess(staffId: string, form: string, userId: string, until: Date, now = new Date(), note = ""): Promise<boolean> {
  refuseUnlessLater(until, now);
  return wasDone(
    await call("staff_give_premium", {
      p_staff: staffId,
      p_user: userId,
      p_until: until.toISOString(),
      p_note: note,
      p_request: form,
      p_now: now.toISOString(),
    }),
  );
}

/** Ends the course now, along with any access that would start later. */
export async function endAccess(staffId: string, form: string, userId: string, now = new Date(), note = ""): Promise<boolean> {
  return wasDone(await call("staff_end_premium", { p_staff: staffId, p_user: userId, p_note: note, p_request: form, p_now: now.toISOString() }));
}

/** Grants the learner's request until `until`, or declines it when that is null. */
export async function answerRequest(staffId: string, form: string, userId: string, until: Date | null, now = new Date(), note = ""): Promise<boolean> {
  if (until) refuseUnlessLater(until, now);
  return wasDone(
    await call("staff_answer_request", {
      p_staff: staffId,
      p_user: userId,
      p_grant: until !== null,
      p_until: until && until.toISOString(),
      p_note: note,
      p_request: form,
      p_now: now.toISOString(),
    }),
  );
}

/** Closes a problem report. */
export async function resolveReport(staffId: string, form: string, reportId: number, now = new Date(), note = ""): Promise<boolean> {
  return wasDone(
    await call("staff_resolve_report", { p_staff: staffId, p_report: reportId, p_note: note, p_request: form, p_now: now.toISOString() }),
  );
}

/** Takes the note out of an entry of the record, for good. Who did it is recorded too. */
export async function removeNote(staffId: string, entryId: number, now = new Date()): Promise<void> {
  refuseUnlessOk(await call("staff_remove_note", { p_staff: staffId, p_entry: entryId, p_now: now.toISOString() }));
}
