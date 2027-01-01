import "server-only";
import { cookies } from "next/headers";
import { verifiedUser } from "@/lib/auth";
import { logFault } from "@/lib/log";
import { cookieOptions } from "@/lib/supabase/cookie-options";
import { SEARCH_COOKIE, SEARCH_PATH, SEARCH_SECONDS } from "./settings";
import { isStaff } from "./staff";

// What staff searched for is in a cookie: in the address, an email would end up in the browser's history and in server logs.

export async function keepSearch(search: string): Promise<void> {
  (await cookies()).set(SEARCH_COOKIE, search, { path: SEARCH_PATH, httpOnly: true, sameSite: "strict", maxAge: SEARCH_SECONDS, ...cookieOptions });
}
/** Also when staff sign out, so that the next person at this computer doesn't see it. For staff only: the answer names the cookie and its path. */
export async function forgetSearch(): Promise<void> {
  (await cookies()).delete({ name: SEARCH_COOKIE, path: SEARCH_PATH });
}

const LONGEST_WAIT_MS = 2_000;

/**
 * Whether there may be a search to forget: ask before the session or the account ends. It never throws and never takes long,
 * because a database that is down or stalls is no reason to stay signed in. The search is then left to run out.
 */
export async function maySearch(userId?: string): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error("No answer in time"), { code: "timeout" })), LONGEST_WAIT_MS);
  });
  const check = async () => {
    const id = userId ?? (await verifiedUser())?.id;
    return !!id && (await isStaff(id));
  };
  try {
    return await Promise.race([check(), tooLong]);
  } catch (error) {
    logFault("Couldn't check who is staff:", error);
    return false;
  } finally {
    clearTimeout(timer);
  }
}
