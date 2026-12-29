import { content } from "@/lib/content";
import type { Paper, SetKind } from "./types";

const items = { L: content.listening, R: content.reading };
const fullSeconds = { L: 35 * 60, R: 60 * 60 };
// The full test's time per question, rounded.
const shortSecondsPerItem = { L: 54, R: 92 };

/** In file order. A short set is the questions numbered 1 to 12 ("l1" to "l12"). */
export function itemIds(paper: Paper, kind: SetKind): string[] {
  const ids = items[paper].map((item) => item.id);
  return kind === "full" ? ids : ids.filter((id) => Number(id.slice(1)) <= 12);
}

export function durationSeconds(paper: Paper, kind: SetKind): number {
  return kind === "full" ? fullSeconds[paper] : itemIds(paper, kind).length * shortSecondsPerItem[paper];
}
