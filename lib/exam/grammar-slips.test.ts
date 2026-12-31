import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { content } from "@/lib/content";
import { grammarSlips } from "./grammar-slips";

const found = (text: string, message = false) =>
  grammarSlips(text, message).flatMap(({ rule, found }) => found.map(({ wrote, write }) => `${rule}: ${wrote}${write ? ` > ${write}` : ""}`));

test.each([
  // What the learner critic wrote.
  ["Hier soir j'ai allé au travail en bus.", "auxiliary: j'ai allé > je suis allé"],
  ["Le bus était en retard. Ma patronne était pas content.", "agreement: Ma patronne était pas content > Ma patronne n'était pas contente"],
  ["Il y avait beaucoup des clients.", "quantity: beaucoup des clients > beaucoup de clients"],
  ["J'espère de te voir.", "espérer: espère de te voir > espère te voir"],
  ["La nourriture, c'est pas bon.", "negation: c'est pas > ce n'est pas"],
  // The others that the course teaches.
  ["Nous avons arrivés tard.", "auxiliary: Nous avons arrivés > nous sommes arrivés"],
  // Every form that the page shows as right agrees with its subject, and keeps « ne ».
  ["Elle a allé au marché.", "auxiliary: Elle a allé > elle est allée"],
  ["Elles ont venu hier.", "auxiliary: Elles ont venu > elles sont venues"],
  ["Nous avons arrivé tard.", "auxiliary: Nous avons arrivé > nous sommes arrivés"],
  ["Ils ont tous parti.", "auxiliary: Ils ont tous parti > ils sont tous partis"],
  ["J'ai pas allé.", "auxiliary: J'ai pas allé > je ne suis pas allé"],
  ["J'y ai jamais allée.", "auxiliary: J'y ai jamais allée > je n'y suis jamais allée"],
  ["Elle n'a pas venu.", "auxiliary: Elle n'a pas venu > elle n'est pas venue"],
  ["Je avais parti.", "auxiliary: Je avais parti > j'étais parti"],
  ["Elle s'a pas levé.", "reflexive: Elle s'a pas levé > elle ne s'est pas levée"],
  ["Elle s'a inscrit.", "reflexive: Elle s'a inscrit > elle s'est inscrite"],
  ["Tu t'as levé tôt.", "reflexive: Tu t'as levé > tu t'es levé"],
  ["J'ai pas manger.", "participle: J'ai pas manger > je n'ai pas mangé"],
  ["Si il serait là, on irait.", "si: Si il serait > s'il était"],
  ["Si j'aurais pas faim, je partirais.", "si: Si j'aurais pas > si je n'avais pas"],
  ["Il faut que il est là.", "subjunctive: faut que il est > faut qu'il soit"],
  ["J'espere de venir.", "espérer: espere de venir > espère venir"],
  ["J'ai rencontré beaucoup des hommes.", "quantity: beaucoup des hommes > beaucoup d'hommes"],
  // No form where it depends on what the check can't know.
  ["Marie a allé au marché.", "auxiliary: a allé"],
  ["Ils a venu.", "auxiliary: Ils a venu"],
  ["Mon frère et elles ont venu.", "auxiliary: elles ont venu"],
  ["Il y a arrivé un accident.", "auxiliary: Il y a arrivé"],
  ["Elle s'a acheté une robe.", "reflexive: Elle s'a acheté"],
  ["La réunion est fermé.", "agreement: La réunion est fermé"],
  ["Les pommes que j'ai manger.", "participle: j'ai manger"],
  ["Si je serait riche, je voyagerais.", "si: Si je serait"],
  ["Je veux que tu est là.", "subjunctive: veux que tu est"],
  ["Je hais pas ça.", "negation: Je hais pas"],
  ["Je n'ai pas venu.", "auxiliary: Je n'ai pas venu > je ne suis pas venu"],
  ["Elle a pas resté longtemps, elle a devenue médecin.", "auxiliary: elle a devenue > elle est devenue"],
  ["Je m'ai levé tôt.", "reflexive: Je m'ai levé > je me suis levé"],
  ["Ils s'ont rencontrés à Lyon.", "reflexive: Ils s'ont rencontrés > ils se sont rencontrés"],
  ["Nous nous avons promené.", "reflexive: Nous nous avons promené > nous nous sommes promenés"],
  ["Elle est allé au marché.", "agreement: Elle est allé > Elle est allée"],
  ["Ils sont parti hier.", "agreement: ils sont parti > ils sont partis"],
  ["Elles étaient très fatigués.", "agreement: Elles étaient très fatigués > Elles étaient très fatiguées"],
  ["J'ai manger au restaurant.", "participle: J'ai manger > J'ai mangé"],
  ["Je vais mangé chez toi.", "infinitive: vais mangé > vais manger"],
  ["Je suis pas d'accord.", "negation: Je suis pas > Je ne suis pas"],
  ["Il y a pas de bus.", "negation: Il y a pas > Il n'y a pas"],
  ["Beaucoup des gens pensent ça.", "quantity: Beaucoup des gens > Beaucoup de gens"],
  ["J'ai trop des amis.", "quantity: trop des amis > trop d'amis"],
  ["Je vais à le travail.", "contraction: à le travail > au travail"],
  ["Je parle de les vacances.", "contraction: de les vacances > des vacances"],
  ["Je rentre à le soir.", "contraction: à le soir > au soir"],
  ["Si j'aurais le temps, je viendrais.", "si: Si j'aurais > si j'avais"],
  ["Si je serais riche, je voyagerais.", "si: Si je serais > si j'étais"],
  ["Si tu mangerais mieux, ça irait.", "si: Si tu mangerais"],
  ["S'il fera beau, on sort.", "si: S'il fera"],
  ["Je veux que tu es là.", "subjunctive: veux que tu es > veux que tu sois"],
  ["Il faut que je fais vite.", "subjunctive: faut que je fais > faut que je fasse"],
  ["Il faut que tu peux venir.", "subjunctive: faut que tu peux > faut que tu puisses"],
  ["Je voudrais qu'il vient.", "subjunctive: voudrais qu'il vient > voudrais qu'il vienne"],
  ["Pour que tout le monde peut voter.", "subjunctive: Pour que tout le monde peut > Pour que tout le monde puisse"],
  ["J'ai habité à Brampton depuis trois ans.", "depuis: J'ai habité à Brampton depuis trois"],
  ["Je suis 31 ans.", "age: Je suis 31 ans > j'ai 31 ans"],
  ["J'habite en Canada.", "country: en Canada > au Canada"],
])("%s", (text, slip) => {
  expect(found(text).map((one) => one.toLowerCase())).toContain(slip.toLowerCase());
});

test("one mistake is named once, with one right form", () => {
  expect(found("Si j'aurais pas faim, je partirais. Il faut que je suis pas en retard. J'ai pas allé. J'ai pas manger.")).toEqual([
    "auxiliary: J'ai pas allé > je ne suis pas allé",
    "participle: J'ai pas manger > je n'ai pas mangé",
    "si: Si j'aurais pas > si je n'avais pas",
    "subjunctive: faut que je suis pas > faut que je ne sois pas",
  ]);
});

test("« tu » and « vous » to one person, only in a message", () => {
  const mixed = "Bonjour Madame Tremblay,\nJe t'écris pour vous informer que je suis malade.";
  expect(found(mixed, true)).toEqual(["address: t'"]);
  expect(found(mixed)).toEqual([]);
  expect(found("Salut Léa,\nJe t'écris pour vous informer que je suis malade.", true)).toEqual(["address: t'"]);
  expect(found("Madame,\nJe te remercie pour votre message.", true)).toEqual(["address: te"]);
  for (const right of [
    "Salut Léa,\nEst-ce que vous venez samedi, toi et Marc ?",
    "Salut Léa,\nTu viens samedi ? Vous pouvez dormir ici.",
    "Salut Léa,\nViens avec ta femme, je vous invite tous les deux.",
    "Salut Léa,\nDis à tes parents que je vous attends.",
    "Salut Léa,\nJe t'écris pour te dire que vos enfants sont charmants.",
    "Salut Léa,\nJe te remercie pour votre accueil.",
    "Salut Léa,\nJe t'écris pour vous dire à tous les deux que je viens.",
    "Madame,\nJe vous réponds enfin. Le ton de votre lettre m'a surpris.",
    "Bonjour Madame,\nY a-t-il un ascenseur chez vous ? S'il te plaît, répondez.",
  ]) expect(found(right, true), right).toEqual([]);
});

test.each([
  "Je suis allé au travail, elle est partie, nous sommes arrivés et elles sont venues.",
  "J'ai sorti la poubelle, elle a monté les valises, il a descendu l'escalier et nous avons passé une bonne journée.",
  "À partir de lundi, il a parti pris. Ils ont partie liée.",
  "On parle beaucoup des élections. Cela dépend beaucoup des gens. Il a beaucoup des qualités que je cherche.",
  "Je m'occupe beaucoup des enfants. Beaucoup des gens que je connais partent.",
  "Je suis prêt à le faire, content de le voir et capable de les aider. Merci de le lui dire. Il finit par le lire.",
  "Je ne sais pas si je pourrais venir. Il se demande si elle serait contente.",
  "Si je préparais le repas ? Si tu entrais ? Si nous espérions mieux ? Si vous preferez, restez.",
  "Je sais bien que tu es là, si bien que je suis content. Je veux que tu sois là. J'espère que tu vas bien.",
  "Il faut que je parte. Bien qu'il soit tard, je reste. Pour que nous puissions parler.",
  "Je n'ai pas travaillé depuis deux ans. J'ai visité trois villes depuis un an. J'habite ici depuis trois ans.",
  "J'ai travaillé pour trois patrons depuis deux ans. J'ai beaucoup changé depuis un an.",
  "J'espère de tout cœur que tu viendras. J'espère te voir.",
  "Il est dix ans plus jeune. Elle est 10 ans plus vieille. Il est 10 heures.",
  "Il y a pas mal de monde. Il avance pas à pas. Pourquoi pas ? Ce n'est pas loin, je ne sais pas.",
  "Le père de la fille est content. Le mari de ma patronne était content. La plupart est déçu.",
  "Elle s'est lavé les mains. Elle s'est levée. Nous, nous avons mangé.",
  "J'ai hier acheté du pain. Il a à manger. Je vais au marché, je peux être aimé.",
  "En France, au Canada, à Québec. En ce moment, le Canada change.",
  "Notre ami est content. Votre fils était fatigué. Notre voisine est contente.",
  // False alarms that a reviewer found.
  "T'as installé le logiciel ? T'as levé la main ?",
  "J'ai vécu beaucoup de choses depuis dix ans. J'ai travaillé dur depuis deux mois pour cet examen.",
  "J'ai rencontré beaucoup des habitants du quartier. J'ai vu beaucoup des jeunes acteurs de ce film.",
  "J'espère de votre part une réponse rapide.",
  "Il est capable de les toujours aider. Merci de les rapidement prévenir.",
  "Si je recuperais mon argent, je partirais. Si tu gerais mieux ton temps ?",
  "Des idées nous sont venues. Votre collègue est parti. Mon frère et elles sont partis. L'homme avec elle est content.",
  "Nous étions contentes. Nous sommes allées au parc. Elle n'est pas contente.",
])("right French is left alone: %s", (text) => {
  expect(found(text, true)).toEqual([]);
});

/** Everything in the course that is good French: what is written, and what people say, where « ne » is often dropped. */
function courseFrench() {
  const [out, spoken]: string[][] = [[], []];
  const take = (step: Record<string, unknown>) => {
    if (step.type === "write" || step.type === "speak") out.push(step.modelAnswer as string, step.prompt as string);
    if (step.type === "read") out.push(step.text as string);
    if (step.type === "listen") spoken.push(...(step.script as { text: string }[]).map(({ text }) => text));
  };
  for (const name of readdirSync("content/course/lessons")) {
    const file = JSON.parse(readFileSync(`content/course/lessons/${name}`, "utf8")) as { steps: Record<string, unknown>[]; phrases?: { fr: string }[] };
    out.push(...(file.phrases ?? []).map(({ fr }) => fr));
    file.steps.forEach(take);
  }
  const clean = (texts: string[]) => texts.map((text) => text.normalize("NFC").replaceAll("’", "'"));
  return { written: clean([...out, ...content.writing.flatMap(({ tasks }) => tasks.map(({ modelAnswer }) => modelAnswer))]), spoken: clean(spoken) };
}

test("nothing in the course's own French is taken for a mistake", { timeout: 30_000 }, () => {
  const { written, spoken } = courseFrench();
  expect(written.length).toBeGreaterThan(700);
  // A phrase that is taught as spoken French.
  expect(written.filter((text) => text !== "Je sais pas.").flatMap((text) => found(text))).toEqual([]);
  expect(spoken.flatMap((text) => found(text)).filter((slip) => !slip.startsWith("negation"))).toEqual([]);
});
