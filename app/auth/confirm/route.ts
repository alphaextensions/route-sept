import { env } from "@/lib/env";
import { nextFromLink, safeNext } from "@/lib/next-path";
import { createClient } from "@/lib/supabase/server";

/** A redirect that nothing on the way may cache: it can carry the session cookie. */
const sendTo = (path: string) =>
  new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "private, no-store" } });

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
 * Ends every other session of the account that has just been signed in to. Someone may have opened one without the mailbox, by
 * registering the address themselves before its owner did, and would go on reading what the owner writes. When it can't be done,
 * this sign-in ends too: false.
 */
async function endOthers({ auth }: Awaited<ReturnType<typeof createClient>>): Promise<boolean> {
  let { error } = await auth.signOut({ scope: "others" });
  if (error) ({ error } = await auth.signOut({ scope: "others" }));
  if (!error) return true;
  console.error("Other sessions could not be ended:", error.code ?? error.status ?? error.name);
  await auth.signOut({ scope: "local" });
  return false;
}

/** Signs in with the session that Supabase's standard email link brings. Supabase checks that it is real. */
async function keepSession(access_token: string, refresh_token: string, next: string): Promise<Response> {
  const supabase = await createClient();
  const expired = `/sign-in?expired=1&next=${encodeURIComponent(next)}`;
  const { error } = await supabase.auth.setSession({ access_token, refresh_token });
  if (!error) return sendTo((await endOthers(supabase)) ? next : expired);
  console.error("Session from a sign-in link refused:", error.code ?? error.status ?? error.name);
  return sendTo(expired);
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
  const from = String(form.get("from") ?? "");
  const next = nextFromLink(from);
  const expired = `/sign-in?expired=1&next=${encodeURIComponent(next)}`;
  if (!tokenHash) return sendTo(expired);

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type: "email", token_hash: tokenHash });
  // The link is spent by now, so without the rest it takes a new one.
  if (!error) return sendTo((await endOthers(supabase)) ? next : expired);
  if (error.code === "otp_expired") return sendTo(expired);

  // Something else went wrong, so the link may still be good: offer the button again.
  console.error("Sign-in link could not be checked:", error.code ?? error.status);
  return sendTo(`/auth/callback?${new URLSearchParams({ token_hash: tokenHash, type: "email", from, retry: "1" })}`);
}
