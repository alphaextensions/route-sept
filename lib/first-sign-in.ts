import "server-only";
import { randomBytes } from "node:crypto";
import { isAuthSessionMissingError, type Session } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

/** In the account's app metadata, which only the server's key can write. Set once its owner has signed in by link. */
export const SECURED = "secured_at";

/** How Supabase says that a session came from a link in the mailbox. "password" is what somebody without it can have. */
const byMail = ["otp", "magiclink", "email/signup", "invite", "recovery"];
/** Whether this session, which Supabase has checked, was opened from an emailed link. */
export function fromEmail(accessToken: string): boolean {
  try {
    const { amr } = JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString()) as { amr?: (string | { method: string })[] };
    return amr?.some((one) => byMail.includes(typeof one === "string" ? one : one.method)) ?? false;
  } catch {
    return false;
  }
}

/**
 * At the first sign-in by link: makes any password of the account useless and ends its other sessions. Someone may have
 * registered the address before its owner did, and would go on reading what the owner writes. Later sign-ins leave the
 * learner's other devices alone. Null when all is well, else what went wrong: then nobody may stay signed in here.
 */
export async function secureFirstSignIn(client: Client, { access_token, user }: Session): Promise<string | null> {
  if (user.app_metadata[SECURED]) return null;
  const { admin } = createAdminClient().auth;
  const { error: kept } = await admin.updateUserById(user.id, { password: `${randomBytes(32).toString("base64url")}-aA1` });
  if (kept) return kept.code ?? kept.name;

  // Asked with the server's key: `auth.signOut` passes over a refusal (401, 403, 404), which ends nothing.
  let { error } = await admin.signOut(access_token, "others");
  if (isAuthSessionMissingError(error)) {
    // With a new password, Supabase ended every session, this one too. Open it again, without another mail.
    const link = await admin.generateLink({ type: "magiclink", email: user.email! });
    if (link.error) return link.error.code ?? link.error.name;
    const again = await client.auth.verifyOtp({ type: "email", token_hash: link.data.properties.hashed_token });
    if (again.error || !again.data.session) return again.error?.code ?? "no session";
    ({ error } = await admin.signOut(again.data.session.access_token, "others"));
  }
  if (error) return error.code ?? error.name;

  // If this fails, the next sign-in does it all once more, which harms nobody.
  const { error: unmarked } = await admin.updateUserById(user.id, { app_metadata: { [SECURED]: new Date().toISOString() } });
  if (unmarked) console.error("The first sign-in could not be recorded:", unmarked.code ?? unmarked.name);
  return null;
}
