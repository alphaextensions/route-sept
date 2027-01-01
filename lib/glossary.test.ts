import { expect, test } from "vitest";
import { keyOf, lookupOf, piecesOf } from "./glossary";

const lookup = lookupOf({
  appartement: [{ pos: "noun (m)", en: "flat", forms: ["appartements"] }],
  "aujourd'hui": [{ pos: "adverb", en: "today", forms: [] }],
  "peut-être": [{ pos: "adverb", en: "perhaps", forms: [] }],
  "est-ce": [{ pos: "expression", en: "starts a question", forms: [] }],
  que: [{ pos: "conjunction", en: "that", forms: ["qu'"] }],
  le: [{ pos: "determiner", en: "the", forms: ["l'", "les"] }],
  être: [{ pos: "verb", en: "to be", forms: ["suis", "est"] }],
  suivre: [{ pos: "verb", en: "to follow", forms: ["suis"] }],
  maintenir: [{ pos: "verb", en: "to keep", forms: ["maintient"] }],
  devoir: [{ pos: "verb", en: "must", forms: ["doit"] }, { pos: "noun (m)", en: "duty", forms: ["devoirs"] }],
});
const pieces = (text: string) => piecesOf(text, (key) => lookup.has(key));
const words = (text: string) => pieces(text).flatMap(({ key }) => key ?? []);

test("an inflected form leads to its lemma, and a form that two words share to both", () => {
  expect(lookup.get("maintient")).toEqual([{ lemma: "maintenir", pos: "verb", en: "to keep" }]);
  expect(lookup.get("suis")?.map(({ lemma }) => lemma)).toEqual(["être", "suivre"]);
  expect(lookup.get("devoir")?.map(({ en }) => en)).toEqual(["must", "duty"]);
  expect(lookup.get("devoirs")?.map(({ en }) => en)).toEqual(["duty"]);
});

test("an elision stands apart, with either apostrophe", () => {
  expect(words("l'appartement")).toEqual(["l'", "appartement"]);
  expect(pieces("L’appartement,")).toEqual([{ text: "L’", key: "l'" }, { text: "appartement", key: "appartement" }, { text: "," }]);
  expect(words("Qu'est-ce que")).toEqual(["qu'", "est-ce", "que"]);
});

test("joined words that the glossary has stay whole, and others come apart", () => {
  expect(words("Aujourd’hui, peut-être.")).toEqual(["aujourd'hui", "peut-être"]);
  expect(words("Est-ce lui ?")).toEqual(["est-ce", "lui"]);
  expect(words("Maintient-il")).toEqual(["maintient", "il"]);
  expect(words("a-t-il")).toEqual(["a", "t", "il"]);
});

test("numbers and the letters that hang on them are not words", () => {
  expect(words("le 1er juin à 18h30")).toEqual(["le", "juin", "à"]);
});

test("a first name is not the word that it looks like", () => {
  expect(words("Claire est claire")).toEqual(["est", "claire"]);
});

test("an accent written as two characters is the same word", () => {
  expect(keyOf("Peut-être".normalize("NFD"))).toBe("peut-être");
  expect(words("peut-être".normalize("NFD"))).toEqual(["peut-être"]);
});

test("nothing of the text is lost", () => {
  for (const text of ["« L'appartement » — est-ce\u00a0vrai ?\n\n– Non… 3,50 $ !", "", "l' ", "-t-", "rock'n'roll"]) {
    expect(pieces(text).map((piece) => piece.text).join("")).toBe(text);
  }
});
