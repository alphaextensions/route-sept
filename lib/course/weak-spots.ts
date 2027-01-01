import { THIRDS } from "./mocks";

// The learner's own mistakes in the listening and reading papers of the mock exams, and the short drills made from them.

/** How a mistake went in the drills. It counts one answer a day, the first one, as the page shows the right one after it. */
export type DrillMark = {
  /** The day of the last answer that counted, YYYY-MM-DD. */
  day: string;
  /** On how many such days in a row it was right. */
  right: number;
};
/** Right on so many different days, a mistake leaves the list. */
export const TIMES_RIGHT = 2;
export const DRILL_LENGTH = 10;

export type DrillSkill = "listening" | "reading";
export type Mistake = {
  paper: string;
  step: string;
  /** The question's place in its paper, from 0. */
  place: number;
  skill: DrillSkill;
  third: 0 | 1 | 2;
  kind: KindId;
  /** When the paper ended. */
  at: string;
  mark: DrillMark | null;
};

/** What the learner hears or reads. The papers name some sixty kinds of documents, too many to practise one by one. */
export const KINDS = {
  one: "One person speaking",
  several: "Conversations",
  practical: "Signs, notices and forms",
  messages: "Messages and letters",
  stories: "Stories and personal accounts",
  opinions: "Opinions and essays",
  official: "Reports and official texts",
  articles: "Articles and news",
} as const;
export type KindId = keyof typeof KINDS;

/** In this order: "Letter to the editor" is an opinion and no letter, and "Message from a building manager" is no notice. */
const WORDS: [KindId, RegExp][] = [
  ["opinions", /opinion|editorial|essay|debate|column|letter to/i],
  ["messages", /message|email|letter|postcard|\b(note|post)\b/i],
  ["stories", /account|story|narrative|novel|portrait/i],
  ["articles", /news|article|interview|review/i],
  ["official", /official|report|research|decision|press release/i],
  ["practical", /notice|label|rules|recipe|flyer|poster|procedure|\b(sign|form|ad|list|slip|information)\b/i],
];

type Question = { type: string; kind?: string; script?: { voice?: string }[] };
/** The group of a text by the name of its document, or null when no word of it is known. Add the word above then: a test reads every paper. */
export const familyOf = (kind: string): KindId | null => WORDS.find(([, words]) => words.test(kind))?.[0] ?? null;
/** A recording's file doesn't name its kind, but its voices do: one person, or several. */
export function kindOf({ type, kind = "", script = [] }: Question): KindId {
  if (type === "listen") return new Set(script.map(({ voice }) => voice)).size > 1 ? "several" : "one";
  return familyOf(kind) ?? "articles";
}

const isCleared = ({ mark }: Mistake) => (mark?.right ?? 0) >= TIMES_RIGHT;
/** Answered on this day already, it comes back on another one. */
const isReady = ({ mark }: Mistake, day: string) => mark?.day !== day;

/** The mark after an answer. A second answer on the same day changes nothing, and a wrong one starts the count again. */
export function markAfter(mark: DrillMark | null, right: boolean, day: string): DrillMark {
  if (mark?.day === day) return mark;
  return { day, right: right ? (mark?.right ?? 0) + 1 : 0 };
}

export type DrillGroup = {
  /** As in the address of its drill: "reading-messages", "listening-third-2". */
  id: string;
  skill: DrillSkill;
  by: "third" | "kind";
  name: string;
  /** To practise now. */
  ready: number;
  /** Answered today, so they come back on another day. */
  later: number;
};
const thirdId = ({ skill, third }: Mistake) => `${skill}-third-${third + 1}`;
const kindId = ({ skill, kind }: Mistake) => `${skill}-${kind}`;

/** Every group with a mistake left in it: of each skill, its thirds from easier to harder, then its kinds of documents. */
export function groupsOf(mistakes: Mistake[], day: string): DrillGroup[] {
  const left = mistakes.filter((mistake) => !isCleared(mistake));
  return (["listening", "reading"] as const).flatMap((skill) => {
    const thirds = THIRDS.map((name, i) => ({ id: `${skill}-third-${i + 1}`, by: "third" as const, name }));
    const kinds = Object.entries(KINDS).map(([kind, name]) => ({ id: `${skill}-${kind}`, by: "kind" as const, name }));
    return [...thirds, ...kinds].flatMap(({ id, by, name }) => {
      const own = left.filter((mistake) => thirdId(mistake) === id || kindId(mistake) === id);
      const ready = own.filter((mistake) => isReady(mistake, day)).length;
      return own.length ? [{ id, skill, by, name, ready, later: own.length - ready }] : [];
    });
  });
}

/** Up to ten questions of one group, the oldest mistakes first, then in the order of their paper. */
export const drillOf = (mistakes: Mistake[], group: string, day: string): Mistake[] =>
  mistakes
    .filter((mistake) => (thirdId(mistake) === group || kindId(mistake) === group) && !isCleared(mistake) && isReady(mistake, day))
    .sort((one, two) => Date.parse(one.at) - Date.parse(two.at) || one.paper.localeCompare(two.paper) || one.place - two.place)
    .slice(0, DRILL_LENGTH);

/** How many mistakes are left, those ready to practise, and how many were put right for good. */
export function countsOf(mistakes: Mistake[], day: string) {
  const left = mistakes.filter((mistake) => !isCleared(mistake));
  return { left: left.length, ready: left.filter((mistake) => isReady(mistake, day)).length, cleared: mistakes.length - left.length };
}

/** What an address names, or null when there is no such group. */
export function groupNamed(id: string): Pick<DrillGroup, "skill" | "by" | "name"> | null {
  const [, skill, rest] = /^(listening|reading)-(.+)$/.exec(id) ?? [];
  if (!skill) return null;
  const third = THIRDS.findIndex((_, i) => rest === `third-${i + 1}`);
  if (third >= 0) return { skill: skill as DrillSkill, by: "third", name: THIRDS[third] };
  return Object.hasOwn(KINDS, rest) ? { skill: skill as DrillSkill, by: "kind", name: KINDS[rest as KindId] } : null;
}

export const mistakesText = (count: number) => (count === 1 ? "1 mistake" : `${count} mistakes`);
