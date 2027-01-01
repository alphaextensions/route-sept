import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { keyOf } from "@/lib/glossary";
import { ENOUGH, fileCoverage, percent } from "@/scripts/glossary-coverage";
import { glossaryFile, type Glossary } from "./schema";

const glossary: Glossary = JSON.parse(readFileSync("content/glossary/fr-en.json", "utf8"));

const entry = { pos: "verb", en: "to keep", forms: ["maintient"] };

test("the glossary fits its schema", () => {
  expect(glossaryFile.safeParse(glossary).error?.issues ?? []).toEqual([]);
});

test("every form is written as it is looked up", () => {
  const forms = Object.entries(glossary).flatMap(([lemma, senses]) => [lemma, ...senses.flatMap(({ forms }) => forms)]);
  expect(forms.filter((form) => keyOf(form) !== form)).toEqual([]);
});

test("the schema refuses a capital, a curly apostrophe, a repeated form and a repeated part of speech", () => {
  const fits = (value: unknown) => glossaryFile.safeParse(value).success;
  expect(fits({ maintenir: [entry] })).toBe(true);
  expect(fits({ Maintenir: [entry] })).toBe(false);
  expect(fits({ "aujourd’hui": [entry] })).toBe(false);
  expect(fits({ maintenir: [{ ...entry, forms: ["maintient", "maintient"] }] })).toBe(false);
  expect(fits({ maintenir: [{ ...entry, forms: ["maintenir"] }] })).toBe(false);
  expect(fits({ maintenir: [entry, entry] })).toBe(false);
  expect(fits({ maintenir: [] })).toBe(false);
});

// A new mock exam: run scripts/glossary-coverage.ts, add its words (scripts/glossary/README.md), then add it here.
test.each(["content/tcf-canada.json", ...["x01", "x02", "x03", "x04", "x05", "x06", "x07", "x08"].flatMap((mock) => ["listening", "reading"].map((skill) => `content/course/lessons/${mock}-${skill}.json`))])(
  "nearly every word of %s has a meaning",
  (file) => {
    const coverage = fileCoverage(file);
    expect(coverage.words).toBeGreaterThan(500);
    expect(percent(coverage), coverage.missing.join(" ")).toBeGreaterThanOrEqual(ENOUGH);
  },
);
