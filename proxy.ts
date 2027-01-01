import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { KNOWN, STAFF } from "@/lib/addresses";
import { isStaff } from "@/lib/admin/staff";
import { contentPolicy, NONCE_HEADER } from "@/lib/content-policy";
import { env } from "@/lib/env";
import { logFault } from "@/lib/log";
import { PATH_HEADER } from "@/lib/next-path";
import { authFetch } from "@/lib/supabase/auth-fetch";
import { sessionCookieOptions } from "@/lib/supabase/cookie-options";
import { flagFor, madeUp } from "@/lib/supabase/session-cookie";

type Renewed = { cookies: Parameters<NextResponse["cookies"]["set"]>[]; headers: [name: string, value: string][] };

/** Nothing is here: it gets the "not found" page. */
const NOWHERE = "/not-here";

/**
 * Refreshes an expiring session, which pages can't do themselves, tells them their own address, and says which scripts may run. For anyone who isn't
 * staff, the staff pages are addresses that don't exist, whatever kind of request it is.
 */
export async function proxy(request: NextRequest) {
  const renewed: Renewed = { cookies: [], headers: [] };
  // Before anything asks for its renewal, here or on the page.
  for (const name of madeUp(request.cookies.getAll(), env("NEXT_PUBLIC_SUPABASE_URL"))) {
    request.cookies.delete(name);
    renewed.cookies.push([name, "", { ...sessionCookieOptions, path: "/", maxAge: 0 }]);
  }
  const auth = authFetch();
  const supabase = createServerClient(
    env("NEXT_PUBLIC_SUPABASE_URL"),
    env("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    {
      global: { fetch: auth.fetch },
      cookieOptions: sessionCookieOptions,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (all, cacheHeaders) => {
          const list = auth.keep(all);
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          renewed.cookies.push(...list.map(({ name, value, options }): [string, string, typeof options] => [name, value, options]));
          renewed.headers.push(...Object.entries(cacheHeaders));
        },
      },
    },
  );
  // This only renews a session that is about to run out. It proves nothing about who is signed in: pages
  // and API routes ask the auth server themselves (lib/auth.ts), so asking here too would double every check.
  await supabase.auth.getSession();
  const flag = flagFor(request.cookies.getAll());
  if (flag) renewed.cookies.push([flag.name, flag.value, flag.options]);

  const { pathname } = request.nextUrl;
  const [first] = pathname.split("/")[1].split("."); // "/learn.rsc" is a way to ask for "/learn"
  const known = KNOWN.has(first) || first.startsWith("__next");
  // Asked for every unknown address, or the time that the answer takes would tell which one is the staff's.
  const staff = !known && (await isStaffHere(supabase));
  const exists = known || (staff && first === STAFF);

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = contentPolicy(nonce);
  const headers = new Headers(request.headers);
  // Next.js reads the nonce from the policy and puts it on its own scripts; the layout needs it for ours.
  headers.set("Content-Security-Policy", policy);
  headers.set(NONCE_HEADER, nonce);
  headers.set(PATH_HEADER, pathname + request.nextUrl.search);
  const response = exists
    ? NextResponse.next({ request: { headers } })
    : NextResponse.rewrite(new URL(NOWHERE, request.url), { request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  renewed.cookies.forEach((cookie) => response.cookies.set(...cookie));
  renewed.headers.forEach(([name, value]) => response.headers.set(name, value));
  return response;
}

/** Asks the auth server and the database, as the pages do again. When there is no answer the pages stay hidden: an error would give them away. */
async function isStaffHere(supabase: SupabaseClient): Promise<boolean> {
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error && !(error.status && error.status >= 400 && error.status < 500 && error.status !== 429)) logFault("Couldn't check who is staff:", error);
    return !!data.user?.email && (await isStaff(data.user.id));
  } catch (error) {
    logFault("Couldn't check who is staff:", error);
    return false;
  }
}

export const config = {
  // _vercel/ belongs to the host.
  matcher: ["/((?!_vercel/|_next/static|_next/image|audio/|favicon.ico).*)"],
};
