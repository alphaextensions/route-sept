import { expect, test } from "vitest";
import { content } from "@/lib/content";
import { countWords } from "./words";

const modelAnswer = content.writing[0].tasks[0].modelAnswer;

test("apostrophes and inner hyphens stay inside one word", () => {
  expect(countWords("Je ne l'ai pas vu depuis avant-hier.")).toBe(7);
});

test("punctuation on its own is not a word, a number is", () => {
  expect(countWords("Bonjour ! Ça va ? 19 h : oui")).toBe(6);
  expect(countWords(" \n ")).toBe(0);
});

test("the model answer", () => {
  expect(countWords(modelAnswer)).toBe(93);
});
