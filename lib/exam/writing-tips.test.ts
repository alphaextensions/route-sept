import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { LessonFile } from "@/content/course/steps";
import { content } from "@/lib/content";
import { writingTips } from "./writing-tips";

const modelAnswer = content.writing[0].tasks[0].modelAnswer;
const task = { minWords: 60, maxWords: 120, message: true };
const tips = (text: string) => writingTips(text, task);
const kinds = (text: string) => tips(text).map((tip) => tip.kind);
const repeated = (text: string) => tips(text).filter((tip) => tip.kind === "repeated");
const filler = (count: number) => Array.from({ length: count }, () => "7").join(" ");

test("the model answer gets no tips", () => {
  expect(tips(modelAnswer)).toEqual([]);
});

test("an empty text gets only the length", () => {
  expect(tips("")).toEqual([{ kind: "length", words: 0, min: 60, max: 120 }]);
});

test("60 and 120 words are inside, 59 and 121 are not", () => {
  expect(kinds(filler(60))).not.toContain("length");
  expect(kinds(filler(120))).not.toContain("length");
  expect(tips(filler(59))).toContainEqual({ kind: "length", words: 59, min: 60, max: 120 });
  expect(tips(filler(121))).toContainEqual({ kind: "length", words: 121, min: 60, max: 120 });
});

test("one block gets the paragraphs tip, unless the text is short or the task asks for a single paragraph", () => {
  expect(kinds(`Salut.\n${filler(100)}`)).not.toContain("paragraphs");
  expect(kinds(`Salut. ${filler(100)}\n\n`)).toContain("paragraphs");
  expect(kinds(filler(80))).toContain("paragraphs");
  expect(kinds(filler(79))).not.toContain("paragraphs");
  // A summary of 40 to 60 words, that came out too long.
  expect(writingTips(filler(100), { minWords: 40, maxWords: 60, message: false }).map(({ kind }) => kind)).toEqual(["length", "linking"]);
});

test("a word used 5 times is named, 4 times is not", () => {
  expect(repeated("Bien bien, BIEN. bien")).toEqual([]);
  expect(repeated("Bien bien, BIEN. bien bien")).toEqual([{ kind: "repeated", word: "bien", times: 5 }]);
});

test("only the 3 most used words are named, most used first", () => {
  const text = ["chat ".repeat(5), "parc ".repeat(8), "salon ".repeat(6), "avant-hier ".repeat(7)].join("");
  expect(repeated(text)).toEqual([
    { kind: "repeated", word: "parc", times: 8 },
    { kind: "repeated", word: "avant-hier", times: 7 },
    { kind: "repeated", word: "salon", times: 6 },
  ]);
});

test("small words are never named", () => {
  expect(repeated("le de je est j'ai un 19 ".repeat(6))).toEqual([]);
});

test("j’ai, j'ai, and split accents count as the same text", () => {
  const text = "J’ai été à l’école. ".repeat(5) + "J'ai été à l'école.\nÀ bientôt";
  expect(tips(text)).toContainEqual({ kind: "repeated", word: "école", times: 6 });
  expect(tips(text.normalize("NFD"))).toEqual(tips(text));
  expect(tips(text.replaceAll("’", "'"))).toEqual(tips(text));
});

test.each(["Salut Nora,", "bonjour,", "Chère Lina", "Coucou !"])("%s is a greeting", (line) => {
  expect(kinds(`${line}\nJe suis là.`)).not.toContain("greeting");
});

test.each(["À bientôt,\nSofia", "a bientot", "Je t’embrasse,\nLéo", "Bises", "Amitiés"])("%s is a sign-off", (end) => {
  expect(kinds(`Je suis là.\n${end}`)).not.toContain("sign-off");
});

test("a greeting word in the middle of the text is not a greeting", () => {
  expect(kinds("Je voulais te dire bonjour.\nSalut")).toContain("greeting");
});

test("a sign-off must be in the last 12 words", () => {
  expect(kinds(`Bises ${filler(11)}`)).not.toContain("sign-off");
  expect(kinds(`Bises ${filler(12)}`)).toContain("sign-off");
});

test("only et, mais, ou and alors: linking tip", () => {
  expect(kinds("Je lis et je dors, mais tu pars ou tu restes, alors viens.")).toContain("linking");
});

test.each(["En plus, viens.", "Viens donc.", "Il part parce qu’il pleut.", "Par contre, viens."])(
  "%s has a linking word",
  (text) => expect(kinds(text)).not.toContain("linking"),
);

test.each([
  ["Salut Nora", false],
  ["Où es-tu ? Je suis là.", false],
  ["Je lis et je dors.", true],
  ["Mais viens !", true],
  ["Thé ou café ?", true],
  ["Viens s’il fait beau.", true],
  ["Appelle QUAND tu arrives.", true],
])("%s: simple linking words found: %s", (text, simple) => {
  expect(tips(text)).toContainEqual({ kind: "linking", simple });
});

test("no greeting or sign-off tip when the task is not a message", () => {
  expect(writingTips("Je suis là.", { ...task, message: false }).map((tip) => tip.kind)).toEqual(["length", "linking"]);
});

test("tips come in the order of the design's table", () => {
  expect(kinds("parc ".repeat(130))).toEqual(["length", "paragraphs", "linking", "repeated", "greeting", "sign-off"]);
});

test("aujourd'hui and presqu'île are named whole", () => {
  const text = "Aujourd’hui je range. Aujourd'hui je lave. Aujourd'hui je peins, et aujourd'hui je dors aujourd'hui.";
  expect(repeated(text)).toEqual([{ kind: "repeated", word: "aujourd'hui", times: 5 }]);
  expect(repeated("La presqu’île est belle. ".repeat(5))).toContainEqual({ kind: "repeated", word: "presqu'île", times: 5 });
});

test.each([
  "Quelqu'un sonne.",
  "Reste jusqu’à midi.",
  "Lorsqu'il pleut, je lis.",
  "Puisqu'on est là, mangeons.",
  "Quoiqu'elle dise, je pars.",
])("%s five times names no piece of it", (sentence) => {
  const words = repeated(`${sentence} `.repeat(5)).map((tip) => tip.kind === "repeated" && tip.word);
  expect(words.filter((word) => ["quelqu", "quelqu'un", "un", "jusqu", "lorsqu", "puisqu", "quoiqu"].includes(word as string))).toEqual([]);
});

test.each([
  "si où quand comme dont quoi lorsque puisque jusque quoique",
  "tout toute tous toutes quel quelle quels quelles quelque quelques chaque",
  "celui celle ceux celles celui-ci celle-là ceux-ci celles-là ceci cela ça",
  "lequel laquelle lesquels lesquelles auquel duquel chacun chacune plusieurs",
  "aucun aucune autre autres même mêmes certains certaines rien soi ni car",
  "mien mienne tien tienne sien sienne nôtre vôtre moi-même lui-même eux-mêmes",
  "contre selon parmi pendant malgré devant derrière sauf envers afin",
  "serions seriez seraient aurions auriez auraient irions iriez iraient",
  "ferions feriez feraient fassions fassiez étant ayant allant faisant fut furent eue",
])("small words are never named: %s", (words) => {
  expect(repeated(`${words} `.repeat(5))).toEqual([]);
});

test.each([
  "À très bientôt",
  "J’espère de te voir.",
  "Au plaisir de vous lire,",
  "Bonne journée !",
  "Bonne soirée,",
  "À la prochaine",
  "À tout à l’heure",
  "À lundi",
  "À mardi",
  "À mercredi",
  "À jeudi",
  "À vendredi",
  "À samedi !",
  "À dimanche",
  "Bise",
  "Bien à toi",
  "Bien à vous",
  "Bon week-end",
  "Bon weekend",
  "Bonne fin de journée",
  "Bonne nuit",
  "Bonne semaine",
  "À plus tard",
  "À demain",
  "À ce soir",
  "À tout de suite",
])("%s closes a message", (end) => {
  expect(kinds(`Merci pour ton message.\n${end}\nLéa`)).not.toContain("sign-off");
});

test.each(["Mon cher Paul,", "Ma chère Lina,", "Mes chers amis,", "Mes chères voisines,", "Hey Paul !"])(
  "%s opens a message",
  (line) => expect(kinds(`${line}\nJe suis arrivée hier.`)).not.toContain("greeting"),
);

test.each([
  "Je souris lorsque tu chantes.",
  "Je lis lorsqu’il pleut.",
  "Comme il fait beau, je sors.",
  "Je passe afin de t’aider.",
  "Je passe afin d'aider Paul.",
  "Je parle afin que tu saches.",
  "Il travaille tandis que je dors.",
  "Elle reste alors qu’il part.",
  "En outre, le loyer est bas.",
  "Appelle dès que tu arrives.",
  "Je lis pendant qu'il cuisine.",
  "Je sors malgré la pluie.",
  "Reste puisqu’il pleut.",
  "Je viens bien qu'il soit tard.",
  "Je viendrai même s’il neige.",
])("%s is linked", (text) => {
  expect(kinds(text)).not.toContain("linking");
});

test.each(["Viens si tu veux.", "Appelle quand tu arrives.", "Alors viens."])("%s is only simply linked", (text) => {
  expect(kinds(text)).toContain("linking");
});

const slips = (text: string, kind: "elision" | "accents") =>
  tips(text).flatMap((tip) => (tip.kind === kind ? tip.found : []));

test("a vowel that should have been dropped is pointed at, once", () => {
  expect(slips("Je habite ici parce que il est tard. Ce est bien si il vient. je habite là.", "elision")).toEqual([
    "Je habite", "parce que il", "Ce est", "si il",
  ]);
});

test("words that take no elision are left alone", () => {
  const right = "Le onze mai, le oui, le yaourt, la une du journal, le haut, la Hollande. Ce à quoi je pense. Puis-je avoir ça ? Si elle vient, si on part. Prends-le avec toi.";
  expect(slips(right, "elision")).toEqual([]);
});

test("common words without their accents are shown, and « a » before a time", () => {
  expect(slips("La semaine derniere etait tres belle. Rendez-vous a 18 heures.", "accents")).toEqual([
    "derniere", "etait", "tres", "a 18 heures",
  ]);
  expect(slips("On commence a 9 h 30. Je viens samedi a 14 heures.", "accents")).toEqual(["a 9 h", "a 14 heures"]);
  for (const right of [
    "Il a 18 ans et il a mangé à 18 h.",
    "Il est arrivé il y a 2 heures. Je t'ai appelé il y a 3 heures. Le train est parti il y a 1 heure.",
    "Il y a 3 heures de route. Il y en a 18 heures de cours. On a 3 heures de cours le lundi. On a 2 h de retard.",
    "Il a 3 heures de libre. Elle a 24 heures pour répondre. Le magasin a 2 heures de retard. Le cours a 2 heures.",
    "Le train qui arrive a 2 heures de retard. Mon rendez-vous a 1 heure de retard.",
    "Il est parti il y a deux heures. On a trois heures de cours. Il y a une heure, je dormais.",
  ]) expect(slips(right, "accents"), right).toEqual([]);
});

test("nothing in the course's own French is taken for a slip", { timeout: 30_000 }, () => {
  const lessons = readdirSync("content/course/lessons").map((name) => JSON.parse(readFileSync(`content/course/lessons/${name}`, "utf8")) as Pick<LessonFile, "steps"> & Partial<LessonFile>);
  const french = lessons.flatMap(({ steps, phrases = [] }) => [
    ...phrases.map(({ fr }) => fr),
    ...steps.flatMap((step) =>
      step.type === "write" || step.type === "speak" ? [step.modelAnswer, step.prompt] : step.type === "read" ? [step.text] : step.type === "listen" ? step.script.map(({ text }) => text) : [],
    ),
  ]);
  expect(french.length).toBeGreaterThan(700);
  expect(french.flatMap((text) => [...slips(text, "elision"), ...slips(text, "accents")])).toEqual([]);
});
