/**
 * A few mistakes that B1 learners make and the course teaches, found by their shape alone. Each rule would rather miss a
 * mistake than flag right French: whatever has a right reading is left out.
 */

export type GrammarRule =
  | "auxiliary" | "reflexive" | "agreement" | "negation" | "participle" | "infinitive" | "quantity" | "contraction" | "si"
  | "subjunctive" | "depuis" | "espérer" | "age" | "country" | "address";
/** `write`: the right form, only where all of it is certain. Without it, the page names the rule and points at the place. */
export type Slip = { wrote: string; write?: string };
export type GrammarSlips = { rule: GrammarRule; found: Slip[] };

const START = "(?<![\\p{L}\\p{N}'-])";
const END = "(?![\\p{L}\\p{N}'-])";
const rx = (source: string) => new RegExp(START + source + END, "giu");
const bare = (word: string) => word.normalize("NFD").replace(/\p{M}/gu, "");
/** Where a word begins, an apostrophe before it or not. */
const HEAD = "(?<![\\p{L}\\p{N}-])";
/** An « h » that takes an apostrophe before it: « d'habitants », but « de haricots ». Any other « h » may be of either kind. */
const softH = /^h(?:abi|armon|eur(?:e|eu)|ommes?$|omma|ôte|otel|ist|iver|uma|umi|umeur|umour|onn|onor|or(?!s)|ôpi|opital|ospit|uil|erb|érit|ygi|ebdo|ébe|ésit)/i;
const isVowel = (word: string) => /^(?:[aeiouàâéèêëîïôûœæ]|y(?:$|\s|eux))/i.test(word) || softH.test(word);
const unsure = (word: string) => /^[hy]/i.test(word) && !isVowel(word);
/** Puts words together: « je » and « ai » make « j'ai ». */
const join = (...words: (string | false | undefined)[]) =>
  words.filter((word): word is string => !!word).map((word, i, all) => (all[i + 1] === undefined ? word : /^(?:je|ne|me|te|se|ce|que)$/i.test(word) && isVowel(all[i + 1]) ? `${word.slice(0, -1)}'` : `${word} `)).join("");

/** The persons that a form of a verb can go with: 1 « je », 2 « tu », 3 « il », 4 « nous », 5 « vous », 6 « ils ». */
function personsOf(verb: string): number[] {
  if (/^(?:ai|suis|vais)$/i.test(verb)) return [1];
  if (/^(?:as|es|vas)$/i.test(verb)) return [2];
  if (/(?:ons|sommes)$/i.test(verb)) return [4];
  if (/(?:ez|êtes|faites)$/i.test(verb)) return [5];
  if (/(?:ont|aient|[^i]ent)$/i.test(verb)) return [6];
  return /[sx]$/i.test(verb) ? [1, 2] : [3];
}
const personOf = (subject: string) => (/^j/i.test(subject) ? 1 : /^tu$/i.test(subject) ? 2 : /^nous$/i.test(subject) ? 4 : /^vous$/i.test(subject) ? 5 : /^(?:ils|elles|(?:mes|tes|ses|les|nos|vos)\s.*)$/i.test(subject) ? 6 : 3);
/** « ils a » is a mistake of its own, and swapping one word would leave it there. */
const agree = (subject: string, verb: string) => personsOf(verb).includes(personOf(subject));
/** « l'ami avec elle », « Paul et elles »: the pronoun alone is not the subject. */
const notAlone = (text: string, at: number, pronoun: string) =>
  /^elles?$/i.test(pronoun) && new RegExp(`${HEAD}(?:avec|pour|chez|sans|à|comme|d'${/s$/i.test(pronoun) ? "|et|ou" : ""})\\s*$`, "iu").test(text.slice(0, at));

/** The ending of a past form after « être » with this subject, the learner's own where it can be right. Undefined when it isn't certain. */
function endingFor(subject: string, typed: string, adverb: string): string | undefined {
  const any = ["", "e", "s", "es"];
  const can = ({ je: ["", "e"], "j'": ["", "e"], tu: ["", "e"], il: [""], elle: ["e"], nous: ["s", "es"], ils: ["s"], elles: ["es"] }[subject.toLowerCase()] ?? any)
    .filter((end) => (/^tous$/i.test(adverb) ? end === "s" : /^toutes$/i.test(adverb) ? end === "es" : true));
  return can.includes(typed.toLowerCase()) ? typed.toLowerCase() : can[0];
}
/** « pas » or « jamais » whose « ne » is missing. */
const needsNe = (ne: string | undefined, adverb: string) => !!ne || /^(?:pas|jamais)$/i.test(adverb);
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
const between = "(?:\\s+(pas|jamais|déjà|aussi|toujours|bien|enfin|tous|toutes|vite|souvent))?";

const who = "(?:(j')|(je|tu|ils?|elles?|on|nous|vous)\\s+)";
const auxiliary = rx(`(?:${who})?(n'|ne\\s+)?(y\\s+)?${oneOf(Object.keys(etre)).replace("(?:", "(")}${between}\\s+(${spelled(goneWith)}e?s?)(?!\\s+pris${END})`);
function auxiliaries(text: string): Slip[] {
  return [...text.matchAll(auxiliary)].flatMap((match) => {
    const [wrote, j, pronoun, ne, y, verb, adverb = "", participle] = match;
    // « avoir partie liée »
    if (/^partie/i.test(participle)) return [];
    const subject = j ? "je" : pronoun;
    // « Marie a allé »: the form depends on who it is. « Il y a arrivé » needs more than another verb.
    if (!subject || !agree(subject, verb) || (y && /^il$/i.test(subject)) || notAlone(text, match.index, subject)) return [{ wrote }];
    const stem = goneWith.find((word) => bare(participle).toLowerCase().startsWith(bare(word)))!;
    const end = endingFor(subject, participle.slice(stem.length), adverb);
    if (end === undefined) return [{ wrote }];
    return [{ wrote, write: join(subject.toLowerCase(), needsNe(ne, adverb) && "ne", y && "y", etre[verb.toLowerCase()], adverb, stem + end) }];
  });
}

/** With these, « se » is the person who is levé, couché...: the past form always agrees. « Elle s'est acheté un livre » doesn't. */
const selfVerbs = "levé couché promené habillé amusé marié reposé inscrit trompé réveillé dépêché".split(" ");
const selfSure = [...selfVerbs, "rencontré"];
const reflexive = rx(`(?:${who})?(ne\\s+)?(?:(m'ai|s'a|s'ont)${between}\\s+(\\p{L}+)|((?<=tu\\s+(?:ne\\s+)?)t'as|(?<=nous\\s+)nous\\s+avons|(?<=vous\\s+)vous\\s+avez)${between}\\s+(${spelled(selfVerbs)}e?s?))`);
const selfForms: Record<string, [string, string, number]> = {
  "m'ai": ["me", "suis", 1], "t'as": ["te", "es", 2], "s'a": ["se", "est", 3], "s'ont": ["se", "sont", 6], "nous avons": ["nous", "sommes", 4], "vous avez": ["vous", "êtes", 5],
};
const reflexives = (text: string): Slip[] =>
  [...text.matchAll(reflexive)].map((match) => {
    const [wrote, j, pronoun, ne, one, adverb1, word1, two, adverb2, word2] = match;
    const [subject, adverb, word] = [j ? "je" : pronoun, adverb1 ?? adverb2 ?? "", word1 ?? word2];
    const [self, verb, person] = selfForms[(one ?? two).toLowerCase().replace(/\s+/g, " ")];
    const stem = selfSure.find((form) => bare(word).toLowerCase().startsWith(bare(form)) && /^e?s?$/i.test(word.slice(form.length)));
    const end = stem && subject && endingFor(subject, word.slice(stem.length), adverb);
    if (!stem || !subject || end === undefined || personOf(subject) !== person || notAlone(text, match.index, subject)) return { wrote };
    return { wrote, write: join(subject.toLowerCase(), needsNe(ne, adverb) && "ne", self, verb, adverb, stem + end) };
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
  return [...text.matchAll(agreement)].flatMap((match) => {
    const [wrote, pronoun, noun, joint, verb, adverbs, word] = match;
    // « votre collègue » can be a man.
    if (noun && /^(?:notre|votre)/i.test(noun) && (!women.test(noun) || /collègue$/i.test(noun))) return [];
    // « Des idées nous sont venues »: « nous » is not who came.
    if (!agree(pronoun ?? "elle", verb) || (pronoun && notAlone(text, match.index, pronoun))) return [];
    const plural = /^(?:ils|elles|nous)$/i.test(pronoun ?? "");
    const base = [...agreeing].sort((a, b) => b.length - a.length).find((one) => bare(word).toLowerCase().startsWith(bare(one)))!;
    const right = plural ? (/^elles$/i.test(pronoun) ? [`${feminine(base)}s`] : /^ils$/i.test(pronoun) ? [`${base}s`] : [`${base}s`, `${feminine(base)}s`]) : [feminine(base)];
    // Only the ending counts here. Accents have a check of their own.
    if (right.some((form) => bare(form) === bare(word).toLowerCase())) return [];
    // « était pas » lost its « ne » too.
    const lost = !/n/i.test(joint) && /pas|jamais/i.test(adverbs);
    // « ma problème » would stay as it is.
    if (noun && !women.test(noun)) return [{ wrote }];
    return [{ wrote, write: `${pronoun ?? noun}${lost ? (isVowel(verb) ? " n'" : " ne ") : joint}${verb}${adverbs} ${right[0]}` }];
  });
}

const negation = rx(`(?:(c')(est|était)|(j')(\\p{L}+)|(je|tu|ils?|elles?|on|ça)\\s+(?!ne${END}|n'|y${END})(\\p{L}+)|(ils?)\\s+y\\s+(a|avait)|(?<!ne\\s)(\\p{L}{3,})\\s+(est|était|sont|étaient))\\s+pas(?!\\s+(?:mal|à\\s+pas|après\\s+pas))`);
const negations = (text: string): Slip[] =>
  [...text.matchAll(negation)].flatMap(([wrote, ce, be, je, had, subject, verb, il, there, noun, was]) => {
    const [head, form] = ce ? ["ce", be] : je ? ["je", had] : subject ? [subject, verb] : il ? [il, `y ${there}`] : [noun, was];
    // Not a verb after all: « on y va, elle non pas ».
    if (/^(?:non|et|ou|mais|me|te|se|le|la|les|lui|leur|nous|vous|en)$/i.test(form)) return [];
    // « je hais » takes no apostrophe, and « ils est » needs more than « ne ».
    if (unsure(form) || (subject && /^(?:ai|as|a|ont|suis|es|est|sont)$/i.test(form) && !agree(subject, form))) return [{ wrote }];
    return [{ wrote, write: join(head, "ne", form, "pas") }];
  });

const erVerbs = "mang parl travaill regard achet visit trouv commenc habit étudi oubli décid demand essay aim rencontr pens téléphon prépar gagn march écout utilis invit".split(" ");
const having = "(?:j'ai|tu\\s+as|il\\s+a|elle\\s+a|on\\s+a|nous\\s+avons|vous\\s+avez|ils\\s+ont|elles\\s+ont|j'avais|il\\s+avait|elle\\s+avait|on\\s+avait)";
const participle = rx(`(${having})((?:\\s+(?:pas|déjà|beaucoup|bien|aussi|toujours))?)\\s+(${oneOf(erVerbs)})er`);
const participles = (text: string): Slip[] =>
  [...text.matchAll(participle)].map((match) => {
    const [wrote, start, adverb, verb] = match;
    // « les pommes que j'ai mangées », « quels films tu as regardés »: what stands before decides the ending.
    const before = text.slice(0, match.index).split(/[.!?\n]/).at(-1)!;
    if (/(?<!parce |est-ce )que\s+$|(?<!\p{L})(?:quel|combien)/iu.test(before)) return { wrote };
    const ne = /pas/i.test(adverb) ? start.replace(/^j'/i, "je ").replace(/\s+(?=\S+$)/, " n'") : start;
    return { wrote, write: `${ne}${adverb} ${verb}é` };
  });
const infinitive = rx(`((?:vais|vas|va|allons|allez|vont|peux|peut|pouvons|pouvez|peuvent|veux|veut|voulons|voulez|veulent|dois|doit|devons|devez|doivent|voudrais|pourrais)\\s+${oneOf(erVerbs)})ée?s?`);
const infinitives = (text: string): Slip[] => [...text.matchAll(infinitive)].map(([wrote, start]) => ({ wrote, write: `${start}er` }));

/** « J'en ai assez des bruits », « on parle beaucoup des élections » is right, so only after these, or with these nouns. */
const quantity = rx(`(?:(?<=${HEAD}(?:ai|as|a|avons|avez|ont|avais|avait|avions|avaient|avec|acheté|mangé|vu|rencontré|connais|connaît)\\s+)(beaucoup|trop|tellement)\\s+(?:(des)\\s+(?!(?:meilleur|principa|plus|autres|premi|derni))(\\p{L}+)(?!(?:\\s+\\p{L}+)?\\s+(?:de|du|des)${END}|(?:\\s+\\p{L}+)?\\s+d')|(du)\\s+(temps|travail|bruit|monde|trafic|stress|plaisir|soleil|vent))|(?<!(?:parl|occup|dépend|rêv|souci|souvien|discut)\\p{L}*\\s+)(beaucoup)\\s+(des)\\s+(gens|personnes|choses)(?!\\s+(?:de|d'|du|des|avec|dans)))(?!\\s+(?:que|qu'|qui))`);
const quantities = (text: string): Slip[] =>
  [...text.matchAll(quantity)].map(([wrote, much, , many, , some, much2, , people]) => {
    const noun = many ?? some ?? people;
    if (unsure(noun)) return { wrote };
    return { wrote, write: `${much ?? much2} ${isVowel(noun) ? "d'" : "de "}${noun}` };
  });

/** « à le faire » and « de les voir » are right: a verb comes after. */
const nounsLikeVerbs = "quartier|métier|soir|centre|théâtre|livre|papier|dernier|premier|ministre|cadre|lecteur";
const contraction = new RegExp(`${START}([àÀ]|[dD]e)\\s+(les?)\\s+(?=(${nounsLikeVerbs})${END}|(?!(?:lui|leur|y|en|bien|mieux|tout|tous|toutes|plus|moins|faire|trop|a|ai|si|ne|toujours|jamais|souvent|encore|déjà|vite|vraiment|aussi)${END}|\\p{L}+ment\\s+\\p{L}+(?:er|ir|re)${END}|\\p{L}*(?:er|ir|re|é|ée|és|ées)${END}))(\\p{L}+)`, "gu");
const contractions = (text: string): Slip[] =>
  [...text.matchAll(contraction)].flatMap(([, small, article, , noun]) => {
    // « à le hôtel » is flagged as a missing apostrophe.
    if (article === "le" && isVowel(noun)) return [];
    if (article === "le" && unsure(noun)) return [{ wrote: `${small} ${article} ${noun}` }];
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
/** « si » and who. Verbs in « -er » only from the list: « si je recuperais » without its accents is an imparfait, not a conditional. */
const si = rx(`(?<=(?:^|[.!?\\n]|${START}(?:mais|car|donc|parce\\s+que),?)\\s*)(?:si\\s+|s')${who}(n'|ne\\s+)?(${[...Object.keys(imperfect), ...future.split("|")].join("|")}|${oneOf(erVerbs)}er(?:ais|ait|ions|iez|aient))(?:\\s+(pas|jamais))?`);
const conditions = (text: string): Slip[] =>
  [...text.matchAll(si)].map(([wrote, j, pronoun, ne, verb, adverb = ""]) => {
    const form = imperfect[verb.toLowerCase()];
    const subject = j ? "je" : pronoun.toLowerCase();
    if (!form || !agree(subject, verb)) return { wrote };
    return { wrote, write: `${/^ils?$/.test(subject) ? "s'" : "si "}${join(subject, needsNe(ne, adverb) && "ne", form, adverb)}` };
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
const subjunctive = rx(`(${asking}|jusqu'à\\s+ce)\\s+(?:que\\s+|qu')(c'|j'|(?:je|tu|ils?|elles?|on|nous|vous|ça|tout\\s+le\\s+monde|(?:mon|ma|mes|le|la|les|son|sa|ses|ton|ta|tes|notre|nos|votre|vos)\\s+\\p{L}+)\\s+)(n'|ne\\s+)?(${oneOf([...Object.keys(subjunctives), ...Object.keys(shared)])})(?:\\s+(pas|jamais))?`);
const wishes = (text: string): Slip[] =>
  [...text.matchAll(subjunctive)].map(([wrote, start, subject, ne, verb, adverb = ""]) => {
    const key = verb.toLowerCase();
    const form = subjunctives[key] ?? shared[key] + (/^tu/i.test(subject) ? "s" : "");
    const who = /^c'/i.test(subject) ? "ce" : /^j(?:'|e\s)/i.test(subject) ? "je" : tidy(subject);
    if (!agree(who, verb) || (who === "ce" && !needsNe(ne, adverb) && isVowel(form))) return { wrote };
    return { wrote, write: `${start} ${join("que", who, needsNe(ne, adverb) && "ne", form, adverb)}` };
  });

/** Living, working or waiting that still goes on. « Je n'ai pas travaillé depuis un an » is right, and so are « j'ai travaillé dur depuis... » and a count of things done. */
const count = "(?:\\d+|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|quelques|plusieurs|longtemps)";
const place = `(?:\\s+(?!(?:${count}|des|et|beaucoup)${END})[\\p{L}'-]+){1,3}`;
const depuis = rx(`(?:j'ai|tu\\s+as|il\\s+a|elle\\s+a|on\\s+a|nous\\s+avons|ils\\s+ont|elles\\s+ont)\\s+(?:(?:habité|vécu)(?:\\s+(?:ici|là-bas|ensemble|(?:à|au|aux|en|dans|chez|avec)${place}))?|(?:travaillé|étudié)(?:\\s+(?:ici|là-bas|(?:au|dans|chez|comme)${place}))?|étudié\\s+(?:le\\s+français|l'anglais|à${place})|attendu(?:\\s+ici)?)\\s+depuis\\s+${count}`);

const hoping = new RegExp(`${HEAD}(esp(?:è|e|é)r(?:e|es|ons|ez|ent))\\s+(?:de\\s+|d')((?:(?:te|vous|le|la|les|me|nous)\\s+)?(?:\\p{L}+(?:er|ir)|être|(?:re)?faire|(?:ap|com|re)?prendre|re?lire|lire|(?:d|r)?écrire|(?:re)?dire|(?:sur)?vivre|(?:re|per|pro)?mettre|rendre|vendre|attendre|entendre|répondre|suivre|(?:re)?connaître|boire|perdre|conduire|construire|croire|plaire|rejoindre))${END}`, "giu");
const years = "(?:\\d{1,2}|(?:vingt|trente|quarante|cinquante|soixante)(?:-\\p{L}+|\\s+et\\s+un)?|dix-\\p{L}+|quinze|seize)";
const age = rx(`(je\\s+suis|j'étais|tu\\s+es|il\\s+est|elle\\s+est|il\\s+était|elle\\s+était)\\s+(${years}\\s+ans)(?!\\s+(?:plus|moins|de|trop|avant|après|en))`);
const aged: Record<string, string> = { "je suis": "j'ai", "j'étais": "j'avais", "tu es": "tu as", "il est": "il a", "elle est": "elle a", "il était": "il avait", "elle était": "elle avait" };
const country = rx("en\\s+(Canada|Québec|Mexique|Maroc|Portugal|Japon|Brésil|Sénégal|Cameroun|Liban|Vietnam)");

/** « tu » and « vous » to one person. « Le ton de votre lettre » is a noun. */
const familiar = /(?<![\p{L}\p{N}'-])(?:(?:tu|te|toi|(?<!(?:le|du|un|de|au|ce|bon|même|quel|autre)\s+)ton|ta|tes)(?![\p{L}\p{N}'-])|t'(?=\p{L}))/iu;
const polite = /(?<![\p{L}\p{N}'-])(?:vous|votre|vos)(?![\p{L}\p{N}'-])/iu;
/** To a friend, « vous » can be several people almost anywhere: « viens avec ta femme, je vous invite ». Left is what one writes to one person. */
const oneReader = rx("je\\s+(?:t'(?:écris|appelle|envoie\\s+ce\\s+message|envoie\\s+ce\\s+mail)|te\\s+contacte)\\s+pour\\s+vous\\s+(?:informer|dire|demander|annoncer|remercier|prévenir|expliquer|parler|raconter)");
const several = /(?<!\p{L})(?:et|tous|toutes|deux|ensemble|famille|parents|enfants|les|mes)(?!\p{L})/iu;
function addresses(text: string): Slip[] {
  const own = text.replace(/s'il (?:te|vous) pla[iî]t/giu, "");
  const formal = /^\s*(?:bonjour\s+)?(?:madame|monsieur)(?!\p{L})/iu.test(text);
  if (formal && familiar.test(own) && polite.test(own)) return [{ wrote: familiar.exec(own)![0].toLowerCase() }];
  return own.split(/[.!?\n]+/u).some((one) => one.search(oneReader) >= 0 && !several.test(one)) ? [{ wrote: "t'" }] : [];
}

const rules: [GrammarRule, (text: string) => Slip[]][] = [
  ["auxiliary", auxiliaries],
  ["reflexive", reflexives],
  ["participle", participles],
  ["infinitive", infinitives],
  ["agreement", agreements],
  ["quantity", quantities],
  ["contraction", contractions],
  ["si", conditions],
  ["subjunctive", wishes],
  // After the rules that put « ne » back themselves.
  ["negation", negations],
  ["depuis", (text) => [...text.matchAll(depuis)].map(([wrote]) => ({ wrote }))],
  ["espérer", (text) => [...text.matchAll(hoping)].map(([wrote, hope, rest]) => ({ wrote, write: `${/(?:ons|ez)$/i.test(hope) ? "espér" : "espèr"}${hope.slice(5).toLowerCase()} ${rest}` }))],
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
