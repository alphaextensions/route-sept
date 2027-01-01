import { shuffle } from "@/lib/exam/deal";

/** Marks practice answers and orders practice items. Runs in the browser. */

/** "accents" means right except for accents or special letters: œ and æ typed as oe and ae. */
export type Mark = "right" | "accents" | "wrong";

/** One form for the apostrophes, hyphens and split accents that keyboards write in several ways. */
const sameSigns = (text: string) =>
  text.normalize("NFC").replace(/[‘’ʼ´`′]/g, "'").replace(/'\s+/g, "'").replace(/[‐‑]/g, "-");

const withoutAccents = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").replace(/œ/g, "oe").replace(/æ/g, "ae");

/** Compares two texts already in lower case and with the same signs. */
function compare(given: string, right: string): Mark {
  if (given === right) return "right";
  return withoutAccents(given) === withoutAccents(right) ? "accents" : "wrong";
}

const trimmed = (text: string) => text.replace(/^[\s«"“”]+|[\s.,;:!?…»"“”]+$/g, "");
/** Without single quotation marks, which look like apostrophes: only when there is one at each end. */
const unquoted = (text: string) => /^'([^]*)'$/.exec(text)?.[1] ?? text;
/** Without the quotation marks around an answer and the punctuation after it. */
const answerOf = (text: string) => trimmed(unquoted(trimmed(sameSigns(text).toLowerCase().replace(/–/g, "-").replace(/\s+/g, " "))));

export function checkTyped(given: string, accepted: string[]): Mark {
  const answer = answerOf(given);
  if (!answer) return "wrong";
  const marks = accepted.map((text) => compare(answer, answerOf(text)));
  return marks.find((mark) => mark === "right") ?? marks.find((mark) => mark === "accents") ?? "wrong";
}

const wordsOf = (text: string) =>
  unquoted(trimmed(sameSigns(text))).split(/[\s.,;:!?…«»“”"()—]+/).filter((word) => /[\p{L}\p{N}]/u.test(word));

/**
 * `words` are the words of the dictated text, without punctuation, each marked by what the learner typed for it.
 * A missing or extra word makes the result wrong but doesn't shift the words after it.
 */
export function checkDictation(given: string, text: string): { result: Mark; words: { word: string; ok: Mark }[] } {
  const target = wordsOf(text).flatMap((word) => word.split("–")).filter(Boolean);
  // An en dash stands between words, but some keyboards write it for the hyphen inside one.
  const typed = wordsOf(given.toLowerCase()).flatMap((word) => {
    const joined = word.replace(/–/g, "-");
    return target.some((other) => compare(joined, other.toLowerCase()) !== "wrong") ? [joined] : word.split("–").filter(Boolean);
  });
  const mark = (i: number, j: number) => compare(typed[j], target[i].toLowerCase());

  // best[i][j]: the best pairing, in order, of target[i] and typed[j] on. More pairs win, then more exact ones.
  const points = { right: 1001, accents: 1000, wrong: 0 };
  const best = Array.from({ length: target.length + 1 }, () => new Array<number>(typed.length + 1).fill(0));
  for (let i = target.length - 1; i >= 0; i--) {
    for (let j = typed.length - 1; j >= 0; j--) {
      best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], best[i + 1][j + 1] + points[mark(i, j)]);
    }
  }

  let j = 0;
  const words = target.map((word, i): { word: string; ok: Mark } => {
    while (j < typed.length && best[i][j] === best[i][j + 1]) j++;
    // Nothing is lost without this word, so it has no pair.
    if (best[i][j] === best[i + 1][j]) return { word, ok: "wrong" };
    return { word, ok: mark(i, j++) };
  });

  const complete = target.length > 0 && typed.length === target.length && words.every(({ ok }) => ok !== "wrong");
  if (!complete) return { result: "wrong", words };
  return { result: words.every(({ ok }) => ok === "right") ? "right" : "accents", words };
}

/** Numbers from 0 up to 1, always the same for the same seed (FNV-1a, then mulberry32). */
function randomFrom(seed: string) {
  let state = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) state = Math.imul(state ^ seed.charCodeAt(i), 0x01000193);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** The same order for the same seed, and never the given order when there are 3 or more different items. */
export function shuffled<T>(items: T[], seed: string): T[] {
  const result = shuffle([...items], randomFrom(seed));
  if (result.length > 2 && result.every((item, i) => item === items[i])) result.push(result.shift()!);
  return result;
}
