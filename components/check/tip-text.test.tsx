import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { GrammarRule } from "@/lib/exam/grammar-slips";
import { accentRule, checksLimit, checksMade, elisionRule, grammarRules, tipsForWriting } from "./tip-text";
import { wrongFrench } from "./wrong-french";
import { Tips } from "./Tips";

const task = { task: 1, minWords: 1, maxWords: 120 };
const shown = (text: string) =>
  renderToStaticMarkup(<Tips tips={tipsForWriting(text, task)} looked={checksMade(text, task)}>{checksLimit(true)}</Tips>).replace(/<[^>]+>/g, "").replace(/\s/g, " ").replace(/’|&#x27;/g, "'");

test("a mistake that the course teaches is shown with its rule, an example, and the place", () => {
  const page = shown("Salut Léa, hier j’ai allé au travail et il y avait beaucoup des clients. À bientôt");
  expect(page).toContain("take « être » in the past, not « avoir »: « je suis allé(e) ». Look again at « j'ai allé ».");
  expect(page).toContain("not « des » or « du »: « beaucoup de voitures ». Look again at « beaucoup des clients ».");
});

test("a message holds a fixed rule and the learner's own places, and nothing made out of the learner's words", () => {
  const fixed = [...Object.values(grammarRules), elisionRule, accentRule].map((rule) => rule.replace(/’/g, "'"));
  let seen = 0;
  for (const sentence of wrongFrench) {
    const page = tipsForWriting(sentence, { ...task, task: 2 }).map((tip) => renderToStaticMarkup(<>{tip}</>).replace(/<[^>]+>/g, "").replace(/\s/g, " ").replace(/’|&#x27;/g, "'"));
    for (const message of page.filter((message) => message.includes("« ") && !message.startsWith("We didn't") && !message.startsWith("We found") && !message.startsWith("You used"))) {
      const rule = fixed.find((one) => message.startsWith(`${one} `));
      expect(rule, `${sentence}: ${message}`).toBeDefined();
      const rest = message.slice(rule!.length);
      expect(rest).toMatch(/^ Look again at « [^»]+ »(?:, « [^»]+ »)*\.$/);
      for (const [, place] of rest.matchAll(/« ([^»]+) »/g)) expect(sentence, message).toContain(place);
      seen++;
    }
  }
  expect(seen).toBeGreaterThan(186);
});

test("every rule has words of its own", () => {
  const wrong: Record<GrammarRule, string> = {
    auxiliary: "J'ai allé.", reflexive: "Je m'ai levé.", agreement: "Elle est parti.", negation: "Je suis pas là.", participle: "J'ai manger.", infinitive: "Je vais mangé.",
    quantity: "J'ai beaucoup des amis.", contraction: "Je vais à le parc.", si: "Si j'aurais le temps.", subjunctive: "Je veux que tu es là.", depuis: "J'ai habité ici depuis deux ans.",
    espérer: "J'espère de venir.", age: "Je suis 30 ans.", country: "J'habite en Canada.", address: "Je t'écris pour vous informer.",
  };
  const words = Object.values(wrong).map((text) => tipsForWriting(`${text}\nSalut`, task).length);
  expect(words.every((count) => count >= 1)).toBe(true);
  for (const text of Object.values(wrong)) expect(shown(text), text).not.toMatch(/undefined|null/);
});

test("when nothing is found, it never says or suggests that the text is right", () => {
  const page = shown("Salut Léa, je viens donc demain. À bientôt");
  expect(page).toContain("Nothing found, which doesn't mean it is right");
  expect(page).toContain("These checks looked only for: ");
  expect(page).toContain("They can't judge the meaning, or whether your text answers the task");
  expect(page).toContain("Go through the checklist, then compare your text with the model answer.");
  expect(page).not.toMatch(/nothing to flag|well done|no mistakes|passed/i);
});
