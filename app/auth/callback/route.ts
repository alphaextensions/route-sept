import type { NextRequest } from "next/server";
import { safeNext } from "@/lib/next-path";
import { createClient } from "@/lib/supabase/server";

/** A redirect that nothing on the way may cache: it can carry the session cookie. */
const sendTo = (path: string) =>
  new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "private, no-store" } });

/** Where the emailed link lands. `from` is the address the link was asked for, carrying `next`. */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const from = URL.parse(searchParams.get("from") ?? "");
  const next = safeNext(from?.searchParams.get("next"));
  const tokenHash = searchParams.get("token_hash");

  if (tokenHash && searchParams.get("type") === "email") {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type: "email", token_hash: tokenHash });
    if (!error) return sendTo(next);
  }
  return sendTo(`/sign-in?expired=1&next=${encodeURIComponent(next)}`);
}
