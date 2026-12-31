import { expect, test } from "vitest";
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

test("one block gets the paragraphs tip", () => {
  expect(kinds("Salut.\nÀ bientôt.")).not.toContain("paragraphs");
  expect(kinds("Salut. À bientôt.\n\n")).toContain("paragraphs");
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

test("no greeting or sign-off tip when the task is not a message", () => {
  expect(writingTips("Je suis là.", { ...task, message: false }).map((tip) => tip.kind)).toEqual(["length", "paragraphs", "linking"]);
});

test("tips come in the order of the design's table", () => {
  expect(kinds("parc ".repeat(5))).toEqual(["length", "paragraphs", "linking", "repeated", "greeting", "sign-off"]);
});
