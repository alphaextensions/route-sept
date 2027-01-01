// Also run by plain Node, for scripts/glossary-coverage.ts: no imports of values here.
import type { Glossary } from "../content/glossary/schema.ts";

export type Meaning = { lemma: string; pos: string; en: string };
/** What each written form can mean, by its key. */
export type Lookup = Map<string, Meaning[]>;
/** A piece of a text. With a `key` it is a word, whole as it is looked up; the rest is what stands between words. */
export type Piece = { text: string; key?: string };

/** How a form is written in the glossary: small letters, straight apostrophes. */
export const keyOf = (word: string) => word.normalize("NFC").toLowerCase().replaceAll("’", "'");

/** A form that two words share, such as "suis", keeps both. */
export function lookupOf(glossary: Glossary): Lookup {
  const lookup: Lookup = new Map();
  for (const [lemma, senses] of Object.entries(glossary)) {
    for (const { pos, en, forms } of senses) {
      for (const form of new Set([lemma, ...forms])) {
        const meanings = lookup.get(form) ?? [];
        meanings.push({ lemma, pos, en });
        lookup.set(form, meanings);
      }
    }
  }
  return lookup;
}

/** Letters, with the apostrophes and hyphens that join them: "l'appartement", "a-t-il", "aujourd'hui". */
const JOINED = /(?<![\p{L}\p{N}])\p{L}[\p{L}\p{M}]*(?:['’-]\p{L}[\p{L}\p{M}]*)*['’]?/gu;

/** People in our texts whose first name is a word too. With a capital it is the name: "Claire Aubin" isn't clear. */
const NAMES = new Set(["Claire", "Pierre", "Rose"]);

/**
 * Cuts a French text into words and what stands between them. Nothing is lost: the pieces joined again are the text.
 * Joined words stay whole when the glossary has them so ("peut-être"), and come apart when not ("l'" + "appartement").
 */
export function piecesOf(text: string, known: (key: string) => boolean): Piece[] {
  const pieces: Piece[] = [];
  let end = 0;
  for (const match of text.matchAll(JOINED)) {
    if (match.index > end) pieces.push({ text: text.slice(end, match.index) });
    end = match.index + match[0].length;
    // An apostrophe belongs to the word before it, a hyphen to neither.
    const parts = match[0].match(/[\p{L}\p{M}]+['’]?|-/gu)!;
    for (let from = 0; from < parts.length; ) {
      let to = parts.length;
      while (to > from + 1 && !known(keyOf(parts.slice(from, to).join("")))) to--;
      const word = parts.slice(from, to).join("");
      pieces.push(word === "-" || NAMES.has(word) ? { text: word } : { text: word, key: keyOf(word) });
      from = to;
    }
  }
  if (end < text.length) pieces.push({ text: text.slice(end) });
  return pieces;
}
