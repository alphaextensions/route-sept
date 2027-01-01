import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import outline from "@/content/course/course.json";
import type { Step } from "@/content/course/steps";
import { testCheckpoint, testLesson } from "@/content/course/test-lesson";
import type { Progress } from "@/lib/course/progress";
import { LessonPlayer } from "./LessonPlayer";
import { copyOf, LostList } from "./LostWork";
import { SpeakingQuestion } from "@/components/check/SpeakingQuestion";
import { SampleQuestion } from "@/components/landing/SampleQuestion";
import { lessonPlace, MOCKS, MODULES } from "./places";
import { PhraseList } from "./PhraseList";
import { Choice } from "./steps/Choice";
import { speakingTime } from "./speaking-time";
import { Speak } from "./steps/Speak";
import { Match } from "./steps/Match";
import { Upgrade } from "./Upgrade";

const covers = [1, 2, 3, 4].map((n) => ({ id: `m12-l${n}`, title: `Lesson ${n}` }));
const next = { id: "m13-l1", title: "Later", kind: "lesson", locked: false } as const;
function player(file: { steps: Step[] }, kind: "lesson" | "checkpoint", saved: Progress | null, changes: { seed?: string; next?: typeof next | null } = {}) {
  const lesson = { id: "m12-check", kind, title: "T", goal: "G", minutes: 15, steps: file.steps, phrases: [] };
  return renderToStaticMarkup(
    <LessonPlayer userId="u" seed="s" lesson={lesson} moduleTitle="M" covers={covers} next={next} saved={saved} texts={{}} extra={null} {...changes} />,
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

test("skipped tasks are offered again, and not hidden behind praise", () => {
  const { steps } = testLesson("m12-l1");
  const right = steps.map(({ id }) => [id, { right: true, tries: 1 }] as const);
  const end = (answers: Progress["answers"]) =>
    player({ steps }, "lesson", { run: 1, step: steps.length, answers, runFirstRight: 7, runMarked: 7, firstRight: 7, marked: 7, doneAt: "2026-03-01T00:00:00Z" });
  const all = end(Object.fromEntries(right));
  expect(all).toContain("Every answer was right first time.");
  expect(all).not.toContain("skipped");
  const some = end({ ...Object.fromEntries(right), w1: { right: false, tries: 1 }, s1: { right: false, tries: 1 } });
  expect(some).not.toContain("Every answer");
  expect(some).toContain("2 tasks aren’t done yet: skipped, or shorter than asked");
  const list = some.slice(some.indexOf('id="skipped"'));
  expect(list).toContain("Écrivez à un ami.");
  expect(list).toContain("Présentez-vous.");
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

test("a speaking task with an examiner is worded by who asks, before the preparation and after it", () => {
  const questions = [{ text: "Bonjour, je vous écoute.", seconds: 20 }, { text: "Il reste une place.", seconds: 20 }];
  for (const [task, prepSeconds] of [[1, 0], [2, 0], [2, 120], [3, 0]] as const) {
    const speak = { ...testLesson().steps.find(({ type }) => type === "speak")!, task, prepSeconds, seconds: 60, questions } as Step;
    const html = player({ steps: [speak] }, "lesson", null);
    expect(html).toContain(task === 2 ? "the examiner replies 2 times" : "The examiner asks 2 questions");
    expect(html.includes("The examiner asks")).toBe(task !== 2);
    expect(html).toContain("It takes about 50 seconds in all");
  }
});

test("a request that was closed without an answer on record: its card says when to ask again, and has no form", () => {
  const html = renderToStaticMarkup(<Upgrade learner="u" testDate={null} access={{ state: "none", askFrom: "2026-03-08T12:00:00Z" }} />);
  expect(html).toContain("Your request is closed");
  expect(html).toMatch(/You can ask again from <time[^>]*>March 8, 2026/);
  expect(html).not.toMatch(/<form|Send a request/);
  expect(renderToStaticMarkup(<Upgrade learner="u" testDate={null} access={{ state: "none", askFrom: null }} />)).toMatch(/Send a request[^]*<form/);
});

test("premium ends on the day that staff chose, wherever the learner is", () => {
  // The last second of 5 March in Toronto: already the 6th in UTC and in Paris.
  const html = renderToStaticMarkup(<Upgrade learner="u" testDate={null} access={{ state: "premium", until: "2027-03-06T04:59:59Z", asked: false }} />);
  expect(html).toMatch(/until <time[^>]*>March 5, 2027</);
});

test("nothing is called saved before the device's own storage has been read", () => {
  const write = testLesson().steps.filter(({ type }) => type === "write");
  for (const steps of [write, testLesson().steps]) expect(player({ steps }, "lesson", null)).not.toMatch(/>(Saved|Saving…|Not saved yet)</);
});

test("texts that can't be saved are copied with the place they come from", () => {
  // The number is the place in the course, as on the course page, whatever the id.
  expect(MODULES).toEqual(outline.modules.map(({ id }) => id));
  expect(MOCKS).toEqual(outline.mocks.map(({ id }) => id));
  // As their titles count them.
  for (const { id, title } of outline.mocks) expect(lessonPlace(`${id}-reading`)).toBe(`${title}, reading`);
  const last = outline.modules.length;
  expect(["m02-l1", "m13-l4", "m12-check", "x01-writing", "other"].map(lessonPlace)).toEqual([
    "Module 2, lesson 1", "Module 12, lesson 4", `Module ${last}, checkpoint`, "Mock exam 2, writing", "An earlier lesson",
  ]);
  expect(copyOf([{ lesson: "m02-l1", text: "Un" }, { lesson: "m03-l2", text: "Deux" }])).toBe("Module 2, lesson 1\n\nUn\n\n\nModule 3, lesson 2\n\nDeux\n");
});

test("before work is removed, all that goes is named: the texts, and the answers too", () => {
  const text = { lesson: "m02-l1", step: "w1", text: "Bonjour Clara", stored: "1" };
  const answers = { lesson: "m03-l2", step: null, text: null, stored: "2" };
  const both = renderToStaticMarkup(<LostList items={[text, answers]} />);
  expect(both).toContain("Bonjour Clara");
  expect(both).toContain("Module 3, lesson 2: your answers");
  const only = renderToStaticMarkup(<LostList items={[answers]} />);
  expect(only).toContain("Module 3, lesson 2: your answers");
  expect(only).not.toContain("Download");
  // A text that the learner had emptied is nothing to copy, but it is named.
  expect(renderToStaticMarkup(<LostList items={[{ ...text, text: "" }]} />)).toContain("Module 2, lesson 1: a text that you emptied");
});

test("a screen reader is told which words are French, in controls and in notes", () => {
  const phrases = renderToStaticMarkup(<PhraseList phrases={[{ fr: "Merci.", en: "Not « désolé »", note: "Also « merci bien »" }]} />);
  expect(phrases).toMatch(/<span lang="fr">«[^<]*désolé/);
  expect(phrases).toMatch(/<span lang="fr">«[^<]*merci bien/);
  const pairs = [{ left: "Écrire un court message", right: "Writing, task 1" }, { left: "Défendre son point de vue", right: "Speaking, task 3" }];
  const match = renderToStaticMarkup(<Match step={{ id: "m2", type: "match", prompt: "Match", pairs }} seed="s" answered={false} onAnswer={() => {}} onNext={() => {}} />);
  const buttons = [...match.matchAll(/<button[^>]*>/g)].map(([tag]) => tag);
  expect(buttons.filter((tag) => tag.includes("aria-expanded")).every((tag) => tag.includes('lang="fr"'))).toBe(true);
  expect(buttons.filter((tag) => tag.includes('lang="en"')).length).toBeGreaterThan(0);
  const sample = renderToStaticMarkup(<SampleQuestion audio="" question="Où ?" options={["Ici", "Là", "Loin", "Près"]} solution={0} because="" said="" />);
  expect(sample.match(/<button[^>]*lang="fr"/g)).toHaveLength(4);
});

test("a speaking task of a lesson gives the learner their extra time, for each answer to an examiner too", () => {
  const task = { id: "s1", type: "speak", task: 2, prompt: "Sujet", prepSeconds: 60, seconds: 120, ideas: ["Une idée"], modelAnswer: "Voilà." } as const;
  const show = (extra: 50 | null, more: object = {}) =>
    renderToStaticMarkup(<Speak step={{ ...task, ...more } as unknown as Extract<Step, { type: "speak" }>} extra={extra} onNext={() => {}} onSkip={() => {}} />);
  expect(show(null)).toContain("You have 60 seconds to prepare, then up to 2 minutes to speak.");
  expect(show(null)).toContain("Turn on extra time");
  expect(show(null)).not.toContain("Your extra time is on");
  expect(show(50)).toContain("You have 90 seconds to prepare, then up to 3 minutes to speak.");
  expect(show(50)).toContain("you have 50% more time here than in the exam");
  const questions = [{ text: "Oui ?", seconds: 20 }, { text: "Non ?", seconds: 20 }];
  expect(show(null, { questions })).toContain("After each reply you have 20 seconds");
  expect(show(50, { questions })).toContain("After each reply you have 30 seconds");
});

test("a speaking task 2 without replies says before it starts that the page can't answer", () => {
  const line = "This page can’t answer you. After each question, pause and imagine the reply, then go on.";
  const task = { id: "s2", type: "speak", task: 2, prompt: "Sujet", prepSeconds: 120, seconds: 210, ideas: ["Une idée"], modelAnswer: "Voilà." };
  const lesson = (more: object) =>
    renderToStaticMarkup(<Speak step={{ ...task, ...more } as unknown as Extract<Step, { type: "speak" }>} extra={null} onNext={() => {}} onSkip={() => {}} />);
  // Before the time to prepare, and where there is none.
  expect(lesson({})).toContain(line);
  expect(lesson({ prepSeconds: 0 })).toContain(line);
  expect(lesson({ questions: [{ text: "Oui ?", seconds: 20 }, { text: "Non ?", seconds: 20 }] })).not.toContain(line);
  expect(lesson({ task: 3 })).not.toContain(line);
  // As a mock exam shows it: in sight while the learner prepares.
  const exam = renderToStaticMarkup(
    <SpeakingQuestion exam replies title="Task 2 of 3" question={{ text: "Sujet" }} maxSeconds={210} prepareSeconds={120} microphone onMicrophone={() => {}} busy={false} next="Go on" onNext={() => {}} />,
  );
  expect(exam).toContain(line);
});

test("a task with a scripted examiner says how the examiner works, and every moment follows the extra time", () => {
  const task = { id: "s3", type: "speak", task: 3, prompt: "Sujet", prepSeconds: 0, seconds: 270, ideas: ["Une idée"], modelAnswer: "Voilà." } as const;
  const interruptions = [50, 110, 170].map((at) => ({ at, text: "Pourquoi ?" }));
  const show = (more: object) =>
    renderToStaticMarkup(<Speak step={{ ...task, ...more } as unknown as Extract<Step, { type: "speak" }>} extra={null} onNext={() => {}} onSkip={() => {}} />);
  expect(show({ interruptions })).toContain("Speak for up to 4 minutes 30. The examiner cuts in 3 times");
  for (const prepSeconds of [0, 120]) {
    const html = show({ task: 2, prepSeconds, replies: ["Oui.", "Non."] });
    expect(html).toContain("the examiner replies in a few words");
    expect(html).not.toContain("This page can’t answer you");
  }
  expect(speakingTime({ seconds: 270, prepSeconds: 0, interruptions }, 50)).toMatchObject({
    seconds: 405,
    script: { kind: "interruptions", cues: [{ at: 75 }, { at: 165 }, { at: 255 }] },
  });
});

test("a question in French is marked as French, and one in English is not", () => {
  const show = (prompt: string) =>
    renderToStaticMarkup(<Choice step={{ id: "c1", type: "choice", prompt, options: ["a", "b", "c", "d"], answer: 0, why: "Because." }} seed="s" answered={false} onAnswer={() => {}} onNext={() => {}} />);
  expect(show("Que suggère cette fin ?")).toMatch(/<h2[^>]*><span lang="fr">Que suggère cette fin/);
  expect(show("What does « bref » mean?")).toContain('What does <span lang="fr">«');
});
