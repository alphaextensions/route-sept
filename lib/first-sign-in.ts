import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { isAuthSessionMissingError, type Session, type User } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * In the account's app metadata, which only the server's key can write: for which address the account was made safe, as a keyed
 * hash. An account can be moved to another address with Supabase's public API, so that it was safe for the last one says nothing.
 */
export const SECURED = "secured_for";
export const markOf = (email: string) => createHmac("sha256", env("SUPABASE_SERVICE_ROLE_KEY")).update(`secured:${email.toLowerCase()}`).digest("hex");
export const isSecured = ({ email, app_metadata }: Pick<User, "email" | "app_metadata">) => !!email && app_metadata[SECURED] === markOf(email);
/** Whether the account was open before this sign-in, so that other devices may have been signed in. A new one is confirmed by the sign-in itself. */
const wasOpen = ({ email_confirmed_at, last_sign_in_at }: User) =>
  !!email_confirmed_at && !!last_sign_in_at && Date.parse(last_sign_in_at) - Date.parse(email_confirmed_at) > 5_000;

/** How Supabase says that a session came from a link in some mailbox. "password" is what somebody without one can have. */
const byMail = ["otp", "magiclink", "email/signup", "invite", "recovery"];
/** Whether this session, which Supabase has checked, was once opened from an emailed link. It doesn't say when, or to which address. */
export function fromEmail(accessToken: string): boolean {
  try {
    const { amr } = JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString()) as { amr?: (string | { method: string })[] };
    return amr?.some((one) => byMail.includes(typeof one === "string" ? one : one.method)) ?? false;
  } catch {
    return false;
  }
}

/**
 * At the first sign-in by link with this address: makes any password of the account useless and ends its other sessions. Someone
 * may have registered the address before its owner did, or moved an account of their own to it, and would go on reading what the
 * owner writes. Later sign-ins leave the learner's other devices alone.
 * `verified`: this very request spent a link that was mailed to the address. Only then is the account marked as safe. A session
 * that was brought here proves nothing about the address, so it is made safe again each time, until such a link is used.
 * `fault`: what went wrong; then nobody may stay signed in
 * here. `ended`: other devices may have been signed out, so say so.
 */
export async function secureFirstSignIn(client: Client, session: Session, verified: boolean): Promise<{ fault: string } | { fault: null; ended: boolean }> {
  if (isSecured(session.user)) return { fault: null, ended: false };
  const fault = await secure(client, session, verified);
  return fault === null ? { fault, ended: wasOpen(session.user) } : { fault };
}

async function secure(client: Client, { access_token, user }: Session, verified: boolean): Promise<string | null> {
  // Every sign-in here is by email.
  if (!user.email) return "no email";
  const { admin } = createAdminClient().auth;
  const { error: kept } = await admin.updateUserById(user.id, { password: `${randomBytes(32).toString("base64url")}-aA1` });
  if (kept) return kept.code ?? kept.name;

  // Asked with the server's key: `auth.signOut` passes over a refusal (401, 403, 404), which ends nothing.
  let { error } = await admin.signOut(access_token, "others");
  if (isAuthSessionMissingError(error)) {
    // With a new password, Supabase ended every session, this one too. Open it again, without another mail.
    const link = await admin.generateLink({ type: "magiclink", email: user.email });
    if (link.error) return link.error.code ?? link.error.name;
    const again = await client.auth.verifyOtp({ type: "email", token_hash: link.data.properties.hashed_token });
    if (again.error || !again.data.session) return again.error?.code ?? "no session";
    ({ error } = await admin.signOut(again.data.session.access_token, "others"));
  }
  if (error) return error.code ?? error.name;

  if (!verified) return null;
  // If this fails, the next sign-in does it all once more, which harms nobody.
  const { error: unmarked } = await admin.updateUserById(user.id, { app_metadata: { [SECURED]: markOf(user.email) } });
  if (unmarked) console.error("The first sign-in could not be recorded:", unmarked.code ?? unmarked.name);
  return null;
}
