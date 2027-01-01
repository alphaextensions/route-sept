import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createClient as createPlainClient, type Session, type User } from "@supabase/supabase-js";
import { call } from "@/lib/attempts/database";
import type { ServerFault } from "@/lib/attempts/errors";
import { env } from "@/lib/env";
import { logFault } from "@/lib/log";
import { forgetPasswordTry, takePasswordTry } from "@/lib/sign-in-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { authFetch } from "@/lib/supabase/auth-fetch";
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

/** Goes with a new password, in the app metadata, and proves to the database that the site sent it. The database takes it out at once. */
const LEAVE = "password_leave";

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
  createPlainClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: authFetch().fetch },
  });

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
/** No new try after this long, for when Supabase also takes its time to answer. */
const TRY_FOR_MS = 6_000;

/**
 * Whether the write that was given this leave has put its password in place; null when the database can't say. What is left of the
 * leave is taken back, so after "no" that write can't land later either. A leave that stays behind ends by itself after a minute.
 */
async function wasWritten(user: string, leave: string): Promise<boolean | null> {
  const { data } = await createAdminClient().from("password_notes").delete().eq("user_id", user).eq("leave", leave).select("used");
  return data?.[0]?.used ?? null;
}

export type PasswordOutcome = { done: Session } | { weak: true } | { saved: string } | { fault: string; unset: boolean };

/**
 * Gives the signed-in account this password, ends every session it has, and opens a new one here. Ask for it only after the
 * mailbox or the current password was proven. It never takes a password away: the old one stays until this one is in its place.
 * "weak": Supabase knows the password from a leak, and nothing has changed.
 * `saved`: the new password is there, but for this reason it couldn't open a session now, so nobody is signed in here.
 * `fault`: what went wrong. `unset`: the new password is surely not there; otherwise nobody can tell.
 */
export async function setPassword(client: Awaited<ReturnType<typeof createClient>>, user: User, password: string): Promise<PasswordOutcome> {
  // Every account here is for an address.
  if (!user.email) return { fault: "no email", unset: true };
  const { admin } = createAdminClient().auth;
  // The database lets one password through with this leave, within a minute, and drops any other: one that somebody with a session of
  // this account sends at the same moment too. So it also knows, without asking Supabase, whether this one was written.
  let leave: string;
  try {
    leave = await call("note_password", { p_user: user.id });
  } catch (error) {
    return { fault: (error as ServerFault).code, unset: true };
  }
  const { error: refused } = await admin.updateUserById(user.id, { password, app_metadata: { [LEAVE]: leave } });
  const written = await wasWritten(user.id, leave);
  if (refused?.code === WEAK) return { weak: true };
  const fault = refused?.code ?? refused?.name ?? "not written";
  if (written === false) return { fault, unset: true };

  // The new password ended every session, this one too.
  const signIn = () => client.auth.signInWithPassword({ email: user.email!, password });
  const until = Date.now() + TRY_FOR_MS;
  let { data, error } = await signIn();
  for (const wait of AGAIN_AFTER_MS) {
    if (!error || error.code === WRONG || Date.now() + wait > until) break;
    await new Promise((done) => setTimeout(done, wait));
    ({ data, error } = await signIn());
  }
  // Another password has come since, which was proven just as well; or this one never came.
  if (error?.code === WRONG) return { fault: WRONG, unset: false };
  if (error || !data.session) return written ? { saved: error?.code ?? error?.name ?? "no session" } : { fault, unset: false };
  // Nothing should be left to end. Asked all the same: who changes a password may do it because of somebody else's session.
  const { error: left } = await admin.signOut(data.session.access_token, "others");
  return left ? { saved: left.code ?? left.name } : { done: data.session };
}

/**
 * Takes the account's password away and ends every session. The random one is for the sessions, which Supabase ends with any new
 * password; the database keeps none once the mark is gone.
 */
export const noPassword = () => ({ password: `${randomBytes(32).toString("base64url")}-aA1`, app_metadata: { [PASSWORD_FOR]: null } });
