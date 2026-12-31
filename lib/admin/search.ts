import "server-only";
import { cookies } from "next/headers";
import { cookieOptions } from "@/lib/supabase/cookie-options";
import { SEARCH_COOKIE, SEARCH_PATH, SEARCH_SECONDS } from "./settings";

// What staff searched for is in a cookie: in the address, an email would end up in the browser's history and in server logs.

export async function keepSearch(search: string): Promise<void> {
  (await cookies()).set(SEARCH_COOKIE, search, { path: SEARCH_PATH, httpOnly: true, sameSite: "strict", maxAge: SEARCH_SECONDS, ...cookieOptions });
}
/** Also when someone signs out, so that the next person at this computer doesn't see it. */
export async function forgetSearch(): Promise<void> {
  (await cookies()).delete({ name: SEARCH_COOKIE, path: SEARCH_PATH });
}
