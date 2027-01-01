import { safeNext } from "./next-path";

/** Where a password is chosen or changed (app/account/password). */
export const PASSWORD_PATH = "/account/password";

/**
 * The page that asks for a password and then goes on to `next`. `weak`: the one chosen at sign-up can't be used, so say why.
 * `ended`: the other devices were signed out, so say so. When `next` is that page already, as after "Forgot your password?", it stays one page.
 */
export function choosePath(next: string, { weak, ended }: { weak?: boolean; ended?: boolean } = {}): string {
  const url = new URL(next, "http://internal.invalid");
  const query = new URLSearchParams(url.pathname === PASSWORD_PATH ? url.search : { next });
  if (weak) query.set("weak", "1");
  if (ended) query.set("ended", "1");
  const text = query.toString();
  return PASSWORD_PATH + (text && `?${text}`);
}

/** What `choosePath` put in its `next`; null when there is none, as from the account page. */
export const nextAfterPassword = (next: unknown): string | null => (typeof next === "string" ? safeNext(next) : null);
