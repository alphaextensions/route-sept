"use server";

import { redirect } from "next/navigation";
import { forgetSearch, maySearch } from "@/lib/admin/search";
import { AttemptError } from "@/lib/attempts/errors";
import { scoreExpired } from "@/lib/attempts/service";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function signOut() {
  const isStaff = await maySearch();
  const supabase = await createClient();
  // This device only: signing out on a shared computer shouldn't sign out the learner's phone.
  await supabase.auth.signOut({ scope: "local" });
  if (isStaff) await forgetSearch();
  redirect("/sign-in");
}

/** Scores a test whose time is up, without waiting for answers from another device. */
export async function scoreNow(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("id"));
  try {
    await scoreExpired(user.id, id);
  } catch (error) {
    // Not this learner's, or still running: the list says how things are.
    if (error instanceof AttemptError) redirect("/progress");
    throw error;
  }
  redirect(`/results/${id}?time=up`);
}
