"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { MONTHS_WITHOUT_DATE, SEARCH_COOKIE, SEARCH_PATH, YEARS_AHEAD } from "@/lib/admin/settings";
import { answerRequest, endAccess, giveAccess, requireStaff, resolveReport } from "@/lib/admin/staff";
import { AttemptError } from "@/lib/attempts/errors";
import { NOTE_MAX_LENGTH } from "@/lib/course/limits";
import { logFault } from "@/lib/log";
import { cookieOptions } from "@/lib/supabase/cookie-options";

// Anyone can call these directly, so each one asks first whether it is staff who calls. Anyone else gets "not found".

/** What came of an action. With `done` the page is shown anew, as it is after it. */
export type ActionState = { done?: string; dateError?: string; error?: string };

const textOf = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
};
const OUT_OF_DATE = { error: "This page is out of date. Load it again, then try once more." };
const NOTE_TOO_LONG = { error: `Keep the note under ${NOTE_MAX_LENGTH} characters.` };

const after = (date: Date, months: number) => {
  const later = new Date(date);
  later.setUTCMonth(later.getUTCMonth() + months);
  return later;
};

/** The moment premium ends. The browser sends it, as it knows when the chosen day ends for the staff member. */
function endOf(form: FormData, now: Date): Date | { dateError: string } {
  const value = textOf(form, "until");
  if (!value) return after(now, MONTHS_WITHOUT_DATE);
  if (!z.iso.datetime().safeParse(value).success) return { dateError: "This isn’t a date. Check the day, the month and the year." };
  const until = new Date(value);
  if (until <= now) return { dateError: "This day has already passed. Choose a later one." };
  if (until > after(now, YEARS_AHEAD * 12)) return { dateError: `Choose a day in the next ${YEARS_AHEAD} years.` };
  return until;
}

/** Runs a staff action and says what came of it. `unchanged`: what to say when it had been done already, as on a second press. */
async function outcome(run: () => Promise<void>, done: string, unchanged: string): Promise<ActionState> {
  try {
    await run();
  } catch (error) {
    if (!(error instanceof AttemptError)) {
      logFault("Staff action failed:", error);
      return { error: "Something went wrong on our side. Load the page again to see whether it was done." };
    }
    if (error.code !== "ALREADY_FINISHED") return OUT_OF_DATE;
    done = unchanged;
  }
  refresh();
  return { done };
}

export async function givePremium(_previous: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const now = new Date();
  const learner = z.uuid().safeParse(form.get("learner"));
  if (!learner.success) return OUT_OF_DATE;
  const note = textOf(form, "note");
  if (note.length > NOTE_MAX_LENGTH) return NOTE_TOO_LONG;
  const until = endOf(form, now);
  if ("dateError" in until) return until;
  return outcome(
    () => giveAccess(staff.id, learner.data, until, now, note),
    "Premium given. The whole course is open to this learner now.",
    "Nothing changed: this learner already has premium at least that long.",
  );
}

export async function endPremium(_previous: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const learner = z.uuid().safeParse(form.get("learner"));
  if (!learner.success) return OUT_OF_DATE;
  const note = textOf(form, "note");
  if (note.length > NOTE_MAX_LENGTH) return NOTE_TOO_LONG;
  return outcome(
    () => endAccess(staff.id, learner.data, new Date(), note),
    "Premium ended. The premium lessons are locked for this learner again.",
    "Nothing changed: this learner had no premium.",
  );
}

export async function answerAccessRequest(_previous: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const now = new Date();
  const learner = z.uuid().safeParse(form.get("learner"));
  const answer = form.get("answer");
  if (!learner.success || (answer !== "accept" && answer !== "decline")) return OUT_OF_DATE;
  const note = textOf(form, "note");
  if (note.length > NOTE_MAX_LENGTH) return NOTE_TOO_LONG;
  const until = answer === "accept" ? endOf(form, now) : null;
  if (until && "dateError" in until) return until;
  return outcome(
    () => answerRequest(staff.id, learner.data, until, now, note),
    until ? "Request accepted. The whole course is open to this learner now." : "Request declined.",
    "Nothing changed: this request had been answered already.",
  );
}

export async function resolveProblemReport(_previous: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const report = z.string().regex(/^[1-9]\d{0,14}$/).safeParse(form.get("report"));
  if (!report.success) return OUT_OF_DATE;
  const note = textOf(form, "note");
  if (note.length > NOTE_MAX_LENGTH) return NOTE_TOO_LONG;
  return outcome(
    () => resolveReport(staff.id, Number(report.data), new Date(), note),
    "Report resolved.",
    "Nothing changed: this report had been resolved already.",
  );
}

/** Keeps the search in a cookie: in the address, an email would end up in the browser's history and in server logs. */
export async function searchLearners(form: FormData): Promise<void> {
  await requireStaff();
  const search = textOf(form, "search").slice(0, 254);
  const jar = await cookies();
  if (search) jar.set(SEARCH_COOKIE, search, { path: SEARCH_PATH, httpOnly: true, sameSite: "strict", ...cookieOptions });
  else jar.delete({ name: SEARCH_COOKIE, path: SEARCH_PATH });
  const access = form.get("access");
  redirect(access === "premium" || access === "free" ? `${SEARCH_PATH}?access=${access}` : SEARCH_PATH);
}
