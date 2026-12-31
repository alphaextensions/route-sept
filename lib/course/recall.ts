import { checkTyped, type Mark } from "./answers";

/** Without punctuation, which says nothing about whether a phrase was recalled. One inside a number stays. */
const wordsOnly = (text: string) => text.replace(/(?<!\d)[.,;:!?…«»“”"()]+|[.,;:!?…«»“”"()]+(?!\d)/g, " ");

/** Marks a whole phrase typed from memory. */
export const checkPhrase = (given: string, phrase: string): Mark => checkTyped(wordsOnly(given), [wordsOnly(phrase)]);
