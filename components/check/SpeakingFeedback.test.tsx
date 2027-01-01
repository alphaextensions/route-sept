import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { SpeakingInput } from "@/lib/checks/types";
import { SpeakingFeedback } from "./SpeakingFeedback";

const opinion = { question: "Faut-il des bus gratuits ?", for: "un air plus propre", against: "des impôts plus élevés" };
const html = (speaking: SpeakingInput) => renderToStaticMarkup(<SpeakingFeedback speaking={speaking} opinion={opinion} />);
const tips = (speaking: SpeakingInput) =>
  [...html(speaking).matchAll(/<li>(.*?)<\/li>/g)].map(([, tip]) => tip.replace(/<[^>]*>/g, ""));

test("each question shows its speaking time and its long pauses, if any", () => {
  expect(tips({ skipped: false, i3: { seconds: 32, pauses: 3 }, t1: { seconds: 1, pauses: 1 } })).toEqual([
    "Question 1: You spoke for about 32 of 45 seconds. About 3 pauses longer than 3 seconds.",
    "Question 2: You spoke for about 1 of 90 seconds. About 1 pause longer than 3 seconds.",
  ]);
  expect(tips({ skipped: false, i3: { seconds: 45, pauses: 0 }, t1: null })).toEqual([
    "Question 1: You spoke for about 45 of 45 seconds.",
    "Question 2: There is no feedback for this one: nothing was recorded, or we couldn’t measure it.",
  ]);
});

test("a skipped part says so, with no tips", () => {
  expect(html({ skipped: true })).toContain("Skipped");
  expect(html({ skipped: true })).not.toMatch(/Not scored|Tips|<li>/);
});

test("the ideas are marked as French, and never a level", () => {
  const page = html({ skipped: false, i3: null, t1: null });
  expect(page).toMatch(/lang="fr"[^>]*>un air plus propre</);
  expect(page).toMatch(/lang="fr"[^>]*>des impôts plus élevés</);
  expect(page).toContain("They look at how long you spoke, not the quality of your French.");
  expect(page).toMatch(/href="\/start"[^>]*>See my result</);
  expect(page).not.toMatch(/NCLC|maple/);
});
