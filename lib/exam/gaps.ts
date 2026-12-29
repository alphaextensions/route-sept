import type { Level } from "./types";

/** What the questions of a listening test ask for, from easy to hard. */
const bands = [
  {
    name: "Everyday talk",
    levels: ["A1", "A2"],
    range: "A1 to A2",
    advice: "Catch the facts first: who, where, when and how much.",
  },
  {
    name: "Familiar topics",
    levels: ["B1"],
    range: "B1",
    advice: "Listen for the reason or the request. It often comes late, after words such as « mais » or « en revanche ».",
  },
  {
    name: "News and opinions",
    levels: ["B2"],
    range: "B2",
    advice: "Separate what the speaker thinks from the ideas they mention and reject.",
  },
  {
    name: "Implied meaning",
    levels: ["C1", "C2"],
    range: "C1 to C2",
    advice: "Listen for what is meant but not said: irony, doubt, and points the speaker gives way on.",
  },
] satisfies { name: string; levels: Level[]; range: string; advice: string }[];

export type Band = { name: string; range: string; advice: string; right: number; total: number; missed: number[] };

/** The result by kind of listening. `missed` holds question numbers, from 1. */
export function byBand(review: { level: Level; chosen: number | null; right: number }[]): Band[] {
  return bands.flatMap(({ levels, ...band }) => {
    const asked = review.flatMap((item, i) => ((levels as Level[]).includes(item.level) ? [{ ...item, number: i + 1 }] : []));
    if (!asked.length) return [];
    const missed = asked.filter(({ chosen, right }) => chosen !== right).map(({ number }) => number);
    return [{ ...band, right: asked.length - missed.length, total: asked.length, missed }];
  });
}

/** The easiest kind with more than a third missed, because harder ones build on it. Failing that, the easiest with a miss. */
export function firstGap(result: Band[]): Band | undefined {
  return result.find(({ missed, total }) => missed.length * 3 > total) ?? result.find(({ missed }) => missed.length > 0);
}
