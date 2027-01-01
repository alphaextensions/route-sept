import "server-only";
import { databaseFault } from "@/lib/attempts/database";

/** The database gives at most this many rows at once. */
const PAGE = 1_000;
type Answer<Row> = { data: Row[]; error: null } | { data: null; error: { code: string } };

/** All the rows of a query, however many. `page` asks for those between two places, in an order that never changes. */
export async function everyRow<Row>(page: (from: number, to: number) => PromiseLike<Answer<Row>>): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw databaseFault(error);
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}
