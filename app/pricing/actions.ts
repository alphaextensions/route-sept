"use server";

import { refresh } from "next/cache";
import { examDateError } from "@/lib/account/exam-date";
import { verifiedUser } from "@/lib/auth";
import { NOTE_MAX_LENGTH } from "@/lib/course/limits";
import { askForAccess } from "@/lib/course/requests";
import { nearDays } from "@/lib/course/review";
import { logFault } from "@/lib/log";
import { storable } from "@/lib/storable";

/** What was typed, and why it wasn't sent. Once it is, the page shows the request in place of the form. */
export type RequestState = { note: string; testDate: string; noteError?: string; dateError?: string; error?: string; signIn?: true };

export async function requestAccess(_previous: RequestState, form: FormData): Promise<RequestState> {
  // Browsers send a line break as two characters, and count it as one.
  const note = storable(String(form.get("note") ?? "")).replaceAll("\r\n", "\n").trim();
  const typed = { note, testDate: String(form.get("testDate") ?? "") };
  try {
    // Not requireUser, which would send the learner away from what they wrote.
    const user = await verifiedUser();
    if (!user) return { ...typed, signIn: true, error: "You are signed out, so your request wasn’t sent. Copy what you wrote if you want to keep it, then sign in again." };
    if (form.get("learner") !== user.id) return { ...typed, error: "Another account is signed in now. Load the page again, then try once more." };
    if (note.length > NOTE_MAX_LENGTH) return { ...typed, noteError: `Please keep it to ${NOTE_MAX_LENGTH} characters. Yours has ${note.length}.` };
    const near = nearDays();
    const today = near.find((day) => day === form.get("today")) ?? near[1];
    const dateError = typed.testDate ? examDateError(typed.testDate, today) : undefined;
    if (dateError) return { ...typed, dateError };
    await askForAccess(user.id, { note, testDate: typed.testDate || null });
  } catch (error) {
    logFault("Request for access not saved:", error);
    return { ...typed, error: "Something went wrong on our side, so your request wasn’t sent. Please try again in a moment." };
  }
  // Also when nothing was kept, because of a request or an answer that this page didn't know of: now it shows it.
  refresh();
  return { note: "", testDate: "" };
}
