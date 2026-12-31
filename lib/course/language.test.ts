import { expect, test } from "vitest";
import { languagesOf } from "./language";

test("tells French items from English ones", () => {
  expect(languagesOf(["Il faut partir.", "Le bureau ferme plus tôt le lundi."])).toEqual(["fr", "fr"]);
  expect(languagesOf(["to thank", "Buy the drinks", "It is right"])).toEqual(["en", "en", "en"]);
  expect(languagesOf(["Speaking, task 2", "Writing, task 1"])).toEqual(["en", "en"]);
});

test("an item that could be either follows the others, and French is the first guess", () => {
  expect(languagesOf(["Position", "Another reason", "An example"])).toEqual(["en", "en", "en"]);
  expect(languagesOf(["Position", "Une autre raison", "Un exemple"])).toEqual(["fr", "fr", "fr"]);
  expect(languagesOf(["418 555-0172", "418 555-0162"])).toEqual(["fr", "fr"]);
});

test("English that quotes French is English", () => {
  expect(languagesOf(["It echoes «les cours du soir»", "«Il faut que» asks for the subjunctive"])).toEqual(["en", "en"]);
});

test("a list may mix both", () => {
  expect(languagesOf(["J'écoute et je choisis une réponse.", "You speak with an examiner."])).toEqual(["fr", "en"]);
});
