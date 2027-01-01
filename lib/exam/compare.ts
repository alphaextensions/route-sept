import { countWords } from "./words";
import { needsParagraphs, writingTips, type WritingTip } from "./writing-tips";

/** What the checks find in one text and not in the other. They only count and look for shapes, so none of it says which text is better. */
export type Comparison = {
  /** Found in the earlier text only, as it was there. */
  fixed: WritingTip[];
  /** Found in both, as it is now. */
  remaining: WritingTip[];
  /** Found in the later text only. */
  added: WritingTip[];
  words: { before: number; after: number };
};

type Item = { key: string; tip: WritingTip };

/** A tip by what it is about, wherever that stands in the text. One with several places is several: each can be mended by itself. */
function itemsOf(tip: WritingTip): Item[] {
  switch (tip.kind) {
    case "length":
      return [{ key: tip.words < tip.min ? "short" : "long", tip }];
    case "repeated":
      return [{ key: `repeated ${tip.word}`, tip }];
    case "grammar":
      // Its place is only the first of the words that don't go together.
      if (tip.rule === "address") return [{ key: tip.rule, tip }];
      return tip.found.map((place) => ({ key: `${tip.rule} ${place.toLowerCase()}`, tip: { ...tip, found: [place] } }));
    case "elision":
    case "accents":
      return tip.found.map((place) => ({ key: `${tip.kind} ${place.toLowerCase()}`, tip: { ...tip, found: [place] } }));
    default:
      return [{ key: tip.kind, tip }];
  }
}

/** The places of one rule in one tip again. They stand next to each other. */
function joined(items: Item[]): WritingTip[] {
  const tips: WritingTip[] = [];
  for (const { tip } of items) {
    const last = tips.at(-1);
    const same = last && "found" in last && "found" in tip && last.kind === tip.kind && (last.kind !== "grammar" || tip.kind !== "grammar" || last.rule === tip.rule);
    if (same) tips[tips.length - 1] = { ...last, found: [...last.found, ...tip.found] };
    else tips.push(tip);
  }
  return tips;
}

/** Runs the same checks on two versions of a text. Neither is empty. */
export function compareVersions(before: string, after: string, task: { minWords: number; maxWords: number; message: boolean }): Comparison {
  const [then, now] = [before, after].map((text) => writingTips(text, task, true).flatMap(itemsOf));
  const [had, has] = [then, now].map((items) => new Set(items.map(({ key }) => key)));
  const words = { before: countWords(before), after: countWords(after) };
  return {
    // A text that got too short for the check of paragraphs has not mended them.
    fixed: joined(then.filter(({ key }) => !has.has(key) && (key !== "paragraphs" || needsParagraphs(words.after, task.maxWords)))),
    remaining: joined(now.filter(({ key }) => had.has(key))),
    added: joined(now.filter(({ key }) => !had.has(key))),
    words,
  };
}
