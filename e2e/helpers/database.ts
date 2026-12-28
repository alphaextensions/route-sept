import { execFileSync } from "node:child_process";

/** Makes an attempt older, as if it had been started this many seconds earlier. */
export function shiftBack(id: string, seconds: number): void {
  const sql = "update attempts set started_at = started_at - :'by'::interval, deadline_at = deadline_at - :'by'::interval where id = :'id';";
  execFileSync(
    "docker",
    [
      ..."exec -i supabase_db_route-sept psql -X -q -U postgres -v ON_ERROR_STOP=1".split(" "),
      "-v", `id=${id}`, "-v", `by=${seconds} seconds`,
    ],
    { input: sql },
  );
}
