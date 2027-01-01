"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { checkPassword } from "@/lib/chosen-password";
import { emailIn, mailLink, NO_EMAIL } from "@/lib/emailed-link";
import { evenly } from "@/lib/evenly";
import { logFault } from "@/lib/log";
import { safeNext } from "@/lib/next-path";
import { passwordIn } from "@/lib/password";
import { SIGN_IN_BY_LINK } from "@/lib/sign-in-by-link";
import { forgetSignUp } from "@/lib/sign-up-cookie";
import { createClient } from "@/lib/supabase/server";

/** `field`: where the error belongs. Without one it is about the whole form. A password is never sent back. */
export type SignInState = { email: string; sent?: true; error?: string; field?: "email" | "password" };

export async function sendLink(_previous: SignInState, form: FormData): Promise<SignInState> {
  const { email, valid } = emailIn(form);
  // The page has no button for it then, but a server action can be called without one.
  if (!SIGN_IN_BY_LINK) return { email, error: "We don’t send sign-in links now. Press “Forgot your password?” to get a link to choose a password." };
  if (!valid) return { email, error: NO_EMAIL, field: "email" };
  const error = await mailLink(email, safeNext(String(form.get("next") ?? "")));
  if (error) return { email, error };
  forgetSignUp(await cookies());
  return { email, sent: true };
}

/** With the button "Email me a sign-in link instead" it mails a link, otherwise it checks the password. */
export async function signIn(previous: SignInState, form: FormData): Promise<SignInState> {
  if (form.get("way") === "link") return sendLink(previous, form);
  const { email, valid } = emailIn(form);
  if (!valid) return { email, error: NO_EMAIL, field: "email" };
  const password = passwordIn(form, "password");
  if (!password) return { email, error: "Please enter your password.", field: "password" };

  const from = await headers();
  try {
    // At an even pace: Supabase answers sooner when there is no such account.
    const session = await evenly(() => checkPassword(email, password, from));
    if (session === "too many") {
      return { email, error: "Too many wrong passwords. Press “Forgot your password?” to choose a new one, or try again in one hour." };
    }
    if (session === "wrong") {
      // The same whether the address has an account, has no password, or was never confirmed.
      return { email, error: "The email or password is not right. Check both. No password yet? Press “Forgot your password?” to choose one.", field: "password" };
    }
    const { error } = await (await createClient()).auth.setSession(session);
    if (error) throw error;
  } catch (error) {
    logFault("Password not checked:", error);
    return { email, error: "We couldn’t sign you in just now. Please try again in a moment." };
  }
  forgetSignUp(await cookies());
  redirect(safeNext(String(form.get("next") ?? "")));
}
