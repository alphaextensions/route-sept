import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { getWritingTask } from "@/lib/content";
import { WritingFeedback } from "./WritingFeedback";

const task = getWritingTask("A1")!;
const html = (text: string, speakingNext = true) =>
  renderToStaticMarkup(<WritingFeedback text={text} task={task} speakingNext={speakingNext} />).replaceAll("\u00a0", " ");
const tips = (text: string) => [...html(text).matchAll(/<li>(.*?)<\/li>/g)].map(([, tip]) => tip);

test("each tip is worded as something counted or not found, with its French marked as French", () => {
  expect(tips(`Je suis ${"bien ".repeat(6)}${"7 ".repeat(130)}`)).toEqual([
    "138 words. The task asks for 60 to 120.",
    "All in one block. Try separating your ideas.",
    'We didn’t find any linking words. Try <span lang="fr">« en plus »</span>, <span lang="fr">« donc »</span> or <span lang="fr">« par contre »</span>.',
    'You used <span lang="fr">« bien »</span> 6 times.',
    'We didn’t find a greeting, such as <span lang="fr">« Salut »</span>.',
    'We didn’t find a sign-off, such as <span lang="fr">« À bientôt »</span>.',
  ]);
  // Here there is a simple one, and above there is none.
  expect(tips("Je lis et je dors.")).toContain(
    'We found only simple linking words. Try <span lang="fr">« en plus »</span>, <span lang="fr">« donc »</span> or <span lang="fr">« par contre »</span>.',
  );
  expect(tips("Salut")[0]).toBe("1 word. The task asks for 60 to 120.");
});

test("what the learner typed is shown as text, never as part of the page", () => {
  expect(html("<b>Salut</b>")).toContain("&lt;b&gt;Salut&lt;/b&gt;");
});

test("the way on is speaking while that is next, otherwise the test's page", () => {
  expect(html("Salut")).toMatch(/href="\/start\/speaking">Go on to speaking</);
  expect(html("Salut", false)).toMatch(/href="\/start">Back to the initial test</);
});
