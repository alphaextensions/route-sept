import "server-only";
import { createClient } from "@supabase/supabase-js";

/** A client with the service key. It skips row level security, so every query must filter by user. */
export function createAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
