import "server-only";
import { headers } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import { plainClient } from "@/lib/chosen-password";
import { env } from "@/lib/env";
import { evenly } from "@/lib/evenly";
import { logFault } from "@/lib/log";
import { choosePath, PASSWORD_PATH } from "@/lib/password-path";
import { SIGN_IN_BY_LINK } from "@/lib/sign-in-by-link";
import { takeLink, type LinkKind } from "@/lib/sign-in-limit";

export const NO_EMAIL = "Please enter your email address.";
const NOT_SENT = "We couldn’t send the link just now. Please try again in a moment.";
/** Also when nothing was sent: the page must not tell whether there is an account. */
const WAIT = "Please wait one minute before you ask for another link. If we sent one, it is in your inbox or spam folder.";
const TOO_MANY = "Too many links were requested. Try again in one hour. A link we already sent may still work: check your inbox and spam folder.";

/** The links that sign in are counted apart (lib/sign-in-limit.ts), so one of them may still be had. */
const TOO_MANY_RESETS = SIGN_IN_BY_LINK ? `${TOO_MANY} You can also try a sign-in link instead.` : TOO_MANY;

/** No mail address is longer. Anyone can send a form, so what is longer isn't looked at. */
const LONGEST = 254;
/** The address in a form, and whether it can be one. */
export function emailIn(form: FormData): { email: string; valid: boolean } {
  const typed = String(form.get("email") ?? "");
  if (typed.length > LONGEST) return { email: "", valid: false };
  const email = typed.trim();
  return { email, valid: z.email().safeParse(email).success };
}

/** The mail template takes its address from Supabase's site URL and only reads `next` from this one. */
function callback(next: string): string {
  const url = new URL("/auth/callback", env("SITE_URL"));
  url.searchParams.set("next", next);
  return url.href;
}

/** Supabase sees every request come from this server, so its limits can't tell visitors apart. Null when a link may be sent. */
async function refusal(email: string, kind: LinkKind, from: Headers): Promise<string | null> {
  try {
    const outcome = await takeLink(email, kind, from);
    return outcome === "ok" ? null : outcome === "wait" ? WAIT : kind === "password" ? TOO_MANY_RESETS : TOO_MANY;
  } catch (error) {
    logFault("Sign-in link not sent:", error);
    return NOT_SENT;
  }
}

/** The code only: the message can name the address. */
const notSent = (error: { code?: string; status?: number }) => console.error("Sign-in link not sent:", error.code ?? error.status);

/**
 * Mails a link that signs in to this address and leads to `next`. An address without an account gets one. What went wrong, in words
 * for the learner, or null; neither the answer nor the time it takes tells whether there was an account.
 */
export async function mailLink(email: string, next: string): Promise<string | null> {
  const from = await headers();
  return evenly(async () => {
    const refused = await refusal(email, "sign-in", from);
    if (refused) return refused;
    // Not the cookie-based client: that one ties the link to this browser (PKCE), and a learner may well open the mail on another device.
    const { error } = await plainClient().auth.signInWithOtp({ email, options: { emailRedirectTo: callback(next) } });
    if (!error) return null;
    notSent(error);
    // Supabase's own limits are not the same for an address with an account, so what they say stays in the log. Ours come first.
    return error.status === 429 ? null : NOT_SENT;
  });
}

/**
 * Mails a link that leads to the page where a new password is chosen, and then to `next`. Only an address with an account gets one.
 * Supabase tells at once when there is none. So it is asked after the answer has gone out, and what it says goes to the log alone.
 */
export async function mailPasswordLink(email: string, next: string | null): Promise<string | null> {
  const refused = await refusal(email, "password", await headers());
  if (refused) return refused;
  after(async () => {
    const { error } = await plainClient().auth.resetPasswordForEmail(email, { redirectTo: callback(next === null ? PASSWORD_PATH : choosePath(next)) });
    if (error) notSent(error);
  });
  return null;
}
