"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { forgetSearch, keepSearch } from "@/lib/admin/search";
import { MONTHS_WITHOUT_DATE, SEARCH_PATH, YEARS_AHEAD } from "@/lib/admin/settings";
import { answerRequest, endAccess, giveAccess, removeNote, requireStaff, resolveReport } from "@/lib/admin/staff";
import { AttemptError } from "@/lib/attempts/errors";
import { NOTE_MAX_LENGTH } from "@/lib/course/limits";
import { logFault } from "@/lib/log";
import { storable } from "@/lib/storable";
import { endOfSiteDay, monthsAfter, siteDay } from "@/lib/site-time";

// Anyone can call these directly, so each one asks first whether it is staff who calls. Anyone else gets "not found".

/** What came of an action. With `done` the page is shown anew, as it is after it. */
export type ActionState = { done?: string; dateError?: string; error?: string };

const textOf = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? storable(value).trim() : "";
};
const ROW_ID = z.string().regex(/^[1-9]\d{0,14}$/);
const OUT_OF_DATE = { error: "This page is out of date. Load it again, then try once more." };
const NOTE_TOO_LONG = { error: `Keep the note under ${NOTE_MAX_LENGTH} characters.` };

/** Premium lasts to the end of the chosen day, on the site's clock. */
function endOf(form: FormData, now: Date): Date | { dateError: string } {
  const today = siteDay(now);
  const day = textOf(form, "day");
  if (!day) return endOfSiteDay(monthsAfter(today, MONTHS_WITHOUT_DATE));
  if (!z.iso.date().safeParse(day).success) return { dateError: "This isn’t a date. Check the day, the month and the year." };
  if (day < today) return { dateError: "This day has already passed. Choose a later one." };
  if (day > monthsAfter(today, YEARS_AHEAD * 12)) return { dateError: `Choose a day in the next ${YEARS_AHEAD} years.` };
  return endOfSiteDay(day);
}

/** Runs a staff action and says what came of it. `unchanged`: what to say when nothing was left to change. */
async function outcome(run: () => Promise<boolean | void>, done: string, unchanged: string): Promise<ActionState> {
  try {
    if ((await run()) === false) done = "This form was sent before. Check what the page shows now, then try again.";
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
  const key = z.uuid().safeParse(form.get("form"));
  if (!learner.success || !key.success) return OUT_OF_DATE;
  const note = textOf(form, "note");
  if (note.length > NOTE_MAX_LENGTH) return NOTE_TOO_LONG;
  const until = endOf(form, now);
  if ("dateError" in until) return until;
  return outcome(
    () => giveAccess(staff.id, key.data, learner.data, until, now, note),
    "Premium given. The whole course is open to this learner now.",
    "Nothing changed: this learner already has premium at least that long.",
  );
}

export async function endPremium(_previous: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const learner = z.uuid().safeParse(form.get("learner"));
  const key = z.uuid().safeParse(form.get("form"));
  if (!learner.success || !key.success) return OUT_OF_DATE;
  const note = textOf(form, "note");
  if (note.length > NOTE_MAX_LENGTH) return NOTE_TOO_LONG;
  return outcome(
    () => endAccess(staff.id, key.data, learner.data, new Date(), note),
    "Premium ended. The premium lessons are locked for this learner again.",
    "Nothing changed: this learner had no premium.",
  );
}

export async function answerAccessRequest(_previous: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const now = new Date();
  const learner = z.uuid().safeParse(form.get("learner"));
  const answer = form.get("answer");
  const key = z.uuid().safeParse(form.get("form"));
  if (!learner.success || !key.success || (answer !== "accept" && answer !== "decline")) return OUT_OF_DATE;
  const note = textOf(form, "note");
  if (note.length > NOTE_MAX_LENGTH) return NOTE_TOO_LONG;
  const until = answer === "accept" ? endOf(form, now) : null;
  if (until && "dateError" in until) return until;
  return outcome(
    () => answerRequest(staff.id, key.data, learner.data, until, now, note),
    until ? "Request accepted. The whole course is open to this learner now." : "Request declined.",
    "Nothing changed: this request had been answered already.",
  );
}

export async function resolveProblemReport(_previous: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const report = ROW_ID.safeParse(form.get("report"));
  const key = z.uuid().safeParse(form.get("form"));
  if (!report.success || !key.success) return OUT_OF_DATE;
  const note = textOf(form, "note");
  if (note.length > NOTE_MAX_LENGTH) return NOTE_TOO_LONG;
  return outcome(
    () => resolveReport(staff.id, key.data, Number(report.data), new Date(), note),
    "Report resolved.",
    "Nothing changed: this report had been resolved already.",
  );
}

/** Takes a note out of the record. */
export async function removeAuditNote(_previous: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const entry = ROW_ID.safeParse(form.get("entry"));
  if (!entry.success) return OUT_OF_DATE;
  return outcome(() => removeNote(staff.id, Number(entry.data)), "Note removed.", "Nothing changed: this note had been removed already.");
}

export async function searchLearners(form: FormData): Promise<void> {
  await requireStaff();
  const search = textOf(form, "search").slice(0, 254);
  await (search ? keepSearch(search) : forgetSearch());
  const access = form.get("access");
  redirect(access === "premium" || access === "free" ? `${SEARCH_PATH}?access=${access}` : SEARCH_PATH);
}
