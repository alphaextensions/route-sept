import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { PATH_HEADER } from "@/lib/next-path";
import { cookieOptions } from "@/lib/supabase/cookie-options";

/** Refreshes an expiring session, which pages can't do themselves, and tells them their own address. */
export async function proxy(request: NextRequest) {
  const next = () => {
    const headers = new Headers(request.headers);
    headers.set(PATH_HEADER, request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.next({ request: { headers } });
  };
  let response = next();

  const supabase = createServerClient(
    env("NEXT_PUBLIC_SUPABASE_URL"),
    env("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    {
      cookieOptions,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list, cacheHeaders) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = next();
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(cacheHeaders).forEach(([name, value]) => response.headers.set(name, value));
        },
      },
    },
  );
  // This only renews a session that is about to run out. It proves nothing about who is signed in: pages
  // and API routes ask the auth server themselves (lib/auth.ts), so asking here too would double every check.
  await supabase.auth.getSession();

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|audio/|favicon.ico).*)"],
};
