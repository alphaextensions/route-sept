import "server-only";
import { headers } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import { plainClient } from "@/lib/chosen-password";
import { env } from "@/lib/env";
import { evenly } from "@/lib/evenly";
import { logFault } from "@/lib/log";
import { choosePath } from "@/lib/password-path";
import { countAsRefused, mayAskForLink } from "@/lib/sign-in-limit";

export const NO_EMAIL = "Please enter your email address.";
const NOT_SENT = "We couldn’t send the link just now. Please try again in a moment.";
const TOO_MANY =
  "Many links have been asked for in the last hour, so we can’t send another one yet. The newest link in your inbox may still work: look in your spam folder too. Otherwise, please try again in an hour.";

/** The address in a form, and whether it can be one. */
export function emailIn(form: FormData): { email: string; valid: boolean } {
  const email = String(form.get("email") ?? "").trim();
  return { email, valid: z.email().safeParse(email).success };
}

/** The mail template takes its address from Supabase's site URL and only reads `next` from this one. */
function callback(next: string): string {
  const url = new URL("/auth/callback", env("SITE_URL"));
  url.searchParams.set("next", next);
  return url.href;
}

/** Supabase sees every request come from this server, so its limits can't tell visitors apart. Null when a link may be sent. */
async function refusal(email: string, from: Headers, asked: Date): Promise<string | null> {
  try {
    return (await mayAskForLink(email, from, asked)) ? null : TOO_MANY;
  } catch (error) {
    logFault("Sign-in link not sent:", error);
    return NOT_SENT;
  }
}

/** The code only: the message can name the address. */
async function notSent(email: string, from: Headers, asked: Date, error: { code?: string; status?: number }): Promise<void> {
  console.error("Sign-in link not sent:", error.code ?? error.status);
  // It only counts toward the higher limit on refusals. If this fails, the learner has one link less for an hour.
  await countAsRefused(email, from, asked).catch((fault) => logFault("Sign-in link still counted:", fault));
}

/**
 * Mails a link that signs in to this address and leads to `next`. An address without an account gets one. What went wrong, in words
 * for the learner, or null; neither the answer nor the time it takes tells whether there was an account.
 */
export async function mailLink(email: string, next: string): Promise<string | null> {
  const asked = new Date();
  const from = await headers();
  return evenly(async () => {
    const refused = await refusal(email, from, asked);
    if (refused) return refused;
    // Not the cookie-based client: that one ties the link to this browser (PKCE), and a learner may well open the mail on another device.
    const { error } = await plainClient().auth.signInWithOtp({ email, options: { emailRedirectTo: callback(next) } });
    if (!error) return null;
    await notSent(email, from, asked, error);
    return error.status === 429 ? "Too many links have been requested. Please wait a few minutes, then try again." : NOT_SENT;
  });
}

/**
 * Mails a link that leads to the page where a new password is chosen, and then to `next`. Only an address with an account gets one.
 * Supabase tells at once when there is none, and refuses quick repeats only when there is one. So it is asked after the answer has
 * gone out, and what it says goes to the log alone.
 */
export async function mailPasswordLink(email: string, next: string | null): Promise<string | null> {
  const asked = new Date();
  const from = await headers();
  const refused = await refusal(email, from, asked);
  if (refused) return refused;
  after(async () => {
    const { error } = await plainClient().auth.resetPasswordForEmail(email, { redirectTo: callback(next === null ? "/account/password" : choosePath(next)) });
    if (error) await notSent(email, from, asked, error);
  });
  return null;
}
