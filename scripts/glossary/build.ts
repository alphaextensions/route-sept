// Makes content/glossary/fr-en.json from the word lists beside this file: node scripts/glossary/build.ts [--check]
// How to add a word: README.md, here. Run by plain Node, so imports are relative paths with extensions.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { glossaryFile, type Glossary } from "../../content/glossary/schema.ts";

const here = import.meta.dirname;
const target = join(here, "../../content/glossary/fr-en.json");
type Pos = Glossary[string][number]["pos"];

const IMPERFECT = ["ais", "ait", "ions", "iez", "aient"];
const FUTURE = ["ai", "as", "a", "ons", "ez", "ont", ...IMPERFECT];
const on = (stem: string, endings: string[]) => endings.map((ending) => stem + ending);
/** The four forms of a past participle. */
const agree = (word: string) => [word, `${word}e`, word.endsWith("s") ? word : `${word}s`, `${word}es`];

/** `present`: je, il, nous, vous, ils. The other stems come from these unless they are given. */
function tenses(present: string, future: string, participle: string[], stems: { subj?: string; nousSubj?: string; ant?: string } = {}): string[] {
  const forms = present.split(" ");
  const [, , nous, , ils] = forms;
  const stem = nous.slice(0, -3);
  const subj = stems.subj ?? ils.slice(0, -3);
  return [
    ...forms, `${stems.ant ?? stem}ant`, ...on(stem, IMPERFECT), ...on(future, FUTURE),
    ...on(subj, ["e", "es", "ent"]), ...on(stems.nousSubj ?? stem, ["ions", "iez"]), ...participle,
  ];
}
/** The present of a verb with one stem for je and il, and one for the plural. */
const two = (je: string, il: string, plural: string) => `${je} ${il} ${plural}ons ${plural}ez ${plural}ent`;

function firstGroup(verb: string): string[] {
  const stem = verb.slice(0, -2);
  // mangeons, commençons
  const soft = (ending: string) => (/^[aoâ]/.test(ending) ? stem.replace(/g$/, "ge").replace(/c$/, "ç") : stem) + ending;
  let strong = stem;
  let future = verb;
  if (/[oua]y$/.test(stem)) strong = `${stem.slice(0, -1)}i`;
  else if (/(?:appel|jet|renouvel)$/.test(stem)) strong = stem + stem.at(-1);
  else if (/e[^aeiouyéèêx]$/.test(stem)) strong = stem.replace(/e(.)$/, "è$1");
  if (strong !== stem) future = `${strong}er`;
  // céder keeps its é in the future.
  else if (/é(?:[^aeiouyéèê]{1,2})$/.test(stem)) strong = stem.replace(/é([^é]*)$/, "è$1");
  if (/envoyer$/.test(verb)) future = verb.replace("envoyer", "enverr");
  if (/é(?:ch|gl|br|tr|gr)$/.test(stem)) strong = stem.replace(/é([^é]*)$/, "è$1");
  return [
    ...on(strong, ["e", "es", "ent"]), soft("ons"), `${stem}ez`, soft("ant"), ...IMPERFECT.map(soft), `${stem}ions`, `${stem}iez`,
    ...on(future, FUTURE), ...agree(`${stem}é`), soft("a"), `${stem}èrent`,
  ];
}

/** Verbs by their ending, the longest first. `p` is what stands before it: "com" in "comprendre". */
const PATTERNS: [RegExp, (p: string, verb: string) => string[]][] = [
  [/^être$/, () => "suis es est sommes êtes sont étais était étions étiez étaient été étant serai seras sera serons serez seront serais serait serions seriez seraient sois soit soyons soyez soient fut furent fût".split(" ")],
  [/^avoir$/, () => "ai as a avons avez ont avais avait avions aviez avaient eu ayant aurai auras aura aurons aurez auront aurais aurait aurions auriez auraient aie aies ait ayons ayez aient eut eussent".split(" ")],
  [/^aller$/, () => ["vais", "vas", "va", "allons", "allez", "vont", ...on("all", IMPERFECT), "allant", ...on("ir", FUTURE), "aille", "ailles", "aillent", ...agree("allé"), "alla", "allèrent"]],
  [/^falloir$/, () => "faut fallait faudra faudrait fallu faille".split(" ")],
  [/^pleuvoir$/, () => "plu pleut pleuvait pleuvra pleuvrait pleuve".split(" ")],
  [/^fuir$/, () => tenses("fuis fuit fuyons fuyez fuient", "fuir", agree("fui"))],
  [/^faillir$/, () => ["failli"]],
  [/^promouvoir$/, () => agree("promu")],
  [/^asseoir$/, () => "assieds assied asseyons asseyez asseyent assois assoit assoyons assoyez assoient assoie assoies asseyait asseyaient asseyant assis assise assises assiéra assit".split(" ")],
  [/^pouvoir$/, () => ["peux", ...tenses("peux peut pouvons pouvez peuvent", "pourr", ["pu"], { subj: "puiss", nousSubj: "puiss" })]],
  [/^vouloir$/, () => [...tenses("veux veut voulons voulez veulent", "voudr", agree("voulu"), { subj: "veuill" }), "veuillez"]],
  [/^savoir$/, () => [...tenses("sais sait savons savez savent", "saur", agree("su"), { subj: "sach", nousSubj: "sach", ant: "sach" }), "sachez"]],
  [/^valoir$/, () => tenses("vaux vaut valons valez valent", "vaudr", ["valu"], { subj: "vaill" })],
  [/^devoir$/, () => tenses("dois doit devons devez doivent", "devr", ["dû"])],
  [/cevoir$/, (p) => tenses(`${p}çois ${p}çoit ${p}cevons ${p}cevez ${p}çoivent`, `${p}cevr`, agree(`${p}çu`))],
  [/^émouvoir$/, () => tenses("émeus émeut émouvons émouvez émeuvent", "émouvr", agree("ému"))],
  [/(?<=^pour|^pré)voir$/, (p) => tenses(`${p}vois ${p}voit ${p}voyons ${p}voyez ${p}voient`, `${p}voir`, agree(`${p}vu`))],
  [/voir$/, (p) => tenses(`${p}vois ${p}voit ${p}voyons ${p}voyez ${p}voient`, `${p}verr`, agree(`${p}vu`))],
  [/(?<=[tv])enir$/, (p) => [...tenses(`${p}iens ${p}ient ${p}enons ${p}enez ${p}iennent`, `${p}iendr`, agree(`${p}enu`)), `${p}int`, `${p}inrent`]],
  [/(?<=ouv|off|souff)rir$/, (p, verb) => tenses(`${p}re ${p}re ${p}rons ${p}rez ${p}rent`, verb, [...agree(`${p}ert`), `${p}res`])],
  [/(?<=cueill)ir$/, (p) => tenses(`${p}e ${p}e ${p}ons ${p}ez ${p}ent`, `${p}er`, agree(`${p}i`))],
  [/^bouillir$/, (_, verb) => tenses(two("bous", "bout", "bouill"), verb, agree("bouilli"))],
  [/(?<=cour)ir$/, (p) => tenses(two(`${p}s`, `${p}t`, p), `${p}r`, agree(`${p}u`))],
  [/^mourir$/, () => tenses("meurs meurt mourons mourez meurent", "mourr", agree("mort"))],
  [/^conquérir$/, () => tenses("conquiers conquiert conquérons conquérez conquièrent", "conquerr", agree("conquis"))],
  [/(?<=(?:^|res|re|en|des|con|dé)(?:par|sor|sen|men|dor|ser))[tmv]ir$/, (p, verb) => tenses(two(`${p}s`, `${p}t`, verb.slice(0, -2)), verb, [...agree(`${verb.slice(0, -1)}`), `${verb.slice(0, -1)}t`, `${verb.slice(0, -2)}irent`])],
  [/ir$/, (p, verb) => [...tenses(two(`${p}is`, `${p}it`, `${p}iss`), verb, agree(`${p}i`)), `${p}irent`]],
  [/prendre$/, (p) => tenses(`${p}prends ${p}prend ${p}prenons ${p}prenez ${p}prennent`, `${p}prendr`, [...agree(`${p}pris`), `${p}prit`, `${p}prirent`])],
  [/mettre$/, (p) => tenses(two(`${p}mets`, `${p}met`, `${p}mett`), `${p}mettr`, [...agree(`${p}mis`), `${p}mit`, `${p}mirent`])],
  [/battre$/, (p) => tenses(two(`${p}bats`, `${p}bat`, `${p}batt`), `${p}battr`, agree(`${p}battu`))],
  [/^naître$/, () => tenses(two("nais", "naît", "naiss"), "naîtr", [...agree("né"), "naquit"])],
  [/^paître$/, () => tenses(two("pais", "paît", "paiss"), "paîtr", [])],
  [/aître$/, (p) => tenses(two(`${p}ais`, `${p}aît`, `${p}aiss`), `${p}aîtr`, [...agree(`${p}u`), `${p}ut`, `${p}urent`])],
  [/ndre$/, (p, verb) => (/[aeo]i$/.test(p)
    ? tenses(two(`${p}ns`, `${p}nt`, `${p}gn`), verb.slice(0, -1), agree(`${p}nt`))
    : tenses(two(`${p}nds`, `${p}nd`, `${p}nd`), verb.slice(0, -1), [...agree(`${p}ndu`), `${p}ndit`, `${p}ndirent`]))],
  [/^nuire$/, () => tenses(two("nuis", "nuit", "nuis"), "nuir", ["nui"])],
  [/uire$/, (_, verb) => regularRe(verb, "s", "t")],
  [/crire$/, (p) => [...tenses(two(`${p}cris`, `${p}crit`, `${p}criv`), `${p}crir`, agree(`${p}crit`)), `${p}crivit`]],
  [/^dire$/, () => tenses("dis dit disons dites disent", "dir", [...agree("dit"), "dirent"])],
  [/^redire$/, () => tenses("redis redit redisons redites redisent", "redir", agree("redit"))],
  [/dire$/, (_, verb) => regularRe(verb, "s", "t")],
  [/(?<=(?:^|re|é))lire$/, (p) => tenses(two(`${p}lis`, `${p}lit`, `${p}lis`), `${p}lir`, [...agree(`${p}lu`), `${p}lut`])],
  [/rire$/, (p) => tenses(two(`${p}ris`, `${p}rit`, `${p}ri`), `${p}rir`, [`${p}ri`, `${p}rirent`])],
  [/^suffire$/, () => tenses(two("suffis", "suffit", "suffis"), "suffir", ["suffi"])],
  [/suivre$/, (p) => tenses(two(`${p}suis`, `${p}suit`, `${p}suiv`), `${p}suivr`, [...agree(`${p}suivi`), `${p}suivit`])],
  [/vivre$/, (p) => tenses(two(`${p}vis`, `${p}vit`, `${p}viv`), `${p}vivr`, [...agree(`${p}vécu`), `${p}vécut`])],
  [/^boire$/, () => tenses("bois boit buvons buvez boivent", "boir", [...agree("bu"), "but"])],
  [/^croire$/, () => tenses("crois croit croyons croyez croient", "croir", [...agree("cru"), "crut"])],
  [/rompre$/, (p) => tenses(two(`${p}romps`, `${p}rompt`, `${p}romp`), `${p}rompr`, agree(`${p}rompu`))],
  [/^convaincre$/, () => tenses(two("convaincs", "convainc", "convainqu"), "convaincr", agree("convaincu"))],
  [/^résoudre$/, () => tenses(two("résous", "résout", "résolv"), "résoudr", agree("résolu"))],
  [/coudre$/, (p) => tenses(two(`${p}couds`, `${p}coud`, `${p}cous`), `${p}coudr`, agree(`${p}cousu`))],
  [/plaire$/, (p) => tenses(two(`${p}plais`, `${p}plaît`, `${p}plais`), `${p}plair`, [`${p}plu`])],
  [/^taire$/, () => tenses(two("tais", "tait", "tais"), "tair", ["tu", "tus", "tues", "tut"])],
  [/traire$/, (p) => tenses(`${p}trais ${p}trait ${p}trayons ${p}trayez ${p}traient`, `${p}trair`, agree(`${p}trait`))],
  [/faire$/, (p) => [...tenses(`${p}fais ${p}fait ${p}faisons ${p}faites ${p}font`, `${p}fer`, agree(`${p}fait`), { subj: `${p}fass`, nousSubj: `${p}fass` }), `${p}fit`, `${p}firent`]],
  [/clure$/, (p) => tenses(two(`${p}clus`, `${p}clut`, `${p}clu`), `${p}clur`, agree(`${p}clu`))],
  [/dre$/, (p, verb) => tenses(two(`${p}ds`, `${p}d`, `${p}d`), verb.slice(0, -1), [...agree(`${p}du`), `${p}dit`])],
  [/er$/, (_, verb) => firstGroup(verb)],
];
/** conduire, prédire: -s and -t in the singular, -s- before the plural endings, and -t in the participle. */
function regularRe(verb: string, plural: string, participle: string): string[] {
  const stem = verb.slice(0, -2);
  return tenses(two(`${stem}s`, `${stem}t`, stem + plural), verb.slice(0, -1), agree(stem + participle));
}

export function conjugate(verb: string): string[] {
  for (const [ending, forms] of PATTERNS) {
    const found = ending.exec(verb);
    if (found) return forms(verb.slice(0, found.index), verb);
  }
  throw new Error(`No pattern for the verb "${verb}"`);
}

export function plural(word: string): string {
  if (/[sxz]$/.test(word)) return word;
  if (/al$/.test(word) && !/^(?:bal|festival|final)$/.test(word)) return word.replace(/al$/, "aux");
  if (/^(?:travail|vitrail|bail)$/.test(word)) return word.replace(/ail$/, "aux");
  if (/^(?:pneu|bleu)$/.test(word)) return `${word}s`;
  return word + (/(?:eau|yau|eu|œu)$/.test(word) ? "x" : "s");
}
export function feminine(word: string): string {
  if (/eux$/.test(word)) return word.replace(/x$/, "se");
  if (/if$/.test(word)) return word.replace(/f$/, "ve");
  if (/er$/.test(word)) return word.replace(/er$/, "ère");
  if (/(?:el|en|on|eil)$/.test(word)) return `${word + word.at(-1)}e`;
  return word.endsWith("e") ? word : `${word}e`;
}

/** Forms that exist and would only puzzle a learner: nearly always they are the other word. */
const LEFT_OUT = new Set(
  ("bouillir:bout mai:mais foi:fois plaire:plu taire:tu taire:tut boire:but maintenir:maintenant importer:important verser:versant restaurer:restaurant " +
    "devoir:devant viser:visa habiter:habitant étudier:étudiant rire:rirent fondre:fonds").split(" "),
);

type Line = { word: string; en: string; given: string[]; adds: boolean; section: string };
/** `word=meaning [forms]`, under `#section` lines. Empty lines and lines that start with "//" don't count. */
function read(name: string): Line[] {
  let section = "";
  return readFileSync(join(here, `${name}.txt`), "utf8").split("\n").flatMap((line) => {
    if (!line.trim() || line.startsWith("//")) return [];
    if (line.startsWith("#")) {
      section = line.slice(1);
      return [];
    }
    const found = /^([^=]+)=(.+?)(?: \[(\+?)([^\]]*)\])?$/.exec(line);
    if (!found) throw new Error(`${name}.txt: can't read "${line}"`);
    const [, word, en, plus, given] = found;
    return [{ word, en, given: given?.split(" ").filter(Boolean) ?? [], adds: plus === "+", section }];
  });
}

export function buildGlossary(): Glossary {
  const glossary: Glossary = {};
  const add = (lemma: string, pos: Pos, en: string, forms: string[]) => {
    const senses = (glossary[lemma] ??= []);
    if (senses.some((sense) => sense.pos === pos)) throw new Error(`"${lemma}" is there twice as ${pos}`);
    senses.push({ pos, en, forms: [...new Set(forms)].filter((form) => form !== lemma && !LEFT_OUT.has(`${lemma}:${form}`)) });
  };
  const nouns = read("nouns").map((line) => {
    const { word, given, adds, section } = line;
    const forms = section === "pl" ? [] : given.length && !adds ? given.filter((form) => form !== "-") : [plural(word), ...given];
    const pos: Pos = section === "pl" ? "noun (plural)" : section === "f" ? "noun (f)" : section === "mf" && !adds ? "noun (m or f)" : "noun (m)";
    return { ...line, pos, forms };
  });
  // "mentions" is the noun, not "we were lying", and so on.
  const ofNouns = new Set(nouns.flatMap(({ forms }) => forms).filter((form) => /ions$/.test(form) && form !== "avions"));
  for (const { word, en, given, section } of read("other")) add(word, section as Pos, en, given);
  for (const { word, en, given } of read("verbs")) add(word, "verb", en, [...conjugate(word), ...given].filter((form) => !ofNouns.has(form)));
  for (const { word, en, pos, forms } of nouns) add(word, pos, en, forms);
  for (const { word, en, given } of read("adjectives")) add(word, "adjective", en, given.length ? given : [plural(word), feminine(word), `${feminine(word)}s`]);
  // Not by the rules of a language, which differ between versions of Node.
  const plain = (word: string) => word.replaceAll("œ", "oe").normalize("NFD").replace(/\p{M}/gu, "");
  const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return glossaryFile.parse(Object.fromEntries(Object.entries(glossary).sort(([a], [b]) => order(plain(a), plain(b)) || order(a, b))));
}

/** One word a line, so that a change is easy to read. */
export const asText = (glossary: Glossary) =>
  `{\n${Object.entries(glossary).map(([lemma, senses]) => `  ${JSON.stringify(lemma)}: ${JSON.stringify(senses)}`).join(",\n")}\n}\n`;

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const glossary = buildGlossary();
  const text = asText(glossary);
  if (!process.argv.includes("--check")) writeFileSync(target, text);
  else if (readFileSync(target, "utf8") !== text) {
    console.error("fr-en.json doesn't match its word lists. Run: node scripts/glossary/build.ts");
    process.exit(1);
  }
  console.log(`Glossary OK: ${Object.keys(glossary).length} words.`);
}
