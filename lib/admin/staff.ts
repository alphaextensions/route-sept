import "server-only";
import { notFound } from "next/navigation";
import { databaseFault } from "@/lib/attempts/database";
import { verifiedUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function isStaff(userId: string): Promise<boolean> {
  const { data, error } = await createAdminClient().from("staff").select("user_id").eq("user_id", userId).maybeSingle();
  if (error) throw databaseFault(error);
  return data !== null;
}

/** For every staff page and every staff action. Anyone else, signed in or not, is told that there is no such page. */
export async function requireStaff(): Promise<{ id: string; email: string }> {
  const user = await verifiedUser();
  if (!user?.email || !(await isStaff(user.id))) notFound();
  return { id: user.id, email: user.email };
}

/** Records what a staff member did, and to whom. `detail` stays after the account is deleted: no emails or learner text in it. */
export async function audit(
  staffId: string,
  action: string,
  targetUser: string | null,
  detail: Record<string, unknown> = {},
): Promise<void> {
  const { error } = await createAdminClient()
    .from("admin_audit")
    .insert({ staff_id: staffId, action, target_user: targetUser, detail });
  if (error) throw databaseFault(error);
}
