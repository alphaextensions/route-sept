export type Language = "fr" | "en";

// Short words that only one of the two languages has.
const words = (list: string) => new Set(list.split(" "));
const french = words(
  "le la les un une des du de au aux et ou où est sont était été être avoir ai as avons avez ont je tu il elle nous vous ils elles " +
    "ce cet cette ces mon ma mes ton ta tes son sa ses notre votre nos vos leur leurs ne pas plus que qui quoi dont dans sur sous avec sans " +
    "par pour chez vers très trop mais donc car si y se lui moi toi quand comment pourquoi oui non bien faire fait peut faut va lundi mardi " +
    "mercredi jeudi vendredi samedi dimanche",
);
const english = words(
  "the a an of to in is are was were be been it its this that these those you your they their he she his her we our i my with without for from " +
    "by at and or not no what when who which how why where will would can could should must has have had does did do as but than then only " +
    "more most one another speaking writing reading listening task says asks gives means agrees price time place opening",
);

/** Above 0: French. Below: English. 0: could be either. */
function score(text: string): number {
  // What an English item quotes says nothing about the item itself.
  const own = text.replace(/«[^»]*»/g, " ").toLowerCase().replaceAll("’", "'");
  let points = /[àâçèéêëîïôùûœ]/.test(own) ? 1 : 0;
  // l'écoute, j'ai, qu'on: English has no such words.
  points += own.match(/(?<!\p{L})(?:[cdjlmnst]|qu)'\p{L}/gu)?.length ?? 0;
  for (const word of own.match(/\p{L}+(?:'\p{L}+)*/gu) ?? []) {
    if (french.has(word)) points++;
    if (english.has(word) || /'(?:s|re|t|ll|ve|m|d)$/.test(word)) points--;
  }
  return points;
}

/**
 * The language of each item of a list, such as a question's options, which the lessons don't name. It decides only how a
 * screen reader pronounces them. An item that could be either is taken for the language of the rest.
 */
export function languagesOf(items: string[]): Language[] {
  const scores = items.map(score);
  const quoting = items.some((item) => /«/.test(item) && /[^\s.,;:!?«»]/.test(item.replace(/«[^»]*»/g, "")));
  const all = scores.reduce((sum, points) => sum + Math.sign(points), 0) || (quoting ? -1 : 0);
  return scores.map((points) => ((points || all) < 0 ? "en" : "fr"));
}
