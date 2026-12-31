"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { examDateError } from "@/lib/account/exam-date";
import { deleteAccount, getSettings, saveSettings } from "@/lib/account/service";
import { DAILY_MINUTES, DELETE_WORD, DELETED_COOKIE, DELETED_PATH } from "@/lib/account/settings";
import { forgetSearch, maySearch } from "@/lib/admin/search";
import { requireUser } from "@/lib/auth";
import { nearDays } from "@/lib/course/review";
import { EXTRA_TIMES } from "@/lib/exam/extra-time";
import { logFault } from "@/lib/log";
import { cookieOptions } from "@/lib/supabase/cookie-options";
import { createClient } from "@/lib/supabase/server";

/** What the form holds, and what came of it. */
export type SettingsState = { testDate: string; dailyMinutes: string; extraTime: string; saved?: true; dateError?: string; error?: string };
export type DeleteState = { wordError?: string; error?: string };

const OTHER_ACCOUNT = "Another account is signed in now. Load the page again, then try once more.";

export async function saveMySettings(_previous: SettingsState, form: FormData): Promise<SettingsState> {
  const user = await requireUser();
  const typed = {
    testDate: String(form.get("testDate") ?? ""),
    dailyMinutes: String(form.get("dailyMinutes") ?? ""),
    extraTime: String(form.get("extraTime") ?? ""),
  };
  // Someone else may have signed in since, in another tab.
  if (form.get("learner") !== user.id) return { ...typed, error: OTHER_ACCOUNT };
  const minutes = DAILY_MINUTES.find((choice) => String(choice) === typed.dailyMinutes) ?? null;
  if (typed.dailyMinutes && minutes === null) return { ...typed, error: "Choose 15, 30, 45 or 60 minutes." };

  const extra = EXTRA_TIMES.find((choice) => String(choice) === typed.extraTime) ?? null;
  if (typed.extraTime && extra === null) return { ...typed, error: "Choose no extra time, 25% or 50%." };

  const near = nearDays();
  const today = near.find((day) => day === form.get("today")) ?? near[1];
  try {
    if (typed.testDate) {
      const dateError = examDateError(typed.testDate, today);
      // The stored date may have passed since. That is no reason to refuse a change of the minutes.
      if (dateError && typed.testDate !== (await getSettings(user.id)).testDate) return { ...typed, dateError };
    }
    await saveSettings(user.id, { testDate: typed.testDate || null, dailyMinutes: minutes, extraTime: extra });
  } catch (error) {
    logFault("Settings not saved:", error);
    return { ...typed, error: "Something went wrong on our side. Please save again in a moment." };
  }
  return { ...typed, saved: true };
}

/** Deletes the account of the learner who typed the word, and signs this device out. */
export async function deleteMyAccount(_previous: DeleteState, form: FormData): Promise<DeleteState> {
  const user = await requireUser();
  if (form.get("learner") !== user.id) return { error: OTHER_ACCOUNT };
  if (String(form.get("word") ?? "").trim().toLowerCase() !== DELETE_WORD) {
    return { wordError: `Type the word ${DELETE_WORD} to go on. Nothing has been deleted.` };
  }
  const isStaff = await maySearch(user.id);
  try {
    await deleteAccount(user.id);
  } catch (error) {
    logFault("Account not deleted:", error);
    return { error: "We couldn’t delete your account just now. Please try again in a moment." };
  }
  // The session ended with the account; this takes its cookies off the device.
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  if (isStaff) await forgetSearch();
  // For the next page alone: it takes this learner's work off the device.
  (await cookies()).set(DELETED_COOKIE, user.id, { path: DELETED_PATH, maxAge: 300, sameSite: "lax", ...cookieOptions });
  redirect(DELETED_PATH);
}
