"use server";

import { createClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { z } from "zod";
import { env } from "@/lib/env";
import { logFault } from "@/lib/log";
import { safeNext } from "@/lib/next-path";
import { countAsRefused, mayAskForLink } from "@/lib/sign-in-limit";

export type SignInState = { email: string; sent?: true; error?: string; invalid?: true };

export async function sendLink(_previous: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get("email") ?? "").trim();
  if (!z.email().safeParse(email).success) return { email, error: "Please enter your email address.", invalid: true };

  // Supabase sees every request come from this server, so its limits can't tell visitors apart.
  const asked = new Date();
  const from = await headers();
  try {
    if (!(await mayAskForLink(email, from, asked))) {
      return {
        email,
        error: "Many links have been asked for in the last hour, so we can’t send another one yet. The newest link in your inbox may still work: look in your spam folder too. Otherwise, please try again in an hour.",
      };
    }
  } catch (error) {
    logFault("Sign-in link not sent:", error);
    return { email, error: "We couldn’t send the link just now. Please try again in a moment." };
  }

  // Not the cookie-based client: that one ties the link to this browser (PKCE), and a
  // learner may well open the mail on another device.
  const supabase = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // The mail template takes its address from Supabase's site URL and only reads `next` from this one.
  const callback = new URL("/auth/callback", env("SITE_URL"));
  callback.searchParams.set("next", safeNext(String(form.get("next") ?? "")));
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: callback.href } });

  if (error) {
    // The code only: the message can name the address.
    console.error("Sign-in link not sent:", error.code ?? error.status);
    // Nothing was sent, so it only counts toward the higher limit on refusals. If this fails, the learner has one link less for an hour.
    await countAsRefused(email, from, asked).catch((fault) => logFault("Sign-in link still counted:", fault));
  }
  if (error?.status === 429) {
    return { email, error: "Too many links have been requested. Please wait a few minutes, then try again." };
  }
  if (error) return { email, error: "We couldn’t send the link just now. Please try again in a moment." };
  return { email, sent: true };
}
