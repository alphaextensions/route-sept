/**
 * A few mistakes that B1 learners make and the course teaches, found by their shape alone. Each rule would rather miss a
 * mistake than flag right French: whatever has a right reading is left out.
 */

export type GrammarRule =
  | "auxiliary" | "reflexive" | "agreement" | "negation" | "participle" | "infinitive" | "quantity" | "contraction" | "si"
  | "subjunctive" | "depuis" | "espérer" | "age" | "country" | "address";
/** `write`: the right form, where it is certain. */
export type Slip = { wrote: string; write?: string };
export type GrammarSlips = { rule: GrammarRule; found: Slip[] };

const START = "(?<![\\p{L}\\p{N}'-])";
const END = "(?![\\p{L}\\p{N}'-])";
const rx = (source: string) => new RegExp(START + source + END, "giu");
const bare = (word: string) => word.normalize("NFD").replace(/\p{M}/gu, "");
/** Where a word begins, an apostrophe before it or not. */
const HEAD = "(?<![\\p{L}\\p{N}-])";
const isVowel = (word: string) => /^[aeiouyàâéèêëîïôûœæh]/i.test(word);
const oneOf = (words: Iterable<string>) => `(?:${[...words].join("|")})`;

// Never with a right use of « avoir »: « sortir », « rentrer », « monter », « descendre » and « passer » have one.
const goneWith = "allé venu revenu devenu arrivé parti resté tombé".split(" ");
/** With their accents or without. */
const spelled = (words: string[]) => oneOf(words.flatMap((word) => (bare(word) === word ? [word] : [word, bare(word)])));
const etre: Record<string, string> = {
  ai: "suis", as: "es", a: "est", avons: "sommes", avez: "êtes", ont: "sont",
  avais: "étais", avait: "était", avions: "étions", aviez: "étiez", avaient: "étaient",
  aurais: "serais", aurait: "serait", aurions: "serions", auriez: "seriez", auraient: "seraient",
};
const between = "(?:\\s+(?:pas|jamais|déjà|aussi|toujours|bien|enfin|tous|toutes|vite|souvent))?";

const auxiliary = rx(`((?:je\\s+|j'|tu\\s+|ils?\\s+|elles?\\s+|on\\s+|nous\\s+|vous\\s+)?)((?:n')?(?:y\\s+)?)${oneOf(Object.keys(etre)).replace("(?:", "(")}(${between})\\s+(${spelled(goneWith)}e?s?)(?!\\s+pris${END})`);
function auxiliaries(text: string): Slip[] {
  return [...text.matchAll(auxiliary)].flatMap(([wrote, subject, middle, verb, adverb, participle]) => {
    // « avoir partie liée »
    if (/^partie/i.test(participle)) return [];
    const to = etre[verb.toLowerCase()];
    const vowel = isVowel(to);
    const before = `${subject}${middle}`.toLowerCase();
    const fixed = vowel ? before : before.replace(/j'$/, "je ").replace(/n'$/, "ne ");
    const stem = goneWith.find((word) => bare(participle).toLowerCase().startsWith(bare(word)))!;
    return [{ wrote, write: `${fixed}${to}${adverb} ${stem}${participle.slice(stem.length)}` }];
  });
}

const selfVerbs = "levé couché promené habillé amusé marié reposé inscrit trompé installé réveillé dépêché disputé".split(" ");
const reflexive = rx(`(?:(m'ai|s'a|s'ont)(?:\\s+(?:pas|jamais))?\\s+\\p{L}+|(t'as|nous\\s+nous\\s+avons|vous\\s+vous\\s+avez)(?:\\s+(?:pas|jamais))?\\s+${spelled(selfVerbs)}e?s?)`);
const selfForms: Record<string, string> = {
  "m'ai": "me suis", "t'as": "t'es", "s'a": "s'est", "s'ont": "se sont", "nous nous avons": "nous nous sommes", "vous vous avez": "vous vous êtes",
};
const reflexives = (text: string): Slip[] =>
  [...text.matchAll(reflexive)].map(([wrote, one, two]) => {
    const form = one ?? two;
    return { wrote, write: selfForms[form.toLowerCase().replace(/\s+/g, " ")] + wrote.slice(form.length) };
  });

// Words that have only one right form after each of these subjects.
const agreeing = [...goneWith, "né", "content", "fatigué", "intéressé", "occupé", "déçu", "étonné", "inquiet", "prêt", "situé", "fermé", "ouvert"];
const feminine = (word: string) => (word === "inquiet" ? "inquiète" : `${word}e`);
const toBe = "(est|était|sera|serait|sont|étaient|seront|seraient|sommes|étions)";
const how = "((?:\\s+(?:pas|jamais|plus|très|trop|vraiment|bien|déjà|aussi|un\\s+peu|assez|toujours|si))*)";
const agreement = rx(`(?:(elle|ils|elles|nous)|(?<=(?:^|[.!?,;:\\n]|${START}(?:mais|car|quand|donc|alors|et|que|puis|parce\\s+que))\\s*)((?:ma|ta|sa|la|cette|notre|votre|une)\\s+(?!plupart)\\p{L}+))(\\s+n'|\\s+ne\\s+|\\s+)${toBe}${how}\\s+(${spelled(agreeing)}e?s?)`);
/** Nouns that are feminine whatever stands before them: « notre » and « votre » don't tell. */
const women = /\s(?:mère|sœur|soeur|fille|femme|patronne|collègue|voisine|amie|cousine|tante|directrice|professeure|maison|voiture|ville|famille)$/iu;
function agreements(text: string): Slip[] {
  return [...text.matchAll(agreement)].flatMap(([wrote, pronoun, noun, joint, verb, adverbs, word]) => {
    if (noun && /^(?:notre|votre)/i.test(noun) && !women.test(noun)) return [];
    const plural = /^(?:ils|elles|nous)$/i.test(pronoun ?? "");
    if (plural !== /^(?:sont|étaient|seront|seraient|sommes|étions)$/i.test(verb)) return [];
    const base = [...agreeing].sort((a, b) => b.length - a.length).find((one) => bare(word).toLowerCase().startsWith(bare(one)))!;
    const right = plural ? (/^elles$/i.test(pronoun) ? [`${feminine(base)}s`] : /^ils$/i.test(pronoun) ? [`${base}s`] : [`${base}s`, `${feminine(base)}s`]) : [feminine(base)];
    // Only the ending counts here. Accents have a check of their own.
    if (right.some((form) => bare(form) === bare(word).toLowerCase())) return [];
    // « était pas » lost its « ne » too.
    const lost = !/n/i.test(joint) && /pas|jamais/i.test(adverbs);
    return [{ wrote, write: `${pronoun ?? noun}${lost ? (isVowel(verb) ? " n'" : " ne ") : joint}${verb}${adverbs} ${right[0]}` }];
  });
}

const negation = rx(`(?:(c')(est|était)|(j')(\\p{L}+)|(je|tu|ils?|elles?|on|ça)\\s+(?!ne${END}|n'|y${END})(\\p{L}+)|(ils?)\\s+y\\s+(a|avait)|(?<!ne\\s)(\\p{L}{3,})\\s+(est|était|sont|étaient))\\s+pas(?!\\s+(?:mal|à\\s+pas|après\\s+pas))`);
const negations = (text: string): Slip[] =>
  [...text.matchAll(negation)].flatMap(([wrote, ce, be, je, had, subject, verb, il, there, noun, was]) => {
    const [head, form] = ce ? ["ce", be] : je ? ["je", had] : subject ? [subject, verb] : il ? [il, `y ${there}`] : [noun, was];
    // Not a verb after all: « on y va, elle non pas ».
    if (/^(?:non|et|ou|mais)$/i.test(form)) return [];
    return [{ wrote, write: `${head} ${isVowel(form) ? "n'" : "ne "}${form} pas` }];
  });

const erVerbs = "mang parl travaill regard achet visit trouv commenc habit étudi oubli décid demand essay aim rencontr pens téléphon prépar gagn march écout utilis invit".split(" ");
const having = "(?:j'ai|tu\\s+as|il\\s+a|elle\\s+a|on\\s+a|nous\\s+avons|vous\\s+avez|ils\\s+ont|elles\\s+ont|j'avais|il\\s+avait|elle\\s+avait|on\\s+avait)";
const participle = rx(`(${having}(?:\\s+(?:pas|déjà|beaucoup|bien|aussi|toujours))?\\s+${oneOf(erVerbs)})er`);
const infinitive = rx(`((?:vais|vas|va|allons|allez|vont|peux|peut|pouvons|pouvez|peuvent|veux|veut|voulons|voulez|veulent|dois|doit|devons|devez|doivent|voudrais|pourrais)\\s+${oneOf(erVerbs)})ée?s?`);
const ending = (rule: RegExp, end: string) => (text: string): Slip[] => [...text.matchAll(rule)].map(([wrote, start]) => ({ wrote, write: start + end }));

/** « J'en ai assez des bruits », « on parle beaucoup des élections » is right, so only after these, or with these nouns. */
const quantity = rx(`(?:(?<=${HEAD}(?:ai|as|a|avons|avez|ont|avais|avait|avions|avaient|avec|acheté|mangé|vu|rencontré|connais|connaît)\\s+)(beaucoup|trop|tellement)\\s+(?:(des)\\s+(\\p{L}+)|(du)\\s+(temps|travail|bruit|monde|trafic|stress|plaisir|soleil|vent))|(?<!(?:parl|occup|dépend|rêv|souci|souvien|discut)\\p{L}*\\s+)(beaucoup)\\s+(des)\\s+(gens|personnes|choses)(?!\\s+(?:de|d'|du|des|avec|dans)))(?!\\s+(?:que|qu'|qui))`);
const quantities = (text: string): Slip[] =>
  [...text.matchAll(quantity)].map(([wrote, much, , many, , some, much2, , people]) => {
    const noun = many ?? some ?? people;
    return { wrote, write: `${much ?? much2} ${isVowel(noun) ? "d'" : "de "}${noun}` };
  });

/** « à le faire » and « de les voir » are right: a verb comes after. */
const nounsLikeVerbs = "quartier|métier|soir|centre|théâtre|livre|papier|dernier|premier|ministre|cadre|lecteur";
const contraction = new RegExp(`${START}([àÀ]|[dD]e)\\s+(les?)\\s+(?=(${nounsLikeVerbs})${END}|(?!(?:lui|leur|y|en|bien|mieux|tout|tous|toutes|plus|moins|faire|trop|a|ai|si|ne)${END}|\\p{L}*(?:er|ir|re|é|ée|és|ées)${END}))(\\p{L}+)`, "gu");
const contractions = (text: string): Slip[] =>
  [...text.matchAll(contraction)].flatMap(([, small, article, , noun]) => {
    // « à le hôtel » is flagged as a missing apostrophe.
    if (article === "le" && isVowel(noun)) return [];
    const to = small.toLowerCase() === "à";
    return [{ wrote: `${small} ${article} ${noun}`, write: `${article === "le" ? (to ? "au" : "du") : to ? "aux" : "des"} ${noun}` }];
  });

/** After « si » at the head of a sentence: elsewhere « je ne sais pas si je pourrais » is right. */
const imperfect: Record<string, string> = {
  serais: "étais", serait: "était", aurais: "avais", aurait: "avait", pourrais: "pouvais", pourrait: "pouvait", voudrais: "voulais", voudrait: "voulait",
  devrais: "devais", devrait: "devait", ferais: "faisais", ferait: "faisait", irais: "allais", irait: "allait", saurais: "savais", saurait: "savait",
  viendrais: "venais", viendrait: "venait", verrais: "voyais", verrait: "voyait", faudrait: "fallait", prendrais: "prenais", prendrait: "prenait",
  serions: "étions", aurions: "avions", pourrions: "pouvions", seriez: "étiez", auriez: "aviez", pourriez: "pouviez", voudriez: "vouliez",
  seraient: "étaient", auraient: "avaient", pourraient: "pouvaient", voudraient: "voulaient", feraient: "faisaient", iraient: "allaient",
};
const future = "serai|seras|sera|serons|serez|seront|aurai|auras|aura|aurons|aurez|auront|pourrai|pourras|pourra|pourrons|pourrez|pourront|ferai|feras|fera|irai|iras|ira|viendrai|viendras|viendra|viendrez";
const si = rx(`(?<=(?:^|[.!?\\n]|${START}(?:mais|car|donc|parce\\s+que),?)\\s*)((?:si\\s+|s')(?:(?:je|tu|ils?|elles?|on|nous|vous)\\s+(?:n(?:e\\s+|'))?|j'(?!n)|je\\s+n'))(${[...Object.keys(imperfect), ...future.split("|")].join("|")}|(?!(?:prefer|esper|consider|gener|suger|toler|oper))\\p{L}{2,}er(?:ais|ait|ions|iez|aient))`);
const conditions = (text: string): Slip[] =>
  [...text.matchAll(si)].map(([wrote, start, verb]) => {
    const form = imperfect[verb.toLowerCase()];
    if (!form) return { wrote };
    const [vowel, joint] = [isVowel(form), start.toLowerCase()];
    return { wrote, write: vowel ? `${joint.replace(/je\s+$/, "j'").replace(/ne\s+$/, "n'")}${form}` : `${joint.replace(/j'$/, "je ").replace(/n'$/, "ne ")}${form}` };
  });

const subjunctives: Record<string, string> = {
  suis: "sois", es: "sois", est: "soit", sommes: "soyons", êtes: "soyez", sont: "soient", ai: "aie", as: "aies", a: "ait", avons: "ayons", avez: "ayez", ont: "aient",
  vais: "aille", vas: "ailles", va: "aille", allons: "allions", allez: "alliez", vont: "aillent", fait: "fasse", faisons: "fassions", faites: "fassiez", font: "fassent",
  peut: "puisse", pouvons: "puissions", pouvez: "puissiez", peuvent: "puissent", sait: "sache", savez: "sachiez", savent: "sachent",
  vient: "vienne", venez: "veniez", prend: "prenne", prenez: "preniez", part: "parte", partez: "partiez", comprend: "comprenne", dit: "dise", finit: "finisse",
};
/** The same for « je » and « tu » in the indicative. */
const shared: Record<string, string> = { fais: "fasse", peux: "puisse", sais: "sache", viens: "vienne", prends: "prenne", pars: "parte", comprends: "comprenne", dis: "dise", finis: "finisse" };
const asking = "(?:veux|veut|voulons|voulez|veulent|voudrais|voudrait|aimerais|aimerait|faut|faudrait|souhaite|préfère|(?:est|était|serait)\\s+(?:très\\s+|plus\\s+)?(?:important|nécessaire)|pour|avant|afin|(?<=(?:^|[.!?,\\n])\\s*)bien)";
const subjunctive = rx(`((?:${asking}|jusqu'à\\s+ce)\\s+(?:que\\s+|qu'))(c'|j'|(?:je|tu|ils?|elles?|on|nous|vous|ça|tout\\s+le\\s+monde|(?:mon|ma|mes|le|la|les|son|sa|ses|ton|ta|tes|notre|nos|votre|vos)\\s+\\p{L}+)\\s+)(n'|ne\\s+)?(${oneOf([...Object.keys(subjunctives), ...Object.keys(shared)])})`);
const wishes = (text: string): Slip[] =>
  [...text.matchAll(subjunctive)].map(([wrote, start, subject, not = "", verb]) => {
    const key = verb.toLowerCase();
    const form = subjunctives[key] ?? shared[key] + (/^tu/i.test(subject) ? "s" : "");
    const vowel = isVowel(form);
    const who = /^c'/i.test(subject) ? "ce " : /^j(?:'|e\s)/i.test(subject) ? (vowel && !not ? "j'" : "je ") : subject;
    return { wrote, write: `${start}${who}${not && (vowel ? "n'" : "ne ")}${form}` };
  });

/** Living, working or waiting that still goes on. « Je n'ai pas travaillé depuis un an » is right, and so is a count of things done. */
const count = "(?:\\d+|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|quelques|plusieurs|longtemps)";
const depuis = rx(`(?:j'ai|tu\\s+as|il\\s+a|elle\\s+a|on\\s+a|nous\\s+avons|ils\\s+ont|elles\\s+ont)\\s+(?:habité|vécu|travaillé|étudié|attendu)(?:\\s+(?!${count}${END}|des${END})[\\p{L}']+){0,4}\\s+depuis\\s+${count}`);

const hoping = new RegExp(`${HEAD}(esp(?:è|e|é)r(?:e|es|ons|ez|ent))\\s+(?:de\\s+|d')((?:(?:te|vous|le|la|les|me|nous)\\s+)?(?!(?:mère|père|frère)${END})\\p{L}+(?:er|ir|re|oir))${END}`, "giu");
const years = "(?:\\d{1,2}|(?:vingt|trente|quarante|cinquante|soixante)(?:-\\p{L}+|\\s+et\\s+un)?|dix-\\p{L}+|quinze|seize)";
const age = rx(`(je\\s+suis|j'étais|tu\\s+es|il\\s+est|elle\\s+est|il\\s+était|elle\\s+était)\\s+(${years}\\s+ans)(?!\\s+(?:plus|moins|de))`);
const aged: Record<string, string> = { "je suis": "j'ai", "j'étais": "j'avais", "tu es": "tu as", "il est": "il a", "elle est": "elle a", "il était": "il avait", "elle était": "elle avait" };
const country = rx("en\\s+(Canada|Québec|Mexique|Maroc|Portugal|Japon|Brésil|Sénégal|Cameroun|Liban|Vietnam)");

/** « tu » and « vous » to one person. « Toi et Marc, vous venez ? » is right, so a sentence with « et » between people is left alone. */
const familiar = /(?<![\p{L}\p{N}'-])(?:(?:tu|te|toi|ton|ta|tes)(?![\p{L}\p{N}'-])|t'(?=\p{L}))/iu;
const polite = /(?<![\p{L}\p{N}'-])(?:vous|votre|vos)(?![\p{L}\p{N}'-])/iu;
function addresses(text: string): Slip[] {
  const own = text.replace(/s'il (?:te|vous) pla[iî]t/giu, "");
  const sentences = own.split(/[.!?\n]+/u);
  const formal = /^\s*(?:bonjour\s+)?(?:madame|monsieur)(?!\p{L})/iu.test(text);
  if (formal && familiar.test(own) && polite.test(own)) return [{ wrote: familiar.exec(own)![0].toLowerCase() }];
  const mixed = sentences.find((one) => familiar.test(one) && polite.test(one) && !/(?<!\p{L})et(?!\p{L})/iu.test(one));
  return mixed ? [{ wrote: familiar.exec(mixed)![0].toLowerCase() }] : [];
}

const rules: [GrammarRule, (text: string) => Slip[]][] = [
  ["auxiliary", auxiliaries],
  ["reflexive", reflexives],
  ["participle", ending(participle, "é")],
  ["infinitive", ending(infinitive, "er")],
  ["agreement", agreements],
  ["negation", negations],
  ["quantity", quantities],
  ["contraction", contractions],
  ["si", conditions],
  ["subjunctive", wishes],
  ["depuis", (text) => [...text.matchAll(depuis)].map(([wrote]) => ({ wrote }))],
  ["espérer", (text) => [...text.matchAll(hoping)].map(([wrote, hope, rest]) => ({ wrote, write: `${hope} ${rest}` }))],
  ["age", (text) => [...text.matchAll(age)].map(([wrote, who, time]) => ({ wrote, write: `${aged[who.toLowerCase().replace(/\s+/g, " ")]} ${time}` }))],
  ["country", (text) => [...text.matchAll(country)].map(([wrote, name]) => ({ wrote, write: `au ${name}` }))],
];
/** Of one kind, the first ones are enough to see the rule. */
const MOST = 3;
const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

/** `text` with straight apostrophes and composed accents. `message`: it is written to someone. */
export function grammarSlips(text: string, message: boolean): GrammarSlips[] {
  const seen: string[] = [];
  const all = rules.map(([rule, find]) => {
    const found = find(text)
      .map(({ wrote, write }): Slip => ({ wrote: tidy(wrote), ...(write && { write: tidy(write) }) }))
      // « ma patronne était pas content » is one thing to correct, not two.
      .filter(({ wrote }) => !seen.some((other) => other.includes(wrote.toLowerCase())) && seen.push(wrote.toLowerCase()));
    return { rule, found: found.slice(0, MOST) };
  });
  if (message) all.push({ rule: "address", found: addresses(text) });
  return all.filter(({ found }) => found.length > 0);
}
