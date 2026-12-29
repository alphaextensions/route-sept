/** French puts a space inside « » and before ? ! : ; which must not end a line. */
export const unbroken = (text: string) => text.replace(/(?<=«) | (?=[»?!:;])/g, "\u00a0");

/** Explanations are in English and quote the recording between French quotation marks. */
export const withFrench = (text: string) =>
  unbroken(text).split(/(«[^»]*»)/).map((part, i) => (i % 2 ? <span key={i} lang="fr">{part}</span> : part));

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
