/** The cookies that hold a session, whole or in pieces. An emptied one is no session. */
export const SESSION_COOKIE = /(?:^|; )sb-[^=;]*-auth-token(?:\.\d+)?=[^;]/;

/**
 * Whether this browser seems to be signed in. It only decides which links to show, before the server is asked: every page
 * checks for itself who is there (lib/auth.ts).
 */
export const hasSessionCookie = (cookies: string) => SESSION_COOKIE.test(cookies);
