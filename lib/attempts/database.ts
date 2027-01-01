import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { AttemptError, ServerFault } from "./errors";

/** Keeps only the code: the database's own message can quote a learner's answers. */
export const databaseFault = ({ code }: { code: string }) => new ServerFault(code || "NO_ANSWER");

/** Runs a database function. */
export async function call(name: string, args: Record<string, unknown>) {
  const { data, error } = await createAdminClient().rpc(name, args);
  if (error) throw databaseFault(error);
  return data;
}

export function refuseUnlessOk(outcome: "ok" | "finished" | "missing") {
  if (outcome === "missing") throw new AttemptError("NOT_FOUND");
  if (outcome === "finished") throw new AttemptError("ALREADY_FINISHED");
}
