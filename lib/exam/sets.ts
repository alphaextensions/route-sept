import { content } from "@/lib/content";
import type { Paper, SetKind } from "./types";

const items = { L: content.listening, R: content.reading };
const fullSeconds = { L: 35 * 60, R: 60 * 60 };
// The full test's time per question, rounded.
const shortSecondsPerItem = { L: 54, R: 92 };
// One A2, two B1, two B2 and one C1, none of them in the short set or on the landing page.
const levelIds = {
  L: ["l16", "l21", "l22", "l26", "l27", "l32"],
  R: ["r16", "r20", "r21", "r26", "r27", "r32"],
};

/** In file order. A short set is the questions numbered 1 to 12 ("l1" to "l12"); a level set is for the four-skill test. */
export function itemIds(paper: Paper, kind: SetKind): string[] {
  const ids = items[paper].map((item) => item.id);
  if (kind === "level") return ids.filter((id) => levelIds[paper].includes(id));
  return kind === "full" ? ids : ids.filter((id) => Number(id.slice(1)) <= 12);
}

export function durationSeconds(paper: Paper, kind: SetKind): number {
  return kind === "full" ? fullSeconds[paper] : itemIds(paper, kind).length * shortSecondsPerItem[paper];
}

/** Rounded, for telling learners. */
export const levelMinutes = (paper: Paper) => Math.round(durationSeconds(paper, "level") / 60);
