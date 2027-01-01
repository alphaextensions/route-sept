"use server";

import { revalidatePath } from "next/cache";
import { saveLeftOut } from "@/lib/account/service";
import { requireUser } from "@/lib/auth";
import { mayLeaveOut } from "@/lib/course/left-out";
import { logFault } from "@/lib/log";

export type LeaveOutState = { saved?: true; error?: string };

/** Keeps which modules the learner puts at the end of their plan. */
export async function leaveOut(_previous: LeaveOutState, form: FormData): Promise<LeaveOutState> {
  const user = await requireUser();
  // Someone else may have signed in since, in another tab.
  if (form.get("learner") !== user.id) return { error: "Another account is signed in now. Load the page again, then try once more." };
  try {
    await saveLeftOut(user.id, mayLeaveOut(form.getAll("module").map(String)));
  } catch (error) {
    logFault("Plan not saved:", error);
    return { error: "Something went wrong on our side. Please save again in a moment." };
  }
  revalidatePath("/today");
  return { saved: true };
}
