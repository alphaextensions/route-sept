import type { Check } from "@/lib/checks/types";
import type { ModuleRow } from "./overview";

/** The skills that the initial test gives a level for. Writing and speaking get tips only, so they can't be compared. */
export type FocusSkill = "listening" | "reading";

/** The skill that came out lower in the initial test. Null without a finished test, or when the two came out level. */
export function focusSkill(check: Pick<Check, "listening" | "reading"> | null): FocusSkill | null {
  if (check?.listening.right == null || check.reading.right == null) return null;
  const difference = check.listening.right - check.reading.right;
  return difference === 0 ? null : difference < 0 ? "listening" : "reading";
}

/** "module 3", "modules 3, 10 and 15". */
export function modulesText(numbers: number[]): string {
  if (numbers.length === 1) return `module ${numbers[0]}`;
  return `modules ${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`;
}

export type ModuleOutline = Pick<ModuleRow, "id" | "title" | "skill">;
/** The modules that teach a skill, with their numbers in the course. */
export const modulesFor = <T extends ModuleOutline>(modules: T[], skill: FocusSkill): (T & { number: number })[] =>
  modules.map((module, i) => ({ ...module, number: i + 1 })).filter((module) => module.skill === skill);
