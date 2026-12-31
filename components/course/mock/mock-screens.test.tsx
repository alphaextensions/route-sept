import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { testPaper } from "@/content/course/test-lesson";
import { mockRows } from "@/lib/course/mocks";
import type { Answers } from "@/lib/course/progress";
import { MockPage } from "./MockPage";
import { PaperPlayer } from "./PaperPlayer";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

const INVENTED = "are invented for practice and are not real facts or rules";
const NO_LEVEL = "not an exam score or an NCLC level";
const papers = { listening: 35, reading: 60, writing: 60, speaking: 12 } as const;
type Skill = keyof typeof papers;
function page(skill: Skill, answers: Answers | null = null, extra: 25 | null = null) {
  const id = `x01-${skill}`;
  const marked = skill === "listening" || skill === "reading" ? 39 : 0;
  const right = Object.values(answers ?? {}).filter(({ right }) => right).length;
  const result = marked ? right : 0;
  return renderToStaticMarkup(
    <PaperPlayer
      userId="u" seed="s" texts={{ w1: { text: "Salut Nora", rev: 1, writer: null } }} extra={extra}
      paper={{ id, mockId: "x01", skill, title: "Mock exam 1", minutes: papers[skill], steps: testPaper(id).steps }}
      saved={answers && { run: 1, step: 39, answers, runFirstRight: result, runMarked: marked, firstRight: result, marked, doneAt: "2026-03-01T00:00:00Z" }}
    />,
  );
}
const skills = Object.keys(papers) as Skill[];

test.each(skills)("the start of the %s paper says what is invented, that it gives no level, and shows nothing of the paper", (skill) => {
  const html = page(skill);
  expect(html).toContain("Start the paper");
  expect(html).toContain(INVENTED);
  expect(html).toContain(NO_LEVEL);
  expect(html).not.toContain("Voici le café");
  expect(html).not.toContain("Sujet 1");
});

test("the learner's extra time is in the time that is announced", () => {
  expect(page("listening")).toContain("35 minutes, against the clock");
  expect(page("listening", null, 25)).toContain("44 minutes, against the clock");
  expect(page("writing", null, 25)).toContain("1 hour 15 minutes");
});

test("a result counts what was right, by thirds, and never gives points or a level", () => {
  const html = page("reading", { q1: { right: true, tries: 1 }, q2: { right: true, tries: 1 }, q30: { right: false, tries: 1 } });
  expect(html).toContain("2 of 39 right");
  expect(html).toMatch(/The easier third, questions 1 to 13: <strong>2 of 13/);
  expect(html).toMatch(/The harder third, questions 27 to 39: <strong>0 of 13/);
  expect(html).toContain("36 questions had no answer");
  expect(html.match(/<details/g)).toHaveLength(39);
  expect(html).toContain(INVENTED);
  expect(html).toContain(NO_LEVEL);
  expect(html.replace(NO_LEVEL, "")).not.toMatch(/NCLC|points|699/);
});

test("writing ends with the texts, their checks, the checklist and a model answer", () => {
  const html = page("writing", { w1: { right: true, tries: 1 }, w2: { right: false, tries: 1 } });
  expect(html).toContain("1 of 3 tasks done");
  expect(html).toContain("Salut Nora");
  expect(html).toContain("Check your text for task 1");
  expect(html.match(/There is no text for this task/g)).toHaveLength(2);
  expect(html.match(/A model answer/g)).toHaveLength(3);
});

test("speaking ends with the checklist of each task that was done", () => {
  const html = page("speaking", { s1: { right: true, tries: 1 }, s2: { right: false, tries: 1 } });
  expect(html).toContain("Check your answer to task 1");
  expect(html).not.toContain("Check your answer to task 2");
  expect(html).toContain("You skipped this task.");
});

test("the page of a mock exam lists its papers with how they went, and says the same", () => {
  const mock = { id: "x01", title: "Mock exam 1", after: "m08", papers: skills.map((skill) => ({ id: `x01-${skill}`, skill, minutes: papers[skill] })) };
  const html = renderToStaticMarkup(<MockPage mock={mockRows([mock], new Map())[0]} extra={null} />);
  for (const skill of skills) expect(html).toContain(`href="/learn/x01-${skill}"`);
  expect(html).toContain(INVENTED);
  expect(html).toContain(NO_LEVEL);
});
