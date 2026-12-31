/** Marks practice answers and orders practice items. Runs in the browser. */

/** One form for what a keyboard may write in several ways: split accents, capitals, curly apostrophes, spaces. */
const plain = (text: string) =>
  text.normalize("NFC").toLowerCase().replace(/[‘’ʼ]/g, "'").replace(/\s+/g, " ").trim();

const withoutFinalPunctuation = (text: string) => text.replace(/[\s.,;:!?…»]+$/, "");

const withoutAccents = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").replace(/œ/g, "oe").replace(/æ/g, "ae");

/** "accents" when the answer is right except for its accents. */
export function checkTyped(given: string, accepted: string[]): "right" | "accents" | "wrong" {
  const answer = withoutFinalPunctuation(plain(given));
  const right = accepted.map((text) => withoutFinalPunctuation(plain(text)));
  if (right.includes(answer)) return "right";
  return right.map(withoutAccents).includes(withoutAccents(answer)) ? "accents" : "wrong";
}

const wordsOf = (text: string) =>
  text.normalize("NFC").split(/[\s.,;:!?…«»“”"()–—]+/).filter((word) => /[\p{L}\p{N}]/u.test(word));

/**
 * `words` are the words of the dictated text, without punctuation, each found or not in what the learner typed.
 * A missing or extra word doesn't shift the ones after it. A word without its accent is not ok.
 */
export function checkDictation(given: string, text: string): { right: boolean; words: { word: string; ok: boolean }[] } {
  const target = wordsOf(text);
  const typed = wordsOf(given).map(plain);
  const same = (i: number, j: number) => plain(target[i]) === typed[j];

  // most[i][j]: the most words that can be matched, in order, from target[i] and typed[j] on.
  const most = Array.from({ length: target.length + 1 }, () => new Array<number>(typed.length + 1).fill(0));
  for (let i = target.length - 1; i >= 0; i--) {
    for (let j = typed.length - 1; j >= 0; j--) {
      most[i][j] = same(i, j) ? most[i + 1][j + 1] + 1 : Math.max(most[i + 1][j], most[i][j + 1]);
    }
  }

  let j = 0;
  const words = target.map((word, i) => {
    while (j < typed.length && !same(i, j) && most[i][j + 1] === most[i][j]) j++;
    const ok = j < typed.length && same(i, j);
    if (ok) j++;
    return { word, ok };
  });
  return { right: typed.length === target.length && words.every(({ ok }) => ok), words };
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
  const random = randomFrom(seed);
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  if (result.length > 2 && result.every((item, i) => item === items[i])) result.push(result.shift()!);
  return result;
}
