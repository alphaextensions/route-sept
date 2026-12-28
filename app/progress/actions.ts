"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function signOut() {
  const supabase = await createClient();
  // This device only: signing out on a shared computer shouldn't sign out the learner's phone.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/sign-in");
}
