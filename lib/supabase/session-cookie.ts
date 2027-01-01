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
  if (signedIn === hadSession(cookies)) return null;
  const options = { path: "/", sameSite: "lax", maxAge: signedIn ? DAYS_400 : 0, ...cookieOptions } as const;
  return { name: FLAG, value: signedIn ? "1" : "", options };
}

/** Whether this browser had a session when it last asked. The page sees it once more after the session has ended. */
export const hadSession = (cookies: { name: string; value: string }[]) => cookies.some(({ name, value }) => name === FLAG && value !== "");

/** Finds the flag in `document.cookie`. */
export const SESSION_FLAG = /(?:^|; )signed-in=1/;
/**
 * Whether this browser seems to be signed in. It only decides which links to show, before the server is asked: every page
 * checks for itself who is there (lib/auth.ts).
 */
export const seemsSignedIn = (cookies: string) => SESSION_FLAG.test(cookies);

/** As long as Supabase lets a token last, and more than any clock is wrong, in seconds. */
const [WEEK, DAY] = [604_800, 86_400];
const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
/** The project in Supabase's own address; undefined for a local one, or one with a domain of its own. */
const project = (url: string) => URL.parse(url)?.hostname.match(/^([^.]+)\.supabase\.co$/)?.[1];

/** Whether Supabase can have made this token, by its looks alone: nobody checks the signature here. In doubt it can. */
function looksReal(token: unknown, url: string, now: number): boolean {
  try {
    const parts = String(token).split(".");
    const { iss, sub, iat, exp } = JSON.parse(Buffer.from(parts[1], "base64url").toString());
    const [own, its] = [project(url), project(iss)];
    return (
      parts.length === 3 && parts.every(Boolean) && iss.endsWith("/auth/v1") && (!own || !its || own === its) &&
      UUID.test(sub) && exp > iat && exp - iat <= WEEK && iat < now + DAY && iat > now - DAYS_400 - DAY
    );
  } catch {
    return false;
  }
}

/**
 * The cookies of a session that has run out and that Supabase never made, as far as one can see. To ask Supabase to renew one
 * would count towards a limit that all learners share, and anyone can send such a cookie with every request. Someone who knows how
 * a token looks can still make one up that passes; the limit itself is in the hosted settings (README.md).
 * `url`: the project's, which also names the cookie.
 */
export function madeUp(cookies: { name: string; value: string }[], url: string, now = Date.now()): string[] {
  const key = `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
  const valueOf = (name: string) => cookies.find((cookie) => cookie.name === name)?.value;
  let text = valueOf(key) ?? "";
  for (let i = 0, piece; !valueOf(key) && (piece = valueOf(`${key}.${i}`)); i++) text += piece;
  try {
    const session = JSON.parse(text.startsWith("base64-") ? Buffer.from(text.slice(7), "base64url").toString() : text);
    // As the auth client decides it: only then does it ask for a renewal.
    if (!session?.expires_at || !(session.expires_at * 1000 - now < 90_000)) return [];
    if (String(session.refresh_token).length >= 10 && looksReal(session.access_token, url, now / 1000)) return [];
  } catch {
    return []; // to the auth client this is no session either
  }
  return cookies.map(({ name }) => name).filter((name) => name === key || (name.startsWith(`${key}.`) && /^\d+$/.test(name.slice(key.length + 1))));
}
