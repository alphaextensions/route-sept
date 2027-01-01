"use server";

import { cookies } from "next/headers";
import { emailIn, mailPasswordLink, NO_EMAIL } from "@/lib/emailed-link";
import { safeNext } from "@/lib/next-path";
import { forgetSignUp } from "@/lib/sign-up-cookie";
import type { SignInState } from "../sign-in/actions";

/** Mails a link to choose a new password, if the address has an account. The answer doesn't say whether it has. */
export async function sendPasswordLink(_previous: SignInState, form: FormData): Promise<SignInState> {
  const { email, valid } = emailIn(form);
  if (!valid) return { email, error: NO_EMAIL, field: "email" };
  const error = await mailPasswordLink(email, safeNext(String(form.get("next") ?? "")));
  if (error) return { email, error };
  // A password from an unfinished sign-up is not what this link is for.
  forgetSignUp(await cookies());
  return { email, sent: true };
}
