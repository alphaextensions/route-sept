import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { env } from "../env";
import { authFetch } from "./auth-fetch";
import { sessionCookieOptions } from "./cookie-options";
import { flagFor } from "./session-cookie";

/** A client acting as the signed-in learner. Make one per request. */
export async function createClient() {
  const store = await cookies();
  const auth = authFetch();
  return createServerClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    global: { fetch: auth.fetch },
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          auth.keep(list).forEach(({ name, value, options }) => store.set(name, value, options));
          const flag = flagFor(store.getAll());
          if (flag) store.set(flag);
        } catch {
          // Server Components can't write cookies; proxy.ts refreshes the session instead.
        }
      },
    },
  });
}
