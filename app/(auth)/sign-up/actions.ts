"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { emailIn, mailLink, NO_EMAIL, WAIT } from "@/lib/emailed-link";
import { safeNext } from "@/lib/next-path";
import { passwordIn, passwordProblem } from "@/lib/password";
import { signUpPath } from "@/lib/password-path";
import { sealSignUp, SIGN_UP_COOKIE, signUpCookieOptions } from "@/lib/sign-up-cookie";
import type { SignInState } from "../sign-in/actions";

/**
 * Mails a link to the address and leaves the password, sealed, in this browser. It becomes the password once that link is used here.
 * The same happens for an address that has an account already, so nothing tells whether it has; then the link gives it this new password.
 */
export async function signUp(_previous: SignInState, form: FormData): Promise<SignInState> {
  const { email, valid } = emailIn(form);
  if (!valid) return { email, error: NO_EMAIL, field: "email" };
  const password = passwordIn(form, "password");
  const problem = passwordProblem(password, email);
  if (problem) return { email, error: problem, field: "password" };
  const id = randomUUID();
  const error = await mailLink(email, signUpPath(safeNext(String(form.get("next") ?? "")), id));
  // A password that waits from an earlier sign-up stays: it belongs to that one's link alone.
  if (error) return { email, error: error === WAIT ? `${WAIT} If you signed up here a moment ago, that link sets the password you typed then.` : error };
  (await cookies()).set(SIGN_UP_COOKIE, sealSignUp(email, id, password), signUpCookieOptions);
  return { email, sent: true };
}
