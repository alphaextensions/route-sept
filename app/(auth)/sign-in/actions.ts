"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { checkPassword } from "@/lib/chosen-password";
import { emailIn, mailLink, NO_EMAIL } from "@/lib/emailed-link";
import { evenly } from "@/lib/evenly";
import { logFault } from "@/lib/log";
import { safeNext } from "@/lib/next-path";
import { passwordIn } from "@/lib/password";
import { SIGN_UP_COOKIE, signUpCookieOptions } from "@/lib/sign-up-cookie";
import { createClient } from "@/lib/supabase/server";

/** `field`: where the error belongs. Without one it is about the whole form. A password is never sent back. */
export type SignInState = { email: string; sent?: true; error?: string; field?: "email" | "password" };

/** Takes back a password that was chosen at sign-up in this browser and still waits for its link: this way in doesn't mean it. */
const forgetSignUp = async () => void (await cookies()).set(SIGN_UP_COOKIE, "", { ...signUpCookieOptions, maxAge: 0 });

export async function sendLink(_previous: SignInState, form: FormData): Promise<SignInState> {
  const { email, valid } = emailIn(form);
  if (!valid) return { email, error: NO_EMAIL, field: "email" };
  const error = await mailLink(email, safeNext(String(form.get("next") ?? "")));
  if (error) return { email, error };
  await forgetSignUp();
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
      return { email, error: "There were too many wrong passwords. Try again in an hour, or press “Email me a sign-in link instead”: that still works." };
    }
    if (session === "wrong") {
      // The same whether the address has an account, has no password, or was never confirmed.
      return { email, error: "This email and password don’t go together. Check both. If you have no password yet, use a sign-in link instead.", field: "password" };
    }
    const { error } = await (await createClient()).auth.setSession(session);
    if (error) throw error;
  } catch (error) {
    logFault("Password not checked:", error);
    return { email, error: "We couldn’t sign you in just now. Please try again in a moment." };
  }
  await forgetSignUp();
  redirect(safeNext(String(form.get("next") ?? "")));
}
