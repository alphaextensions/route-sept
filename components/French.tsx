/** French puts a space inside « » and before ? ! : ; which must not end a line. */
export const unbroken = (text: string) => text.replace(/(?<=«) | (?=[»?!:;])/g, "\u00a0");

/**
 * French that English texts of the course use without quotation marks: terms of grammar, and the words that some titles, goals and
 * notes list. A new one belongs here too, unless it stands between « ».
 */
const TERMS = [
  "passé composé", "passé simple", "plus-que-parfait", "futur antérieur", "gérondifs?", "imparfait", "présent(?= →)",
  "le, la, les, lui, leur, y", "le, lui, y, en", "(?<=, y or )en", "qui, que, dont, où", "qui, que, dont(?= or où)", "où",
  "qui(?= and que)", "(?<=qui and )que", "ce qui, ce que, ce dont",
  "arriver à", "avoir du mal à", "se débrouiller", "pas du tout", "en ce moment", "être", "avoir",
].map((term) => term.replaceAll(" ", "\\s"));
const FRENCH = new RegExp(`(«[^»]*»|(?<!\\p{L})(?:${TERMS.join("|")})(?!\\p{L}))`, "giu");

/** English text with its French marked: what stands between French quotation marks, and the terms above. */
export const withFrench = (text: string) =>
  unbroken(text).split(FRENCH).map((part, i) => (i % 2 ? <span key={i} lang="fr">{part}</span> : part));

/** The transcript with the words that the explanation quotes marked. "…" in a quote stands for words left out. */
export function markQuoted(script: string, why: string) {
  const quotes = [...unbroken(why).matchAll(/«([^»]*)»/g)]
    .flatMap(([, quote]) => quote.split("…"))
    .map((part) => part.replace(/^[\s,.;:?!]+|[\s,.;:?!]+$/g, ""))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!quotes.length) return unbroken(script);
  return unbroken(script)
    .split(new RegExp(`(?<!\\p{L})(${quotes.join("|")})(?!\\p{L})`, "giu"))
    .map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}
