import { firstPlaces, grammarSlips, type GrammarSlips } from "./grammar-slips";
import { countWords, splitWords } from "./words";

// The lists a French teacher should check.
const greetings = [
  "salut", "bonjour", "bonsoir", "coucou", "hello", "hey", "allô", "madame", "monsieur",
  "cher", "chère", "chers", "chères", "mon cher", "ma chère", "mes chers", "mes chères",
];
const signOffs = [
  "à bientôt", "à très bientôt", "à plus", "à très vite", "à vite", "à la prochaine", "au revoir", "ciao",
  "à tout à l'heure", "à tout de suite", "à ce soir", "à demain", "à la semaine prochaine",
  "à lundi", "à mardi", "à mercredi", "à jeudi", "à vendredi", "à samedi", "à dimanche",
  "bonne journée", "bonne fin de journée", "bonne soirée", "bonne nuit", "bonne semaine", "bon week-end", "bon weekend",
  "j'espère te voir", "j'espère vous voir", "j'espère de te voir", "j'espère de vous voir", "hâte de te voir", "hâte de vous voir", "au plaisir de te", "au plaisir de vous",
  "je t'embrasse", "je vous embrasse", "bise", "bises", "bisous", "bien à toi", "bien à vous",
  "amitiés", "amicalement", "cordialement", "salutations",
];
const linkingWords = [
  "en plus", "de plus", "donc", "car", "parce que", "parce qu'", "puisque", "par contre", "en revanche",
  "cependant", "pourtant", "toutefois", "néanmoins", "puis", "ensuite", "d'abord", "enfin", "finalement",
  "par exemple", "c'est pourquoi", "par conséquent", "en effet", "ainsi", "d'ailleurs", "d'une part",
  "d'autre part", "grâce à", "à cause de", "même si", "même s'", "bien que", "bien qu'", "en conclusion", "pour conclure",
  "lorsque", "lorsqu'", "puisqu'", "comme", "afin de", "afin d'", "afin que", "afin qu'", "tandis que", "tandis qu'",
  "alors que", "alors qu'", "en outre", "dès que", "dès qu'", "pendant que", "pendant qu'", "malgré",
];
// With their accents: "où" is not "ou".
const simpleLinkingWord = /(?<![\p{L}\p{N}])(?:et|mais|ou|ni|si|s'ils?|quand|alors)(?![\p{L}\p{N}])/iu;
const smallWords = new Set(
  [
    // articles, and the pieces left by splitting at apostrophes
    "le la les l un une des du de d au aux c j m n s t qu jusqu lorsqu puisqu quoiqu",
    // pronouns
    "je tu il elle on nous vous ils elles me te se moi toi soi lui leur eux y en ça cela ceci est-ce est-à-dire",
    "moi-même toi-même lui-même elle-même nous-mêmes vous-même vous-mêmes eux-mêmes elles-mêmes",
    "celui celle ceux celles celui-ci celui-là celle-ci celle-là ceux-ci ceux-là celles-ci celles-là",
    "mien mienne miens miennes tien tienne tiens tiennes sien sienne siens siennes nôtre nôtres vôtre vôtres",
    "qui que quoi dont où lequel laquelle lesquels lesquelles",
    "auquel auxquels auxquelles duquel desquels desquelles quelqu'un quelqu'une chacun chacune rien",
    // determiners
    "ce cet cette ces mon ma mes ton ta tes son sa ses notre nos votre vos leurs",
    "quel quelle quels quelles quelque quelques chaque tout toute tous toutes plusieurs",
    "aucun aucune autre autres même mêmes certains certaines",
    // prepositions
    "à dans sur sous avec sans pour par chez vers entre depuis avant après",
    "contre selon parmi pendant malgré devant derrière sauf envers afin jusque",
    // joining words and adverbs
    "et mais ou donc car ni si quand comme lorsque puisque quoique ne pas plus très",
    // être
    "être suis es est sommes êtes sont étais était étions étiez étaient serai seras sera serons serez seront",
    "serais serait serions seriez seraient sois soit soyons soyez soient été étant fus fut fûmes fûtes furent",
    // avoir
    "avoir ai as a avons avez ont avais avait avions aviez avaient aurai auras aura aurons aurez auront",
    "aurais aurait aurions auriez auraient aie aies ait ayons ayez aient eu eue eus eues ayant eut eurent",
    // aller
    "aller vais vas va allons allez vont allais allait allions alliez allaient irai iras ira irons irez iront",
    "irais irait irions iriez iraient aille ailles aillent allé allée allés allées allant alla allèrent",
    // faire
    "faire fais fait faisons faites font faisais faisait faisions faisiez faisaient ferai feras fera ferons",
    "ferez feront ferais ferait ferions feriez feraient fasse fasses fassions fassiez fassent faits faite",
    "faisant fit firent",
  ]
    .join(" ")
    .split(" "),
);

/** Without their accents these are no French words, so they can only be slips. */
const accented = new Set(
  (
    "très après déjà être même problème école était étais étaient voilà bientôt numéro téléphone février décembre français française ça garçon " +
    "dernière première année années journée soirée réponse étudiant étudiante événement intéressant intéressante préfère désolé désolée fête " +
    "père mère frère élève bibliothèque hôpital hôtel théâtre musée café équipe échange économie écrire étude études également peut-être " +
    "expérience différent différente différents nécessaire santé société qualité sécurité liberté cinéma médecin système règle problèmes"
  )
    .split(" ")
    .map(bareOf),
);
/** What loses its last letter before a vowel. "ce" only before être: "ce à quoi" is right. */
const short = "je|me|te|se|ne|de|le|la|que|jusque|lorsque|puisque|parce que";
/** Before these, and before other words with a silent h, too. "onze", "oui" and the like take no elision. */
const vowelStart = "(?!(?:onz|oui|ouistiti|un(?:e)?(?![\\p{L}])|y(?=[aeiouo])))(?:[aeiouàâéèêëîïôûœæ]|y(?![\\p{L}])|h(?:abit|eure|omme|istoire|ôpital|ôtel|iver|ier|umain|uile|ygiène|erbe|éberg|ésit))[\\p{L}-]*";
const missedElision = new RegExp(`(?<![\\p{L}\\p{N}'-])(?:(${short})\\s+(${vowelStart})|(ce)\\s+(est|était|étaient)|(si)\\s+(ils?))(?![\\p{L}])`, "giu");
/** « rendez-vous a 18 heures », « on commence a 18 h 30 ». Only after these: « il y a 2 heures » and « on a 3 heures de cours » are right. */
const missedAt = new RegExp(
  "(?<=(?<![\\p{L}\\p{N}'-])(?:rendez-vous|rdv|commence|commencera|finit|finira|ouvre|ferme|arrive|arriverai|viens|venir|arriver|partir|demain|(?:lun|mar|mercre|jeu|vendre|same)di|dimanche)\\s+)" +
  "a\\s+\\d{1,2}\\s?h(?:eures?)?(?![\\p{L}])(?!\\s+(?:de(?![\\p{L}])|d'|pour(?![\\p{L}])))",
  "giu",
);

// The apostrophe is part of these words, so they aren't split there.
const wordPattern = /(?:aujourd'hui|quelqu'une?|presqu'îles?)|[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu;

export type WritingTip =
  | { kind: "length"; words: number; min: number; max: number }
  | { kind: "paragraphs" }
  /** `simple`: there are simple ones, such as "et". */
  | { kind: "linking"; simple: boolean }
  | { kind: "repeated"; word: string; times: number }
  | { kind: "greeting" }
  | { kind: "sign-off" }
  | ({ kind: "grammar" } & GrammarSlips)
  /** `found`: the places, as the learner wrote them. */
  | { kind: "elision" | "accents"; found: string[] };

/** A function, because the list above needs it before this line is reached. */
function bareOf(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "");
}
const MOST_SLIPS = 4;

/** « je habite », « parce que il », « si il ». */
const elisions = (text: string, most: number) => firstPlaces([...text.matchAll(missedElision)].map(([wrote]) => wrote), most);
/** Common words that lost their accents, and « a » for « à » before a time. */
const lostAccents = (text: string, most: number) =>
  firstPlaces([...[...text.matchAll(wordPattern)].map(([word]) => word).filter((word) => accented.has(word.toLowerCase())), ...[...text.matchAll(missedAt)].map(([wrote]) => wrote)], most);

/** Without accents, capitals or punctuation, and padded, so that a phrase matches whole words only. */
function plain(text: string): string {
  const bare = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return ` ${bare.split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(" ")} `;
}

function hasAny(text: string, phrases: string[]): boolean {
  const haystack = plain(text);
  return phrases.some((phrase) => haystack.includes(plain(phrase)));
}

function repeatedWords(text: string, most: number) {
  const counts = new Map<string, number>();
  for (const [found] of text.toLowerCase().matchAll(wordPattern)) {
    if (/\p{N}/u.test(found) || smallWords.has(found)) continue;
    counts.set(found, (counts.get(found) ?? 0) + 1);
  }
  return [...counts]
    .filter(([, times]) => times >= 5)
    .sort(([, a], [, b]) => b - a)
    .slice(0, most);
}

/** Shorter texts, and tasks that ask for no more, are often right in one paragraph. */
const PARAGRAPHS_FROM = 80;
export const needsParagraphs = (words: number, maxWords: number) => Math.min(words, maxWords) >= PARAGRAPHS_FROM;

/** `all`: every place and word, not only the first ones. To compare two texts: one that is only crowded out of a short list isn't gone. */
export function writingTips(
  text: string,
  task: { minWords: number; maxWords: number; message: boolean },
  all = false,
): WritingTip[] {
  // Phones type curly apostrophes and some keyboards send accents as separate characters.
  const clean = text.normalize("NFC").replaceAll("’", "'").trim();
  const words = countWords(clean);
  const tips: WritingTip[] = [];
  if (words < task.minWords || words > task.maxWords) {
    tips.push({ kind: "length", words, min: task.minWords, max: task.maxWords });
  }
  if (!clean) return tips;

  if (needsParagraphs(words, task.maxWords) && !clean.includes("\n")) tips.push({ kind: "paragraphs" });
  if (!hasAny(clean, linkingWords)) tips.push({ kind: "linking", simple: simpleLinkingWord.test(clean) });
  for (const [kind, found] of [["elision", elisions(clean, all ? Infinity : MOST_SLIPS)], ["accents", lostAccents(clean, all ? Infinity : MOST_SLIPS)]] as const) {
    if (found.length) tips.push({ kind, found });
  }
  for (const slips of grammarSlips(clean, task.message, all ? Infinity : undefined)) tips.push({ kind: "grammar", ...slips });
  for (const [word, times] of repeatedWords(clean, all ? Infinity : 3)) tips.push({ kind: "repeated", word, times });
  if (task.message) {
    const [firstLine] = clean.split("\n");
    if (!greetings.some((greeting) => plain(firstLine).startsWith(plain(greeting)))) tips.push({ kind: "greeting" });
    if (!hasAny(splitWords(clean).slice(-12).join(" "), signOffs)) tips.push({ kind: "sign-off" });
  }
  return tips;
}
