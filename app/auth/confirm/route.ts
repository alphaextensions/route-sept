import { nextFromLink } from "@/lib/next-path";
import { createClient } from "@/lib/supabase/server";

/** A redirect that nothing on the way may cache: it can carry the session cookie. */
const sendTo = (path: string) =>
  new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "private, no-store" } });

/**
 * Whether our own page sent this, so that another site can't sign a visitor in to an account
 * of its choosing. Older browsers send no Sec-Fetch-Site, only Origin.
 */
function fromThisSite(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site");
  return site ? site === "same-origin" : headers.get("origin") === URL.parse(process.env.SITE_URL ?? "")?.origin;
}

/** Spends the one-time token from the emailed link, when the learner presses the button. */
export async function POST(request: Request) {
  if (!fromThisSite(request.headers)) return sendTo("/sign-in");

  const form = await request.formData();
  const tokenHash = String(form.get("token_hash") ?? "");
  const from = String(form.get("from") ?? "");
  const next = nextFromLink(from);
  const expired = `/sign-in?expired=1&next=${encodeURIComponent(next)}`;
  if (!tokenHash) return sendTo(expired);

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type: "email", token_hash: tokenHash });
  if (!error) return sendTo(next);
  if (error.code === "otp_expired") return sendTo(expired);

  // Something else went wrong, so the link may still be good: offer the button again.
  console.error("Sign-in link could not be checked:", error.code ?? error.status);
  return sendTo(`/auth/callback?${new URLSearchParams({ token_hash: tokenHash, type: "email", from, retry: "1" })}`);
}
