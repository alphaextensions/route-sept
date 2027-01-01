/**
 * A few mistakes that B1 learners make and the course teaches, found by their shape alone. Each rule would rather miss a
 * mistake than flag right French: whatever has a right reading is left out. They only say where to look, never what to write
 * instead: a phrase with one mistake often has another beside it, and mending the first would show wrong French as right.
 */

export type GrammarRule =
  | "auxiliary" | "reflexive" | "agreement" | "negation" | "participle" | "infinitive" | "quantity" | "contraction" | "si"
  | "subjunctive" | "depuis" | "espérer" | "age" | "country" | "address";
/** `found`: the places, as the learner wrote them. */
export type GrammarSlips = { rule: GrammarRule; found: string[] };

const START = "(?<![\\p{L}\\p{N}'-])";
const END = "(?![\\p{L}\\p{N}'-])";
const rx = (source: string) => new RegExp(START + source + END, "giu");
const bare = (word: string) => word.normalize("NFD").replace(/\p{M}/gu, "");
/** Where a word begins, an apostrophe before it or not. */
const HEAD = "(?<![\\p{L}\\p{N}-])";
const oneOf = (words: Iterable<string>) => `(?:${[...words].join("|")})`;
/** The places where a rule's shape is found. `right`: this one is right after all. */
const places = (rule: RegExp, right?: (match: RegExpMatchArray) => boolean) => (text: string) =>
  [...text.matchAll(rule)].filter((match) => !right?.(match)).map(([wrote]) => wrote);

// Never with a right use of « avoir »: « sortir », « rentrer », « monter », « descendre » and « passer » have one.
const goneWith = "allé venu revenu devenu arrivé parti resté tombé".split(" ");
/** With their accents or without. */
const spelled = (words: string[]) => oneOf(words.flatMap((word) => (bare(word) === word ? [word] : [word, bare(word)])));
const have = "(?:ai|as|a|avons|avez|ont|avais|avait|avions|aviez|avaient|aurais|aurait|aurions|auriez|auraient)";
const between = "(?:\\s+(?:pas|jamais|déjà|aussi|toujours|bien|enfin|tous|toutes|vite|souvent))?";
const who = "(?:j'|(?:je|tu|ils?|elles?|on|nous|vous)\\s+)";
/** « avoir parti pris », « avoir partie liée » and « tomber la veste » are right. */
const auxiliary = rx(`${who}?(?:n'|ne\\s+)?(?:y\\s+)?${have}${between}\\s+(?!partie)${spelled(goneWith)}e?s?(?!\\s+(?:pris|la\\s+(?:veste|chemise)|le\\s+masque)${END})`);

const selfVerbs = "levé couché promené habillé amusé marié reposé inscrit trompé réveillé dépêché".split(" ");
const reflexive = rx(`${who}?(?:ne\\s+)?(?:(?:m'ai|s'a|s'ont)${between}\\s+\\p{L}+|(?:(?<=tu\\s+(?:ne\\s+)?)t'as|(?<=nous\\s+)nous\\s+avons|(?<=vous\\s+)vous\\s+avez)${between}\\s+${spelled(selfVerbs)}e?s?)`);

// Words that have only one right form after each of these subjects.
const agreeing = [...goneWith, "né", "content", "fatigué", "intéressé", "occupé", "déçu", "étonné", "inquiet", "prêt", "situé", "fermé", "ouvert"];
const how = "(?:\\s+(?:pas|jamais|plus|très|trop|vraiment|bien|déjà|aussi|un\\s+peu|assez|toujours|si))*";
/** Of these, « cette semaine est arrivé un ami » is right. */
const times = "semaine|fois|nuit|année|matinée|journée|soirée|veille";
/** Nouns that are feminine whatever stands before them: « notre » and « votre » don't tell. « votre collègue » can be a man. */
const women = "mère|sœur|soeur|fille|femme|patronne|voisine|amie|cousine|tante|directrice|professeure|maison|voiture|ville|famille";
const her = `(?<=(?:^|[.!?,;:\\n]|${START}(?:mais|car|quand|donc|alors|et|que|puis|parce\\s+que))\\s*)(?:(?:ma|ta|sa|la|cette|une)\\s+(?!(?:plupart|${times})${END})\\p{L}+|(?:notre|votre)\\s+(?:${women}))`;
/** « l'ami avec elle », « Paul et elles »: the pronoun alone is not the subject. */
const alone = "(?<!(?:avec|pour|chez|sans|à|comme|d'|et|ou)\\s*)";
const is = "\\s+(?:n'|ne\\s+)?(?:est|était|sera|serait)";
const are = "\\s+(?:ne\\s+|n')?(?:sont|étaient|seront|seraient)";
const agreement = rx(`(?:(?:(?:(?<!(?:avec|pour|chez|sans|à|comme)\\s+)elle|${her})${is}|(ils|${alone}elles)${are}|(nous)\\s+(?:ne\\s+|n')?(?:sommes|étions))${how}\\s+(${spelled(agreeing)}e?s?))`);
/** Only the ending counts here. Accents have a check of their own. */
const agrees = ([, they, we, word]: RegExpMatchArray) => (we ? /s$/i : !they ? /(?<!s)e$/i : /^ils$/i.test(they) ? /(?<!e)s$/i : /es$/i).test(word);

const notVerbs = "ne|y|non|et|ou|mais|me|te|se|le|la|les|lui|leur|nous|vous|en";
const negation = rx(`(?:c'(?:est|était)|j'\\p{L}+|(?:je|tu|ils?|elles?|on|ça)\\s+(?!(?:${notVerbs})${END}|n')\\p{L}+|ils?\\s+y\\s+(?:a|avait)|(?<!ne\\s)(?!(?:${notVerbs})${END})\\p{L}{3,}\\s+(?:est|était|sont|étaient))\\s+pas(?!\\s+(?:mal|à\\s+pas|après\\s+pas))`);

const erVerbs = "mang parl travaill regard achet visit trouv commenc habit étudi oubli décid demand essay aim rencontr pens téléphon prépar gagn march écout utilis invit".split(" ");
const having = "(?:j'ai|tu\\s+as|il\\s+a|elle\\s+a|on\\s+a|nous\\s+avons|vous\\s+avez|ils\\s+ont|elles\\s+ont|j'avais|il\\s+avait|elle\\s+avait|on\\s+avait)";
const participle = rx(`${having}(?:\\s+(?:pas|déjà|beaucoup|bien|aussi|toujours))?\\s+${oneOf(erVerbs)}er`);
const infinitive = rx(`(?:vais|vas|va|allons|allez|vont|peux|peut|pouvons|pouvez|peuvent|veux|veut|voulons|voulez|veulent|dois|doit|devons|devez|doivent|voudrais|pourrais)\\s+${oneOf(erVerbs)}ée?s?`);

/**
 * « On parle beaucoup des élections » and « beaucoup des personnes présentes » (many of those) are right, so only what somebody
 * has, or there is, and only when nothing after it says which ones.
 */
const plainly = `(?=\\s*(?:[.,;:!?\\n]|$)|\\s+(?:ici|hier|et|mais|pour|parce|car|à|au|aux|en|chez|dans|sur|cette|ce|aujourd'hui)${END})`;
const quantity = rx(`(?<=${HEAD}(?:ai|as|a|avons|avez|ont|avais|avait|avions|avaient|avec)\\s+)(?:beaucoup|trop|tellement)\\s+(?:des\\s+(?!(?:meilleur|principa|plus|autres|mêmes|premi|derni))\\p{L}+|du\\s+(?:temps|travail|bruit|monde|trafic|stress|plaisir|soleil|vent))${plainly}`);

/** « à le faire » and « de les voir » are right: a verb comes after. « à le hôtel » is flagged as a missing apostrophe. */
const nounsLikeVerbs = "quartier|métier|soir|centre|théâtre|livre|papier|dernier|premier|ministre|cadre|lecteur";
const contraction = new RegExp(`${START}(?:[àÀ]|[dD]e)\\s+(?:les|le(?!\\s+[aeiouyhàâéèêëîïôûœæAEIOUYHÀÂÉÈÊËÎÏÔÛŒÆ]))\\s+(?=(?:${nounsLikeVerbs})${END}|(?!(?:lui|leur|y|en|bien|mieux|tout|tous|toutes|plus|moins|faire|trop|a|ai|si|ne|toujours|jamais|souvent|encore|déjà|vite|vraiment|aussi)${END}|\\p{L}+ment\\s+\\p{L}+(?:er|ir|re)${END}|\\p{L}*(?:er|ir|re|é|ée|és|ées)${END}))\\p{L}+`, "gu");

/** After « si » at the head of a sentence: elsewhere « je ne sais pas si je pourrais » is right. */
const conditional = `(?:ser|aur|pourr|voudr|devr|fer|ir|saur|viendr|verr|faudr|prendr|${erVerbs.map((stem) => `${stem}er`).join("|")})(?:ais|ait|ions|iez|aient)`;
const future = "serai|seras|sera|serons|serez|seront|aurai|auras|aura|aurons|aurez|auront|pourrai|pourras|pourra|pourrons|pourrez|pourront|ferai|feras|fera|irai|iras|ira|viendrai|viendras|viendra|viendrez";
/** Verbs in « -er » only from the list: « si je recuperais » without its accents is an imparfait, not a conditional. */
const si = rx(`(?<=(?:^|[.!?\\n]|${START}(?:mais|car|donc|parce\\s+que),?)\\s*)(?:si\\s+|s')${who}(?:n'|ne\\s+)?(?!fer\\p{L}+\\s+mieux${END})(?:${conditional}|${future})`);

const indicative = "suis|es|est|sommes|êtes|sont|ai|as|a|avons|avez|ont|vais|vas|va|allons|allez|vont|fait|faisons|faites|font|peut|pouvons|pouvez|peuvent|sait|savez|savent|vient|venez|prend|prenez|part|partez|comprend|dit|finit|fais|peux|sais|viens|prends|pars|comprends|dis|finis";
const asking = "(?:veux|veut|voulons|voulez|veulent|voudrais|voudrait|aimerais|aimerait|faut|faudrait|souhaite|(?<!que\\s+je\\s+)préfère|(?:est|était|serait)\\s+(?:très\\s+|plus\\s+)?(?:important|nécessaire)|pour|avant|afin|(?<=(?:^|[.!?,\\n])\\s*)bien)";
const subjunctive = rx(`(?<!ce\\s+qu'il\\s+)(?:${asking}|jusqu'à\\s+ce)\\s+(?:que\\s+|qu')(?:c'|j'|(?:je|tu|ils?|elles?|on|nous|vous|ça|tout\\s+le\\s+monde|(?:mon|ma|mes|le|la|les|son|sa|ses|ton|ta|tes|notre|nos|votre|vos)\\s+\\p{L}+)\\s+)(?:n'|ne\\s+)?(?:${indicative})`);

/** Living, working or waiting that still goes on. « Je n'ai pas travaillé depuis un an » is right, and so are « j'ai travaillé dur depuis... » and a count of things done. */
const count = "(?:\\d+|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|quelques|plusieurs|longtemps)";
const place = `(?:\\s+(?!(?:${count}|des|et|beaucoup)${END})[\\p{L}'-]+){1,3}`;
const depuis = rx(`(?:j'ai|tu\\s+as|il\\s+a|elle\\s+a|on\\s+a|nous\\s+avons|ils\\s+ont|elles\\s+ont)\\s+(?:(?:habité|vécu)(?:\\s+(?:ici|là-bas|ensemble|(?:à|au|aux|en|dans|chez|avec)${place}))?|(?:travaillé|étudié)(?:\\s+(?:ici|là-bas|(?:au|dans|chez|comme)${place}))?|étudié\\s+(?:le\\s+français|l'anglais|à${place})|attendu(?:\\s+ici)?)\\s+depuis\\s+${count}`);

const hoping = new RegExp(`${HEAD}esp(?:è|e|é)r(?:e|es|ons|ez|ent)\\s+(?:de\\s+|d')(?:(?:te|vous|le|la|les|me|nous)\\s+)?(?:\\p{L}+(?:er|ir)|être|(?:re)?faire|(?:ap|com|re)?prendre|re?lire|lire|(?:d|r)?écrire|(?:re)?dire|(?:sur)?vivre|(?:re|per|pro)?mettre|rendre|vendre|attendre|entendre|répondre|suivre|(?:re)?connaître|boire|perdre|conduire|construire|croire|plaire|rejoindre)${END}`, "giu");
const years = "(?:\\d{1,2}|(?:vingt|trente|quarante|cinquante|soixante)(?:-\\p{L}+|\\s+et\\s+un)?|dix-\\p{L}+|quinze|seize)";
const age = rx(`(?:je\\s+suis|j'étais|tu\\s+es|il\\s+est|elle\\s+est|il\\s+était|elle\\s+était)(?:\\s+pas)?\\s+${years}\\s+ans(?!\\s+(?:plus|moins|de|trop|avant|après|en))`);
const country = rx("en\\s+(?:Canada|Québec|Mexique|Maroc|Portugal|Japon|Brésil|Sénégal|Cameroun|Liban|Vietnam)");

/** « tu » and « vous » to one person. Not « ton »: « le ton de votre lettre » is a noun. */
const familiar = /(?<![\p{L}\p{N}'-])(?:(?:tu|te|toi|ta|tes)(?![\p{L}\p{N}'-])|t'(?=\p{L}))/iu;
const polite = /(?<![\p{L}\p{N}'-])(?:vous|votre|vos)(?![\p{L}\p{N}'-])/iu;
/** The first line greets a Madame or a Monsieur, and holds nothing else. */
const formal = /^\s*(?:bonjour\s+)?(?:madame|monsieur)(?:\s+[\p{L}-]+){0,3}\s*(?:[,!\n]|$)/iu;
/** To a friend, « vous » can be several people almost anywhere: « viens avec ta femme, je vous invite ». Left is what one writes to one person. */
const oneReader = rx("je\\s+(?:t'(?:écris|appelle|envoie\\s+ce\\s+message|envoie\\s+ce\\s+mail)|te\\s+contacte)\\s+pour\\s+vous\\s+(?:informer|dire|demander|annoncer|remercier|prévenir|expliquer|parler|raconter)");
const several = /(?<!\p{L})(?:et|tous|toutes|toi|comme|avec|deux|ensemble|famille|parents|enfants|les|mes)(?!\p{L})/iu;
function addresses(text: string): string[] {
  // What somebody else said is theirs.
  const own = text.replace(/«[^»]*»|"[^"]*"|“[^”]*”|s'il (?:te|vous) pla[iî]t/giu, " ");
  if (formal.test(text) && familiar.test(own) && polite.test(own)) return [familiar.exec(own)![0]];
  return own.split(/[.!?\n]+/u).some((one) => one.search(oneReader) >= 0 && !several.test(one)) ? ["t'"] : [];
}

const rules: [GrammarRule, (text: string) => string[]][] = [
  ["auxiliary", places(auxiliary)],
  ["reflexive", places(reflexive)],
  ["participle", places(participle)],
  ["infinitive", places(infinitive)],
  ["agreement", places(agreement, agrees)],
  ["negation", places(negation)],
  ["quantity", places(quantity)],
  ["contraction", places(contraction)],
  ["si", places(si)],
  ["subjunctive", places(subjunctive)],
  ["depuis", places(depuis)],
  ["espérer", places(hoping)],
  ["age", places(age)],
  ["country", places(country)],
];
/** Of one kind, the first ones are enough to see the rule. */
const MOST = 3;
/** Each place once, on one line, the first ones only. */
export const firstPlaces = (found: string[], most: number) => {
  const tidy = found.map((place) => place.replace(/\s+/g, " ").trim());
  return tidy.filter((place, i) => tidy.findIndex((other) => other.toLowerCase() === place.toLowerCase()) === i).slice(0, most);
};

/** `text` with straight apostrophes and composed accents. `message`: it is written to someone. `most`: how many places of one kind to give. */
export function grammarSlips(text: string, message: boolean, most = MOST): GrammarSlips[] {
  const all = rules.map(([rule, find]) => ({ rule, found: firstPlaces(find(text), most) }));
  if (message) all.push({ rule: "address", found: addresses(text) });
  return all.filter(({ found }) => found.length > 0);
}
