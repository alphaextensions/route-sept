import type { Session } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { isFreshFromLink } from "@/lib/chosen-password";
import { env } from "@/lib/env";
import { afterLink } from "@/lib/first-sign-in";
import { nextFromLink, safeNext } from "@/lib/next-path";
import { choosePath, savedPath, signUpIn } from "@/lib/password-path";
import { forgetSignUp, openSignUp, SIGN_UP_COOKIE } from "@/lib/sign-up-cookie";
import { createClient } from "@/lib/supabase/server";

/** A redirect that nothing on the way may cache: it can carry the session cookie. */
const sendTo = (path: string) =>
  new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "private, no-store" } });

/** The page that mails a new link, which says why: this one is too old or used, or something went wrong on our side. */
const expired = (next: string) => `/sign-in?expired=1&next=${encodeURIComponent(next)}`;
/** `why`: what has become of a password, if one is concerned (lib/first-sign-in.ts). */
const failed = (next: string, why = "1") => `/sign-in?failed=${why}&next=${encodeURIComponent(next)}`;

/**
 * Whether our own page sent this, so that another site can't sign a visitor in to an account
 * of its choosing. A browser that names no origin must say "same-origin" in Sec-Fetch-Site.
 */
function fromThisSite(headers: Headers): boolean {
  const origin = headers.get("origin");
  if (origin === null) return headers.get("sec-fetch-site") === "same-origin";
  return origin === URL.parse(env("SITE_URL"))?.origin;
}

/**
 * `verified`: this request has just spent an emailed link, and Supabase gave this session for it. Goes on to where the `link` leads with this session,
 * by way of the page that asks for a password when the account has none that is surely the learner's. Signs the session out again
 * when it can't be made safe. The link is spent by then, so it takes a new one. `isReset`: it is for a forgotten password, so none that
 * waits from a sign-up is used.
 */
async function goOn(supabase: Awaited<ReturnType<typeof createClient>>, session: Session | null, verified: boolean, link: string, isReset = false): Promise<Response> {
  const store = await cookies();
  const signUp = isReset ? null : signUpIn(link);
  const chosen = signUp && openSignUp(store.get(SIGN_UP_COOKIE)?.value, session?.user.email ?? "", signUp.id);
  // It is for one use.
  if (chosen !== null) forgetSignUp(store);
  // With the password set, there is nothing left to do on the page that asks for one.
  const next = signUp && chosen !== null ? signUp.next : link;
  const outcome = session ? await afterLink(supabase, session, verified, chosen) : { fault: "no session" };
  if ("fault" in outcome && outcome.fault === null) {
    if (outcome.password === "asked" || outcome.password === "weak") return sendTo(choosePath(link, { weak: outcome.password === "weak", ended: outcome.ended, removed: outcome.removed }));
    // The page that says so leads on to `next`.
    return sendTo(outcome.ended ? `/auth/signed-out-elsewhere?next=${encodeURIComponent(next)}` : next);
  }
  await supabase.auth.signOut({ scope: "local" });
  if ("saved" in outcome) {
    console.error("Password saved, but it couldn’t sign in yet:", outcome.saved);
    return sendTo(savedPath(next));
  }
  console.error("A first sign-in could not be made safe:", outcome.fault);
  return sendTo(failed(link, outcome.lost));
}

/**
 * Signs in with the session that Supabase's standard email link brings. Supabase checks that it is real, but it spent the link itself,
 * so this may as well be an old session that somebody kept: the account is never marked as safe here (lib/first-sign-in.ts).
 */
async function keepSession(access_token: string, refresh_token: string, next: string): Promise<Response> {
  // Longer than any that Supabase makes.
  if (access_token.length > 20_000 || refresh_token.length > 1_000) return sendTo(expired(next));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.setSession({ access_token, refresh_token });
  if (error) {
    console.error("Session from a sign-in link refused:", error.code ?? error.status ?? error.name);
    return sendTo(error.status && error.status < 500 && error.status !== 429 ? expired(next) : failed(next));
  }
  // Supabase opened it a moment ago, if it is what it should be. Whoever registered an address with a password has a real session
  // too, but not the mailbox; and an old one, kept or stolen, must not become as good as a new link.
  if (data.session && !isFreshFromLink(data.session.access_token)) {
    console.error("Session refused: it did not just come from an email link");
    await supabase.auth.signOut({ scope: "local" });
    return sendTo(expired(next));
  }
  return goOn(supabase, data.session, false, next);
}

/** Spends the one-time token from the emailed link, when the learner presses the button. */
export async function POST(request: Request) {
  if (!fromThisSite(request.headers)) {
    // A wrong SITE_URL would refuse every sign-in, so leave a trace.
    console.error("Sign-in refused: the post's origin does not match SITE_URL");
    return sendTo("/sign-in");
  }

  const form = await request.formData();
  const accessToken = String(form.get("access_token") ?? "");
  if (accessToken) return keepSession(accessToken, String(form.get("refresh_token") ?? ""), safeNext(String(form.get("next") ?? "")));

  const tokenHash = String(form.get("token_hash") ?? "");
  const type = form.get("type") === "recovery" ? "recovery" : "email";
  const from = String(form.get("from") ?? "");
  const next = nextFromLink(from);
  if (!tokenHash || tokenHash.length > 500) return sendTo(expired(next));

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (!error) return goOn(supabase, data.session, true, next, type === "recovery");
  if (error.code === "otp_expired") return sendTo(expired(next));

  // Something else went wrong, so the link may still be good: offer the button again.
  console.error("Sign-in link could not be checked:", error.code ?? error.status);
  return sendTo(`/auth/callback?${new URLSearchParams({ token_hash: tokenHash, type, from, retry: "1" })}`);
}
