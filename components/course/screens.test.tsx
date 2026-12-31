import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { Step } from "@/content/course/steps";
import { testCheckpoint, testLesson } from "@/content/course/test-lesson";
import type { Progress } from "@/lib/course/progress";
import { LessonPlayer } from "./LessonPlayer";

const covers = [1, 2, 3, 4].map((n) => ({ id: `m12-l${n}`, title: `Lesson ${n}` }));
const next = { id: "m13-l1", title: "Later", kind: "lesson", locked: false } as const;
function player(file: { steps: Step[] }, kind: "lesson" | "checkpoint", saved: Progress | null, changes: { seed?: string; next?: typeof next | null } = {}) {
  const lesson = { id: "m12-check", kind, title: "T", goal: "G", minutes: 15, steps: file.steps, phrases: [] };
  return renderToStaticMarkup(
    <LessonPlayer userId="u" seed="s" lesson={lesson} moduleTitle="M" covers={covers} next={next} saved={saved} texts={{}} {...changes} />,
  );
}
/** A checkpoint that was finished with these questions wrong. */
function finished(wrong: string[], file = testCheckpoint("m12-check")): Progress {
  const right = 12 - wrong.length;
  return {
    run: 1, step: 12, runFirstRight: right, runMarked: 12, firstRight: right, marked: 12, doneAt: "2026-03-01T00:00:00Z",
    answers: Object.fromEntries(file.steps.map(({ id }) => [id, { right: !wrong.includes(id), tries: 1 }])),
  };
}

test("the lessons to revisit are the ones that the missed questions name, wherever those stand", () => {
  // In the test checkpoint the lessons take turns: g1 and g5 are about lesson 1, g4 about lesson 4.
  const html = player(testCheckpoint("m12-check"), "checkpoint", finished(["g1", "g5", "g4", "g8"]));
  const revisit = html.slice(html.indexOf('id="revisit"'), html.indexOf('id="next"'));
  expect([...revisit.matchAll(/href="\/learn\/([^"]+)"/g)].map(([, id]) => id)).toEqual(["m12-l1", "m12-l4"]);
  expect(revisit.match(/2 questions/g)).toHaveLength(2);
});

test("the last checkpoint ends the course, with what to do next and no next module", () => {
  const last = player(testCheckpoint("m12-check"), "checkpoint", finished([]), { next: null });
  expect(last).not.toContain("next module");
  for (const path of ["/review", "/start", "/progress"]) expect(last).toContain(`href="${path}"`);
  expect(player(testCheckpoint("m12-check"), "checkpoint", finished([]))).toContain("Go on to the next module");
  // Not passed: taking it again comes first, and nothing is celebrated.
  const failed = player(testCheckpoint("m12-check"), "checkpoint", finished(["g1", "g2", "g3", "g4"]), { next: null });
  expect(failed).toContain("Take it again");
  expect(failed).not.toContain("end of the course");
});

test("the options stand in another order for another learner, and in the same one for the same learner", () => {
  const lesson = testLesson("m12-l1");
  const steps = lesson.steps.filter(({ type }) => type === "choice");
  const order = (seed: string) => [...player({ steps }, "lesson", null, { seed }).matchAll(/Un|Deux|Trois|Quatre/g)].join();
  expect(order("a")).toBe(order("a"));
  expect(new Set(["a", "b", "c", "d", "e", "f", "g", "h"].map(order)).size).toBeGreaterThan(3);
});

test("a speaking task keeps the lines of its prompt", () => {
  for (const prepSeconds of [0, 60]) {
    const speak = { ...testLesson().steps.find(({ type }) => type === "speak")!, prompt: "Une ligne.\nUne autre.", prepSeconds } as Step;
    expect(player({ steps: [speak] }, "lesson", null)).toMatch(/<p lang="fr" class="[^"]*whitespace-pre-line[^"]*">Une ligne\.\nUne autre\./);
  }
});
