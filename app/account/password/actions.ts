"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { OTHER_ACCOUNT } from "@/lib/account/settings";
import { requireUser, verifiedUser } from "@/lib/auth";
import { checkPassword, hasPassword, isFreshFromLink, setPassword } from "@/lib/chosen-password";
import { mailPasswordLink } from "@/lib/emailed-link";
import { logFault } from "@/lib/log";
import { passwordIn, passwordProblem } from "@/lib/password";
import { nextAfterPassword, savedPath } from "@/lib/password-path";
import { forgetSignUp } from "@/lib/sign-up-cookie";
import { createClient } from "@/lib/supabase/server";

/** `field`: where the error belongs. Without one it is about the whole form. */
export type PasswordState = { error?: string; field?: "current" | "password"; sent?: true };

/**
 * Chooses or changes the password of whoever is signed in. They prove that the account is theirs by an emailed link that they used
 * a short time ago, or by the current password: a device that somebody left signed in is not enough to take the account over.
 */
export async function choosePassword(_previous: PasswordState, form: FormData): Promise<PasswordState> {
  await requireUser();
  const user = (await verifiedUser())!;
  const email = user.email!;
  // Someone else may have signed in since, in another tab.
  if (form.get("learner") !== user.id) return { error: OTHER_ACCOUNT };
  const password = passwordIn(form, "password");
  // Before the current one is looked at, so that it isn't asked for in vain.
  const problem = passwordProblem(password, email);
  if (problem) return { error: problem, field: "password" };

  const next = nextAfterPassword(form.get("next") ?? undefined);
  let saved = false;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getSession();
    if (!isFreshFromLink(data.session?.access_token)) {
      if (!hasPassword(user)) return { error: "It has been a while since you opened our link. Load this page again and ask for a new one." };
      const current = passwordIn(form, "current");
      if (!current) return { error: "Please enter your current password.", field: "current" };
      const checked = await checkPassword(email, current, await headers());
      if (checked === "too many") return { error: "Too many wrong passwords. Ask for a link below, or try again in one hour." };
      if (checked === "wrong") return { error: "That is not your current password. Try again, or ask for a link below.", field: "current" };
    }
    const result = await setPassword(supabase, user, password);
    if ("weak" in result) return { error: LEAKED, field: "password" };
    if ("fault" in result && result.gone) {
      console.error("A password was taken away: somebody else’s was in its place:", result.fault);
      return { error: GONE };
    }
    if ("saved" in result) {
      console.error("Password saved, but it couldn’t sign in yet:", result.saved);
      saved = true;
      // That session has ended already. Without its cookie no page takes this browser for signed in.
      await supabase.auth.signOut({ scope: "local" });
    }
    if ("fault" in result) throw Object.assign(new Error("not set"), { code: result.fault });
  } catch (error) {
    logFault("Password not changed:", error);
    return { error: "Something went wrong. Load this page again. If you are signed out, try your new password, then your old one, or ask for a sign-in link." };
  }
  if (saved) redirect(savedPath(next ?? "/account"));
  redirect(next ?? "/account?password=saved#sign-in");
}

const LEAKED = "This password was stolen from another website, so it is not safe. Choose a different one.";
const GONE = "We could not save your password, and you may have none now. Go to the sign-in page, ask for a link, and choose a password again.";

/** Mails a link to the learner's own address, which opens this page again without asking for the current password. */
export async function mailMeALink(_previous: PasswordState, form: FormData): Promise<PasswordState> {
  const user = await requireUser();
  if (form.get("learner") !== user.id) return { error: OTHER_ACCOUNT };
  const error = await mailPasswordLink(user.email, nextAfterPassword(form.get("next") ?? undefined));
  if (error) return { error };
  // A password from an unfinished sign-up is not what this link is for.
  forgetSignUp(await cookies());
  return { sent: true };
}
