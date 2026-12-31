import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { PATH_HEADER, safeNext } from "./next-path";
import { createClient } from "./supabase/server";

/** The signed-in user as confirmed by the auth server; a cookie alone is not trusted. Asked once for each page view. */
export const verifiedUser = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  // A 4xx means there is no session, or not a good one. Anything else (no answer, a server
  // fault, a rate limit) means we couldn't find out, which must not look like signed out.
  if (error && !(error.status && error.status >= 400 && error.status < 500 && error.status !== 429)) {
    throw Object.assign(new Error("Couldn't check who is signed in"), { code: error.code ?? error.status ?? error.name });
  }
  return data.user;
});

/** For pages: sends signed-out visitors to sign in, then back to the page they asked for. */
export async function requireUser(): Promise<{ id: string; email: string }> {
  const user = await verifiedUser();
  if (!user?.email) {
    const next = safeNext((await headers()).get(PATH_HEADER));
    redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  }
  return { id: user.id, email: user.email };
}

/** For API routes: null when signed out, so the route can answer 401. */
export async function apiUser(): Promise<{ id: string } | null> {
  const user = await verifiedUser();
  return user ? { id: user.id } : null;
}
