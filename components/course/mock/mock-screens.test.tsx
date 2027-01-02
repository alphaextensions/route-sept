import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { testPaper } from "@/content/course/test-lesson";
import { mockRows } from "@/lib/course/mocks";
import type { Module } from "@/lib/course/content";
import type { LevelRange } from "@/lib/exam/level-range-text";
import type { Answers } from "@/lib/course/progress";
import outline from "@/content/course/course.json";
import { skillModules } from "@/lib/course/mocks";
import { MockPage } from "./MockPage";
import { PaperPlayer } from "./PaperPlayer";
import { NO_VOICE } from "./words";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

const INVENTED = "are invented for practice and are not real facts or rules";
const NO_LEVEL = "not an exam score or an NCLC level";
const papers = { listening: 35, reading: 60, writing: 60, speaking: 12 } as const;
type Skill = keyof typeof papers;
function page(skill: Skill, answers: Answers | null = null, extra: 25 | null = null, level: LevelRange | null = null, asText?: string[]) {
  const id = `x01-${skill}`;
  const marked = skill === "listening" || skill === "reading" ? 39 : 0;
  const right = Object.values(answers ?? {}).filter(({ right }) => right).length;
  const result = marked ? right : 0;
  return renderToStaticMarkup(
    <PaperPlayer
      userId="u" seed="s" texts={{ w1: { text: "Salut Nora", rev: 1, writer: null } }} extra={extra} modules={skillModules(outline.modules as Module[], skill)} withReplies={{ number: 17, lesson: "m18-l2" }} level={level && { run: 1, range: level }}
      paper={{ id, mockId: "x01", skill, title: "Mock exam 1", minutes: papers[skill], steps: testPaper(id).steps }}
      saved={answers && { run: 1, step: 39, answers, asText, runFirstRight: result, runMarked: marked, firstRight: result, marked, doneAt: "2026-03-01T00:00:00Z" }}
    />,
  );
}
/** A paper that ended without a word. */
const Nothing = ({ skill }: { skill: Skill }) => (
  <PaperPlayer
    userId="u" seed="s" texts={{}} extra={null} modules={[]} withReplies={null} level={null}
    paper={{ id: `x01-${skill}`, mockId: "x01", skill, title: "Mock exam 1", minutes: papers[skill], steps: testPaper(`x01-${skill}`).steps }}
    saved={{ run: 1, step: 3, answers: {}, runFirstRight: 0, runMarked: 0, firstRight: 0, marked: 0, doneAt: "2026-03-01T00:00:00Z" }}
  />
);
const skills = Object.keys(papers) as Skill[];

test.each(skills)("the start of the %s paper says what is invented, that it gives no level, and shows nothing of the paper", (skill) => {
  const html = page(skill);
  expect(html).toContain("Start the paper");
  expect(html).toContain(INVENTED);
  expect(html).toContain(skill === "listening" || skill === "reading" ? "a level as a range. It is an estimate, not an official result" : NO_LEVEL);
  expect(html).not.toContain("Voici le café");
  expect(html).not.toContain("Sujet 1");
});

test("the learner's extra time is in the time that is announced", () => {
  expect(page("listening")).toContain("35 minutes, against the clock");
  expect(page("listening", null, 25)).toContain("44 minutes, against the clock");
  expect(page("writing", null, 25)).toContain("1 hour 15 minutes");
});

test("a result counts what was right, by thirds, and never gives points", () => {
  const html = page("reading", { q1: { right: true, tries: 1 }, q2: { right: true, tries: 1 }, q30: { right: false, tries: 1 } });
  expect(html).toContain("2 of 39 right");
  expect(html).toMatch(/The easier third, questions 1 to 13: <strong>2 of 13/);
  expect(html).toMatch(/The harder third, questions 27 to 39: <strong>0 of 13/);
  expect(html).toContain("36 questions had no answer");
  expect(html).toContain("Your estimated level shows here once your answers are saved.");
  expect(html).toContain('href="/practice/weak-spots"');
  expect(html.match(/<details/g)).toHaveLength(39);
  expect(html).toContain(INVENTED);
  expect(html).not.toMatch(/NCLC|points|699/);
});

test("the level of a result is a range, said to be an estimate, with why", () => {
  const answers = { q1: { right: true, tries: 1 } };
  const html = page("reading", answers, null, { kind: "range", low: 6, high: 7 });
  expect(html).toMatch(/About NCLC 6 to 7.*An estimate, not an official result\..*39 questions.*our own/);
  expect(html).not.toMatch(/points|699/);
  expect(html).not.toContain('href="/practice/weak-spots"');
  const few = page("reading", answers, null, { kind: "too-few", answered: 1, questions: 39 });
  expect(few).toContain("You answered 1 of 39 questions. That is too few to estimate a level");
  expect(few).not.toContain("NCLC");
});

test("writing ends with the texts, their checks, the checklist and a model answer", () => {
  const html = page("writing", { w1: { right: true, tries: 1 }, w2: { right: false, tries: 1 } });
  expect(html).toContain("1 of 3 tasks done");
  // Two words in place of sixty.
  expect(html).toMatch(/Started, not done: the task asks for at least \d+ words\./);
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
  expect(html.match(/This is one possible exchange, written by the course/g)).toHaveLength(1);
});

test("the page of a mock exam lists its papers with how they went, and says the same", () => {
  const mock = { id: "x01", title: "Mock exam 1", after: "m08", papers: skills.map((skill) => ({ id: `x01-${skill}`, skill, minutes: papers[skill] })) };
  const html = renderToStaticMarkup(<MockPage mock={mockRows([mock], new Map())[0]} extra={null} />);
  for (const skill of skills) expect(html).toContain(`href="/learn/x01-${skill}"`);
  expect(html).toContain(INVENTED);
  expect(html).toContain(NO_LEVEL);
});

test("each third of a result says what to do next, and never points", () => {
  const right = (from: number, to: number) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [`q${from + i}`, { right: true, tries: 1 }]));
  // The middle third went well, the others didn't.
  const html = page("listening", right(14, 25));
  const [easier, middle, harder] = outline.modules.filter(({ skill }) => skill === "listening").map(({ id, title }) => ({ id, title }));
  expect(html).toContain(`href="/learn/${easier.id}-l1"`);
  expect(html).toContain(easier.title);
  expect(html).not.toContain(`href="/learn/${middle.id}-l1"`);
  expect(html).toContain("Most were right, so nothing to go over here.");
  expect(html).toContain(`href="/learn/${harder.id}-l1"`);
  expect(html.replace(NO_LEVEL, "")).not.toMatch(/NCLC|points|699/);
  expect(html.match(/Most were right/g)).toHaveLength(1);
  expect(page("reading", right(1, 39)).match(/nothing to go over here/g)).toHaveLength(3);
});

test("every model answer says who wrote it, also when the learner did nothing", () => {
  const line = /written by the course,? at about the level to aim for/g;
  for (const skill of ["writing", "speaking"] as const) {
    const html = renderToStaticMarkup(<Nothing skill={skill} />);
    expect(html.match(/A model answer/g)).toHaveLength(3);
    expect(html.match(line)).toHaveLength(3);
    expect(html).not.toMatch(/Check your (text|answer)/);
  }
});

test("the start of a paper says what is different from the exam", () => {
  expect(page("listening")).toMatch(/read by this device’s French voice, not by people\..*several speakers/);
  const writing = page("writing");
  expect(writing).toContain("The exam gives 60 minutes for the three tasks, which are done in order: 1, 2, 3.");
  expect(writing).toContain("This page lets you move between them, so plan your time.");
});

test("the start of a speaking paper says that task 2 has no replies, unless it has them", () => {
  const start = (questions?: { text: string; seconds: number }[]) => {
    const steps = testPaper("x01-speaking").steps.map((step) => (step.id === "s2" ? { ...step, questions } : step)) as ReturnType<typeof testPaper>["steps"];
    return renderToStaticMarkup(
      <PaperPlayer userId="u" seed="s" texts={{}} extra={null} modules={[]} withReplies={null} level={null} paper={{ id: "x01-speaking", mockId: "x01", skill: "speaking", title: "Mock exam 1", minutes: 12, steps }} saved={null} />,
    );
  };
  expect(start()).toContain("In task 2 you find the questions yourself, as in the exam, so nobody here can know what to reply");
  expect(start()).not.toContain("To practise with an examiner who replies");
  const scripted = testPaper("x01-speaking").steps.map((step) => (step.id === "s2" ? { ...step, replies: ["Ça dépend."] } : step)) as ReturnType<typeof testPaper>["steps"];
  const html = renderToStaticMarkup(
    <PaperPlayer userId="u" seed="s" texts={{}} extra={null} modules={[]} withReplies={null} level={null} paper={{ id: "x01-speaking", mockId: "x01", skill: "speaking", title: "Mock exam 1", minutes: 12, steps: scripted }} saved={null} />,
  );
  expect(html).toContain("The examiner follows a script");
  expect(html).not.toContain("nobody here can know");
  expect(start([{ text: "Oui ?", seconds: 20 }, { text: "Non ?", seconds: 20 }])).not.toContain("nobody here can know");
  expect(page("speaking")).toMatch(/To practise with an examiner who replies, do <a[^>]*href="\/learn\/m18-l2"[^>]*>module 17<\/a>/);
});

test("a listening paper with recordings read as text shows its score as practice with text, and no level or module of listening", () => {
  const right = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`q${i + 1}`, { right: i < 20, tries: 1 }]));
  // The server can't give a level here, but even one from an old page isn't shown.
  for (const level of [null, { kind: "range", low: 9, high: null }] as const) {
    const html = page("listening", right, null, level, ["q3", "q39"]);
    expect(html).toContain("20 of 39 right");
    expect(html).toContain("Practice with text");
    expect(html).toContain("you read 2 of 39 recordings as text");
    expect(html).not.toMatch(/NCLC|Your estimated level|To work on this|nothing to go over/);
    expect(html).toContain('href="/practice/weak-spots"');
    expect(html.match(/<details/g)).toHaveLength(39);
  }
  expect(page("listening", right, null, { kind: "range", low: 5, high: 6 }, [])).toContain("About NCLC 5 to 6");
});

test("without a voice, the start of the listening paper says that it gives no level", () => {
  expect(NO_VOICE.listening).toContain("gives no listening level");
});
