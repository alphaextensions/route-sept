import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { ReadingText, questionText, Script } from "@/components/course/Script";
import { OptionList } from "@/components/test-runner/OptionList";
import { FrenchWords } from "./FrenchWords";

const HINT = "Tap a French word";

test("without JavaScript it is the plain text, with the quoted words marked", () => {
  expect(renderToStaticMarkup(<FrenchWords text="Il ferme lundi !" why="« ferme lundi »" />)).toBe("<span>Il <mark>ferme lundi</mark>\u00a0!</span>");
});

test("words can be tapped only once the question is marked", () => {
  const lines = [{ voice: "F" as const, text: "Il ferme lundi." }];
  expect(renderToStaticMarkup(<Script lines={lines} />)).not.toContain(HINT);
  expect(renderToStaticMarkup(<Script lines={lines} why="Because." />)).toContain(HINT);
  expect(renderToStaticMarkup(<ReadingText text="Il ferme lundi." />)).not.toContain(HINT);
  expect(renderToStaticMarkup(<ReadingText text="Il ferme lundi." why="Because." />)).toContain(HINT);
  expect(questionText("Quand ferme-t-il ?")).toBe("Quand ferme-t-il\u00a0?");
  expect(questionText("Quand ferme-t-il ?", true)).toMatchObject({ type: FrenchWords });
});

test("the options are labels to choose from, and plain rows once checked, where a tap reaches the words", () => {
  const list = (right?: number) =>
    renderToStaticMarkup(<OptionList name="q" labelledBy="q" options={["Lundi.", "Mardi.", "Jeudi.", "Samedi."]} chosen={1} onChoose={() => {}} right={right} />);
  expect(list()).toContain("<label");
  expect(list()).not.toContain("aria-labelledby=\"q-option");
  expect(list(0)).not.toContain("<label");
  expect(list(0)).toContain('aria-labelledby="q-option-0 q-mark-0"');
});
