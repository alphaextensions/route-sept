import { safeNext } from "./next-path";

/** Where a password is chosen or changed (app/account/password). */
export const PASSWORD_PATH = "/account/password";

/**
 * The page that asks for a password and then goes on to `next`. `weak`: the one chosen at sign-up can't be used, so say why.
 * `ended`: the other devices were signed out, so say so. `removed`: an old password was taken away, so say so. When `next` is that page already, as after "Forgot your password?", it stays one page.
 */
export function choosePath(next: string, { weak, ended, removed }: { weak?: boolean; ended?: boolean; removed?: boolean } = {}): string {
  const url = new URL(next, "http://internal.invalid");
  const query = new URLSearchParams(url.pathname === PASSWORD_PATH ? url.search : { next });
  if (weak) query.set("weak", "1");
  if (ended) query.set("ended", "1");
  if (removed) query.set("removed", "1");
  const text = query.toString();
  return PASSWORD_PATH + (text && `?${text}`);
}

/** What `choosePath` put in its `next`; null when there is none, as from the account page. */
export const nextAfterPassword = (next: unknown): string | null => (typeof next === "string" ? safeNext(next) : null);

/** The sign-in page, which says that the new password is saved but couldn't sign in yet. */
export const savedPath = (next: string) => `/sign-in?saved=1&next=${encodeURIComponent(next)}`;

/**
 * Where the link of a sign-up leads: to that page too, unless the password chosen at sign-up is set on the way. `id` names this one
 * sign-up, so that no other link uses the password that waits for it.
 */
export const signUpPath = (next: string, id: string) => `${choosePath(next)}&sign-up=${id}`;
/** What `signUpPath` was given, or null for any other address. */
export function signUpIn(path: string): { next: string; id: string } | null {
  const { pathname, searchParams } = new URL(path, "http://internal.invalid");
  const id = searchParams.get("sign-up");
  return pathname === PASSWORD_PATH && id ? { next: safeNext(searchParams.get("next")), id } : null;
}
