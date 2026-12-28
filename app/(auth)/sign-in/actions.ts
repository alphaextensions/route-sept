"use server";

import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { env } from "@/lib/env";
import { safeNext } from "@/lib/next-path";

export type SignInState = { email: string; sent?: true; error?: string; invalid?: true };

export async function sendLink(_previous: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get("email") ?? "").trim();
  if (!z.email().safeParse(email).success) return { email, error: "Please enter your email address.", invalid: true };

  // Not the cookie-based client: that one ties the link to this browser (PKCE), and a
  // learner may well open the mail on another device.
  const supabase = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // The mail template takes its address from Supabase's site URL and only reads `next` from this one.
  const callback = new URL("/auth/callback", env("SITE_URL"));
  callback.searchParams.set("next", safeNext(String(form.get("next") ?? "")));
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: callback.href } });

  // The code only: the message can name the address.
  if (error) console.error("Sign-in link not sent:", error.code ?? error.status);
  if (error?.status === 429) {
    return { email, error: "Too many links have been requested. Please wait a few minutes, then try again." };
  }
  if (error) return { email, error: "We couldn’t send the link just now. Please try again in a moment." };
  return { email, sent: true };
}
