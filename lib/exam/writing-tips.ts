import { countWords, splitWords } from "./words";

// The lists a French teacher should check.
const greetings = ["salut", "bonjour", "bonsoir", "coucou", "hello", "allô", "cher", "chère", "chers", "chères", "madame", "monsieur"];
const signOffs = [
  "à bientôt", "à plus", "à très vite", "à vite", "à demain", "au revoir", "ciao",
  "je t'embrasse", "je vous embrasse", "bises", "bisous", "amitiés", "amicalement", "cordialement", "salutations",
];
const linkingWords = [
  "en plus", "de plus", "donc", "car", "parce que", "parce qu'", "puisque", "par contre", "en revanche",
  "cependant", "pourtant", "toutefois", "néanmoins", "puis", "ensuite", "d'abord", "enfin", "finalement",
  "par exemple", "c'est pourquoi", "par conséquent", "en effet", "ainsi", "d'ailleurs", "d'une part",
  "d'autre part", "grâce à", "à cause de", "même si", "bien que", "en conclusion", "pour conclure",
];
const smallWords = new Set(
  [
    // articles, and the pieces left by splitting at apostrophes
    "le la les l un une des du de d au aux c j m n s t qu",
    // pronouns and determiners
    "je tu il elle on nous vous ils elles me te se moi toi lui leur leurs eux y en",
    "ce cet cette ces ça cela mon ma mes ton ta tes son sa ses notre nos votre vos est-ce",
    // prepositions
    "à dans sur sous avec sans pour par chez vers entre depuis avant après",
    // joining words and adverbs
    "et mais ou donc que qui ne pas plus très",
    // être
    "être suis es est sommes êtes sont étais était étions étiez étaient serai seras sera serons serez seront",
    "serais serait sois soit soyons soyez soient été",
    // avoir
    "avoir ai as a avons avez ont avais avait avions aviez avaient aurai auras aura aurons aurez auront",
    "aurais aurait aie aies ait ayons ayez aient eu",
    // aller
    "aller vais vas va allons allez vont allais allait allions alliez allaient irai iras ira irons irez iront",
    "irais irait aille ailles aillent allé allée allés allées",
    // faire
    "faire fais fait faisons faites font faisais faisait faisions faisiez faisaient ferai feras fera ferons",
    "ferez feront ferais ferait fasse fasses fassent faits faite",
  ]
    .join(" ")
    .split(" "),
);

export type WritingTip =
  | { kind: "length"; words: number; min: number; max: number }
  | { kind: "paragraphs" }
  | { kind: "linking" }
  | { kind: "repeated"; word: string; times: number }
  | { kind: "greeting" }
  | { kind: "sign-off" };

/** Without accents, capitals or punctuation, and padded, so that a phrase matches whole words only. */
function plain(text: string): string {
  const bare = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return ` ${bare.split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(" ")} `;
}

function hasAny(text: string, phrases: string[]): boolean {
  const haystack = plain(text);
  return phrases.some((phrase) => haystack.includes(plain(phrase)));
}

function repeatedWords(text: string) {
  const counts = new Map<string, number>();
  for (const word of text.toLowerCase().match(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu) ?? []) {
    if (/\p{N}/u.test(word) || smallWords.has(word)) continue;
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return [...counts]
    .filter(([, times]) => times >= 5)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 3);
}

export function writingTips(
  text: string,
  task: { minWords: number; maxWords: number; message: boolean },
): WritingTip[] {
  // Phones type curly apostrophes and some keyboards send accents as separate characters.
  const clean = text.normalize("NFC").replaceAll("’", "'").trim();
  const words = countWords(clean);
  const tips: WritingTip[] = [];
  if (words < task.minWords || words > task.maxWords) {
    tips.push({ kind: "length", words, min: task.minWords, max: task.maxWords });
  }
  if (!clean) return tips;

  if (!clean.includes("\n")) tips.push({ kind: "paragraphs" });
  if (!hasAny(clean, linkingWords)) tips.push({ kind: "linking" });
  for (const [word, times] of repeatedWords(clean)) tips.push({ kind: "repeated", word, times });
  if (task.message) {
    const [firstLine] = clean.split("\n");
    if (!greetings.some((greeting) => plain(firstLine).startsWith(plain(greeting)))) tips.push({ kind: "greeting" });
    if (!hasAny(splitWords(clean).slice(-12).join(" "), signOffs)) tips.push({ kind: "sign-off" });
  }
  return tips;
}
