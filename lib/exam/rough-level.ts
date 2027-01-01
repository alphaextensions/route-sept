import type { Paper } from "./types";

export type Band = "below-5" | "5-6" | "7-up";

/** From the number right out of 6. The bands are wide because 6 questions can't measure finely. */
export function roughBand(right: number): Band {
  if (right <= 2) return "below-5";
  return right <= 4 ? "5-6" : "7-up";
}

export const bandText: Record<Band, string> = {
  "below-5": "Below NCLC 5",
  "5-6": "About NCLC 5 to 6",
  "7-up": "About NCLC 7 or above",
};

export function nextSkill(right: { L: number; R: number }): Paper {
  return right.R < right.L ? "R" : "L";
}
