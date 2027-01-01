import { checkTyped, type Mark } from "./answers";

/** Without punctuation, which says nothing about whether a phrase was recalled. One inside a number stays. */
const wordsOnly = (text: string) => text.replace(/(?<!\d)[.,;:!?…«»“”"()]+|[.,;:!?…«»“”"()]+(?!\d)/g, " ");

const ORDER: Mark[] = ["right", "accents", "wrong"];
/**
 * Marks a whole phrase typed from memory. `also`: other forms that are as right, such as the feminine. `form` is the one that the
 * learner's text comes closest to, so a missing accent is shown in their own words.
 */
export function checkPhrase(given: string, phrase: string, also: string[] = []): { mark: Mark; form: string } {
  const all = [phrase, ...also].map((form) => ({ mark: checkTyped(wordsOnly(given), [wordsOnly(form)]), form }));
  return all.reduce((best, other) => (ORDER.indexOf(other.mark) < ORDER.indexOf(best.mark) ? other : best));
}
