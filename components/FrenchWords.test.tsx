import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { ReadingText, questionText, Script } from "@/components/course/Script";
import { OptionList } from "@/components/test-runner/OptionList";
import { FrenchWords } from "./FrenchWords";

/** What `FrenchWords` makes of the text inside its paragraph. */
const LOOK_UP = 'whitespace-pre-line"><span lang="fr">Il';

test("without JavaScript it is the plain text, with the quoted words marked", () => {
  expect(renderToStaticMarkup(<FrenchWords text="Il ferme lundi !" why="« ferme lundi »" />)).toBe('<span lang="fr">Il <mark>ferme lundi</mark>\u00a0!</span>');
});

test("meanings can be looked up only once the question is marked", () => {
  const lines = [{ voice: "F" as const, text: "Il ferme lundi." }];
  expect(renderToStaticMarkup(<Script lines={lines} />)).not.toContain(LOOK_UP);
  expect(renderToStaticMarkup(<Script lines={lines} why="Because." />)).toContain(LOOK_UP);
  expect(renderToStaticMarkup(<ReadingText text="Il ferme lundi." />)).not.toContain(LOOK_UP);
  expect(renderToStaticMarkup(<ReadingText text="Il ferme lundi." why="Because." />)).toContain(LOOK_UP);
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
  const names = [...list(0).matchAll(/type="radio"[^>]*aria-labelledby="([^"]+)"|aria-labelledby="(q-[^"]+)"[^>]*type="radio"/g)].flatMap(([, a, b]) => (a ?? b).split(" "));
  expect(names).toHaveLength(6);
  for (const id of names) expect(list(0)).toContain(` id="${id}"`);
});
