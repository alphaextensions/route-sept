import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { getLesson, lessonOrder } from "@/lib/course/content";
import type { Step } from "@/content/course/steps";
import { StepPreview } from "./StepPreview";

const steps = lessonOrder.flatMap((id) => getLesson(id)?.steps ?? []);
/** The text of the page without its tags, with every kind of space as one. */
const plain = (html: string) =>
  html.replace(/<[^>]*>/g, "").replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&").replace(/\s/g, "");
const textOf = (step: Step, props = {}) => plain(renderToStaticMarkup(<StepPreview step={step} number={1} openReports={0} {...props} />));

/** Everything in a step that a proofreader has to see. */
const contents = (step: Step): string[] =>
  Object.entries(step).flatMap(([key, value]): string[] => {
    if (["id", "type", "lesson", "sentence", "words", "answer", "voice"].includes(key)) return [];
    if (typeof value === "string") return [value];
    if (typeof value === "number") return [String(value)];
    return (value as unknown[]).flatMap((item) => (typeof item === "string" ? [item] : contents(item as Step)));
  });

test("every step of the course shows all that its file has", () => {
  expect(new Set(steps.map(({ type }) => type)).size).toBe(11);
  for (const step of steps) {
    const text = textOf(step);
    for (const part of contents(step)) expect(text).toContain(part.replace(/\s/g, ""));
    if (step.type === "gap") expect(text).toContain(step.sentence.replace("___", step.answers[0]).replace(/\s/g, ""));
    if (step.type === "order") expect(text).toContain(step.words.join("/").replace(/\s/g, ""));
  }
  // It renders more than a thousand steps: about a second alone, several beside a hundred other files on a slow machine.
}, 60_000);

test("a question that most get wrong stands out, once enough learners have answered it", () => {
  const step = steps.find(({ type }) => type === "choice")!;
  const flagged = (answered: number, firstRight: number) => textOf(step, { result: { answered, firstRight } }).includes("Lookatthisone");
  expect([flagged(5, 2), flagged(4, 0), flagged(10, 5)]).toEqual([true, false, false]);
  expect(textOf(step)).toContain("Nobodyhasanswereditye");
  expect(textOf(step, { openReports: 2 })).toContain("2openreports");
});
