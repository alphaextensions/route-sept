import "server-only";
import { createHmac } from "node:crypto";
import { isAuthSessionMissingError, type Session, type User } from "@supabase/supabase-js";
import { hasPassword, noPassword, setPassword } from "@/lib/chosen-password";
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

/**
 * After a sign-in by link: whose password does this account have, and who else is in it? Someone may have registered the address
 * before its owner did, or moved an account of their own to it, and would go on reading what the owner writes.
 * `chosen`: the password that was chosen at sign-up in this very browser, if it was. Whoever is here holds the link from the mailbox
 * and chose it, so it becomes the password, whatever the account had before, and every other session ends.
 * Without it, the first sign-in with this address makes any password of the account useless and ends its other sessions. Later ones
 * leave the learner's password and other devices alone.
 * `verified`: this very request spent a link that was mailed to the address. Only then is the account marked as safe. A session
 * that was brought here proves nothing about the address, so it is made safe again each time, until such a link is used.
 *
 * `fault`: what went wrong; then nobody may stay signed in here. `lost`, if a password is concerned: the chosen one was not set, nobody can
 * tell whether it was, or the one that the account had may be gone. `ended`: other devices may have been signed out, so say so.
 * `saved`: the chosen password is there, but it couldn't open a session now, so nobody is signed in here either.
 * `password`: what has come of it. "asked": there is none now, so ask for one. "weak": the chosen one is known from a leak, so ask
 * for another. "as it was": nothing was done. `removed`: the account had one, which was taken away.
 */
export type Outcome = { fault: string; lost?: "not-set" | "unsure" | "removed" } | { saved: string } | { fault: null; ended: boolean; password: "chosen" | "asked" | "weak" | "as it was"; removed?: boolean };

export async function afterLink(client: Client, session: Session, verified: boolean, chosen: string | null): Promise<Outcome> {
  const { user } = session;
  let weak = false;
  if (chosen !== null) {
    const result = await setPassword(client, user, chosen);
    if ("fault" in result) return { fault: result.fault, lost: result.unset ? "not-set" : "unsure" };
    if (!("weak" in result)) {
      if (verified && !isSecured(user)) await markAsSafe(user);
      if ("saved" in result) return result;
      return { fault: null, ended: wasOpen(user), password: "chosen" };
    }
    weak = true;
  }
  if (isSecured(user)) return { fault: null, ended: false, password: weak ? "weak" : "as it was" };
  const removed = hasPassword(user);
  const fault = await secure(client, session, verified);
  if (fault === null) return { fault, ended: wasOpen(user), password: weak ? "weak" : "asked", removed };
  return { fault, lost: weak ? "not-set" : removed ? "removed" : undefined };
}

/** Tried twice: without it the next sign-in by link does it all once more, and the learner has to choose a password again. */
async function markAsSafe(user: User): Promise<void> {
  const mark = () => createAdminClient().auth.admin.updateUserById(user.id, { app_metadata: { [SECURED]: markOf(user.email!) } });
  let { error } = await mark();
  if (error) ({ error } = await mark());
  if (error) console.error("The first sign-in could not be recorded:", error.code ?? error.name);
}

async function secure(client: Client, { access_token, user }: Session, verified: boolean): Promise<string | null> {
  // Every sign-in here is by email.
  if (!user.email) return "no email";
  const { admin } = createAdminClient().auth;
  const { error: kept } = await admin.updateUserById(user.id, noPassword());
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

  if (verified) await markAsSafe(user);
  return null;
}
