import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createClient as createPlainClient, type Session, type User } from "@supabase/supabase-js";
import { call } from "@/lib/attempts/database";
import type { ServerFault } from "@/lib/attempts/errors";
import { env } from "@/lib/env";
import { logFault } from "@/lib/log";
import { forgetPasswordTry, takePasswordTry } from "@/lib/sign-in-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";

/**
 * In the account's app metadata, which only the server's key can write: for which address its password was chosen here. The database
 * writes it with the password, and keeps none without it (supabase/migrations/20261231200000_chosen_passwords.sql). It needs no key:
 * it is no secret, and a new server key must not take away everybody's password.
 */
export const PASSWORD_FOR = "password_for";
export const passwordMark = (email: string) => createHash("sha256").update(`password:${email.toLowerCase()}`).digest("hex");
/** Whether the learner has chosen a password for this account. */
export const hasPassword = ({ email, app_metadata }: Pick<User, "email" | "app_metadata">) => !!email && app_metadata[PASSWORD_FOR] === passwordMark(email);

/** How long after an emailed link was used its session may choose a password without the current one. */
const FRESH_SECONDS = 1_800;
/** Whether an emailed link opened this session, which Supabase has checked, a short time ago. So whoever is here can read that mailbox now. */
export function isFreshFromLink(accessToken: string | undefined, now = Date.now()): boolean {
  try {
    const { amr } = JSON.parse(Buffer.from(accessToken!.split(".")[1], "base64url").toString()) as { amr?: { method: string; timestamp: number }[] };
    return amr?.some(({ method, timestamp }) => method === "otp" && now / 1000 - timestamp < FRESH_SECONDS) ?? false;
  } catch {
    return false;
  }
}

/** Without cookies, so what it finds out signs nobody in by itself. */
export const plainClient = () =>
  createPlainClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_ANON_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });

/**
 * Checks a password, within the limits on wrong ones. "wrong" is also the answer when there is no such account, it has no password,
 * or its address was never confirmed. Throws when it couldn't be checked; then it doesn't count as wrong.
 */
export async function checkPassword(email: string, password: string, headers: Headers): Promise<Session | "wrong" | "too many"> {
  const id = await takePasswordTry(email, headers);
  if (id === null) return "too many";
  const client = plainClient();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error && ["invalid_credentials", "email_not_confirmed", "validation_failed"].includes(error.code ?? "")) return "wrong";
  await forgetPasswordTry(id).catch((fault) => logFault("A password that wasn’t wrong still counts:", fault));
  if (error) throw error;
  if (hasPassword(data.user)) return data.session;
  // The database keeps no such password. Should it ever, whoever set it may not be the owner of the mailbox.
  console.error("A password was refused: it was not chosen on this site");
  await client.auth.signOut({ scope: "local" });
  return "wrong";
}

/** What Supabase calls a wrong password, and one that is known from a leak. */
const [WRONG, WEAK] = ["invalid_credentials", "weak_password"];
/** Supabase's limit on sign-ins lets one more through every two seconds or so. */
const AGAIN_AFTER_MS = [500, 1_500, 2_500];
/**
 * Gives the signed-in account this password, ends every session it has, and opens a new one here. Ask for it only after the
 * mailbox or the current password was proven. "weak": Supabase knows the password from a leak, and nothing has changed.
 * `saved`: the new password is there, but for this reason it couldn't open a session now, so nobody is signed in here.
 * `fault`: what went wrong. `gone`: the account has been left without a password and without sessions, because somebody else's was in the way.
 */
export async function setPassword(client: Awaited<ReturnType<typeof createClient>>, user: User, password: string): Promise<{ done: Session } | { weak: true } | { saved: string } | { fault: string; gone?: true }> {
  // Every account here is for an address.
  if (!user.email) return { fault: "no email" };
  const { admin } = createAdminClient().auth;
  // The database lets one password through after this, within a minute, and drops any other.
  try {
    await call("note_password", { p_user: user.id });
  } catch (error) {
    return { fault: (error as ServerFault).code };
  }
  const { error: refused } = await admin.updateUserById(user.id, { password });
  if (refused) {
    // What is left of the leave is taken back. If it is used up, then by this write, whose answer was lost, or by somebody else's.
    const { data: left } = await createAdminClient().from("password_notes").delete().eq("user_id", user.id).select();
    if (left?.length) return refused.code === WEAK ? { weak: true } : { fault: refused.code ?? refused.name };
    // Surely not by this one. Otherwise signing in tells.
    if (refused.code === WEAK) {
      await dropPassword(user.id);
      return { fault: WEAK, gone: true };
    }
  }
  // The new password ended every session, this one too.
  const signIn = () => client.auth.signInWithPassword({ email: user.email!, password });
  let { data, error } = await signIn();
  for (const wait of AGAIN_AFTER_MS) {
    if (!error || error.code === WRONG) break;
    await new Promise((done) => setTimeout(done, wait));
    ({ data, error } = await signIn());
  }
  if (error?.code === WRONG) {
    // Someone with a session of this account wrote a password of their own in between, in place of this one, and may be in with it.
    await dropPassword(user.id);
    return { fault: WRONG, gone: true };
  }
  // No answer, or a limit that all learners share. That says nothing against the password, so nothing is taken away.
  if (error || !data.session) return refused ? { fault: refused.code ?? refused.name } : { saved: error?.code ?? error?.name ?? "no session" };
  // Nothing should be left to end. Asked all the same: who changes a password may do it because of somebody else's session.
  const { error: left } = await admin.signOut(data.session.access_token, "others");
  return left ? { fault: left.code ?? left.name } : { done: data.session };
}

/**
 * Takes the account's password away and ends every session. The random one is for the sessions, which Supabase ends with any new
 * password; the database keeps none once the mark is gone.
 */
export const noPassword = () => ({ password: `${randomBytes(32).toString("base64url")}-aA1`, app_metadata: { [PASSWORD_FOR]: null } });
async function dropPassword(id: string): Promise<void> {
  const drop = () => createAdminClient().auth.admin.updateUserById(id, noPassword());
  let { error } = await drop();
  if (error) ({ error } = await drop());
  if (error) console.error("A password that may be somebody else’s is still there:", error.code ?? error.name);
}
