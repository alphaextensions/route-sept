import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "../env";
import { authFetch } from "./auth-fetch";

/** A client with the service key. It skips row level security, so every query must filter by user. */
export function createAdminClient() {
  return createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: authFetch().fetch },
  });
}
