import { cookieOptions } from "./cookie-options";

/** The cookies that hold a session, whole or in pieces. An emptied one is no session. */
const holdsSession = ({ name, value }: { name: string; value: string }) => /^sb-.*-auth-token(?:\.\d+)?$/.test(name) && value !== "";
export const hasSession = (cookies: { name: string; value: string }[]) => cookies.some(holdsSession);

/** Pages can't read the session, so this cookie says that there is one. */
const FLAG = "signed-in";
const DAYS_400 = 400 * 24 * 60 * 60; // as long as the session's own cookies

/** The flag as it must be set for these cookies, or null when it is right already. */
export function flagFor(cookies: { name: string; value: string }[]) {
  const signedIn = hasSession(cookies);
  if (signedIn === cookies.some(({ name, value }) => name === FLAG && value !== "")) return null;
  const options = { path: "/", sameSite: "lax", maxAge: signedIn ? DAYS_400 : 0, ...cookieOptions } as const;
  return { name: FLAG, value: signedIn ? "1" : "", options };
}

/** Finds the flag in `document.cookie`. */
export const SESSION_FLAG = /(?:^|; )signed-in=1/;
/**
 * Whether this browser seems to be signed in. It only decides which links to show, before the server is asked: every page
 * checks for itself who is there (lib/auth.ts).
 */
export const seemsSignedIn = (cookies: string) => SESSION_FLAG.test(cookies);
