import { describe, expect, test } from "vitest";
import rawCourse from "./course.json";
import { courseFile, lessonFile, paperFile, tooLong, type LessonFile, type Step } from "./schema";
import { isMarked, paperSkills } from "./steps";
import { testCheckpoint, testLesson, testPaper } from "./test-lesson";

function issues(lesson: LessonFile) {
  return lessonFile.safeParse(lesson).error?.issues.map(({ path, message }) => `${path.join(".")}: ${message}`) ?? [];
}
function withStep<T extends Step["type"]>(type: T, change: Partial<Extract<Step, { type: T }>>) {
  const lesson = testLesson();
  const index = lesson.steps.findIndex((step) => step.type === type);
  Object.assign(lesson.steps[index], change);
  return { lesson, index };
}

describe("a lesson file", () => {
  test("passes with one step of every type", () => {
    const lesson = testLesson();
    expect(issues(lesson)).toEqual([]);
    expect(new Set(lesson.steps.map((step) => step.type)).size).toBe(11);
    expect(lesson.steps.filter(isMarked).map((step) => step.type)).toEqual(["choice", "gap", "order", "match", "dictation", "listen", "read"]);
  });

  test("fails when two steps share an id", () => {
    const { lesson, index } = withStep("tip", { id: "e1" });
    expect(issues(lesson)).toEqual([`steps.${index}.id: Duplicate step id "e1"`]);
  });

  test.each(["Je ___ ___ là.", "Je ____ là.", "Je _____ là.", "Je __ là.", "Je _ ___ là.", "Je suis là."])("fails with the gap sentence %j", (sentence) => {
    const { lesson, index } = withStep("gap", { sentence });
    expect(issues(lesson)).toEqual([`steps.${index}.sentence: needs exactly one ___`]);
  });

  test("fails when a gap answer has no letter or digit", () => {
    const { lesson, index } = withStep("gap", { answers: ["suis", "…"] });
    expect(issues(lesson)).toEqual([`steps.${index}.answers.1: needs a letter or a digit`]);
  });

  test("fails when a dictation has no word", () => {
    const { lesson, index } = withStep("dictation", { text: "… !" });
    expect(issues(lesson)).toEqual([`steps.${index}.text: needs a letter`]);
  });

  test("fails when a dictation has a digit", () => {
    const { lesson, index } = withStep("dictation", { text: "Le bus de 8 heures." });
    expect(issues(lesson)).toEqual([`steps.${index}.text: has a number: leave numbers out of dictations`]);
  });

  test("fails with 5 marked steps", () => {
    const lesson = testLesson();
    lesson.steps = lesson.steps.filter((step) => step.type !== "order" && step.type !== "match");
    expect(issues(lesson)).toEqual(["steps: A lesson needs at least 6 marked steps"]);
  });

  test.each(["choice", "listen", "read"] as const)("fails when a %s step repeats an option", (type) => {
    const { lesson, index } = withStep(type, { options: ["Un", "Deux", "Un ", "Quatre"] });
    expect(issues(lesson)).toEqual([`steps.${index}.options: Two options are the same`]);
  });

  test("fails when a match step repeats a left item", () => {
    const { lesson, index } = withStep("match", {
      pairs: [{ left: "un", right: "one" }, { left: "un", right: "two" }, { left: "trois", right: "three" }, { left: "quatre", right: "four" }],
    });
    expect(issues(lesson)).toEqual([`steps.${index}.pairs: Two left items are the same`]);
  });

  test("fails when every right item is the same, but one may come back", () => {
    const pairs = (...rights: string[]) => rights.map((right, i) => ({ left: `mot ${i}`, right }));
    expect(issues(withStep("match", { pairs: pairs("masculin", "féminin", "masculin", "féminin") }).lesson)).toEqual([]);
    const { lesson, index } = withStep("match", { pairs: pairs("masculin", "masculin", "masculin", "masculin") });
    expect(issues(lesson)).toEqual([`steps.${index}.pairs: The right items are all the same`]);
  });

  test("fails when an order step's words are all the same", () => {
    expect(issues(withStep("order", { words: ["nous", "nous", "levons"] }).lesson)).toEqual([]);
    const { lesson, index } = withStep("order", { words: ["non", "non", "non"] });
    expect(issues(lesson)).toEqual([`steps.${index}.words: The words are all the same`]);
  });

  test.each(["Use «être.", "Use être».", "Use »être«."])("fails with the unpaired quotes of %j", (body) => {
    const { lesson, index } = withStep("tip", { body: [body] });
    expect(issues(lesson)).toEqual([`steps.${index}.body.0: « and » don't pair up`]);
  });

  test.each([[19, false], [20, true], [40, true], [41, false]])("a model answer of %i words for 20 to 40: %s", (count, ok) => {
    const { lesson, index } = withStep("write", { modelAnswer: "mot ".repeat(count) + "!" });
    expect(issues(lesson)).toEqual(ok ? [] : [`steps.${index}.modelAnswer: has ${count} words, not 20 to 40`]);
  });

  test("fails without an explain step", () => {
    const lesson = testLesson();
    lesson.steps.shift();
    expect(issues(lesson)).toEqual(["steps: A lesson needs an explain step"]);
  });

  test("fails with 5 phrases", () => {
    const lesson = testLesson();
    lesson.phrases.pop();
    expect(issues(lesson)).toEqual(["phrases: A lesson needs at least 6 phrases"]);
  });

  test("fails when a writing task's least words exceed its most", () => {
    const { lesson, index } = withStep("write", { minWords: 40, maxWords: 20 });
    expect(issues(lesson)).toEqual([`steps.${index}.maxWords: maxWords is below minWords`]);
  });
});

describe("a phrase", () => {
  const also = (...answers: string[]) => {
    const lesson = testLesson();
    lesson.phrases[1].also = answers;
    return issues(lesson);
  };
  test("may have other right answers, each different", () => {
    expect(also("Deuxième", "Second")).toEqual([]);
    expect(also("Deux")).toEqual(["phrases.1.also: An alternative repeats the phrase or another one"]);
    expect(also("Second", "Second")).toEqual(["phrases.1.also: An alternative repeats the phrase or another one"]);
    expect(also()).toHaveLength(1);
  });
});

describe("a speaking step", () => {
  const questions = [{ text: "Où habitez-vous ?", seconds: 20 }, { text: "Et votre travail ?", seconds: 25 }];

  test("may have the examiner's questions and a checklist", () => {
    expect(issues(withStep("speak", { questions, seconds: 45, checklist: ["One", "Two", "Three"] }).lesson)).toEqual([]);
  });

  test("fails when its time is shorter than its questions", () => {
    const { lesson, index } = withStep("speak", { questions, seconds: 44 });
    expect(issues(lesson)).toEqual([`steps.${index}.seconds: is 44, but the questions take 45`]);
  });

  test.each([
    ["questions", { questions: questions.slice(1) }],
    ["questions", { questions: Array(9).fill(questions[0]), seconds: 270 }],
    ["questions.0.seconds", { questions: [{ text: "Oui ?", seconds: 9 }, questions[0]] }],
    ["questions.0.seconds", { questions: [{ text: "Oui ?", seconds: 61 }, questions[0]] }],
    ["checklist", { checklist: ["One", "Two"] }],
    ["checklist", { checklist: Array.from("1234567") }],
  ])("fails with a wrong number in %s", (path, change) => {
    const { lesson, index } = withStep("speak", change);
    expect(issues(lesson)).toEqual([expect.stringContaining(`steps.${index}.${path}: `)]);
  });
});

describe("the script of an examiner", () => {
  const replies = ["Oui.", "Non.", "Ça dépend.", "Pas toujours.", "C'est possible.", "Il y a une limite."];
  const at = (...seconds: number[]) => seconds.map((at) => ({ at, text: "Pourquoi ?" }));
  const speak = (change: object) => {
    const { lesson, index } = withStep("speak", { questions: undefined, seconds: 270, ...change });
    return issues(lesson).map((issue) => issue.replace(`steps.${index}.`, ""));
  };

  test("may reply in task 2, and cut in during task 3", () => {
    expect(speak({ task: 2, replies })).toEqual([]);
    expect(speak({ task: 3, interruptions: at(50, 110, 170, 230) })).toEqual([]);
  });

  test.each([
    ["replies: Only task 2 has replies", { task: 3, replies }],
    ["interruptions: Only task 3 has interruptions", { task: 1, interruptions: at(50, 110, 170) }],
    ["questions: A task with replies or interruptions has no questions", { task: 2, replies, questions: [{ text: "Oui ?", seconds: 20 }, { text: "Non ?", seconds: 20 }] }],
    ["replies: Two replies are the same", { task: 2, replies: [...replies, "Oui."] }],
    ["replies.0: has more than 8 words", { task: 2, replies: ["un deux trois quatre cinq six sept huit neuf", ...replies] }],
    ["interruptions.1.at: leaves 20 seconds to answer, less than 30", { task: 3, interruptions: at(50, 110, 130) }],
    ["interruptions.0.at: leaves -60 seconds to answer, less than 30", { task: 3, interruptions: at(110, 50, 170) }],
    ["interruptions.2.at: leaves 20 seconds to answer, less than 30", { task: 3, interruptions: at(50, 110, 250) }],
  ])("fails: %s", (message, change) => {
    expect(speak(change)).toEqual([message]);
  });
});

describe("the length of recordings and texts", () => {
  const words = (count: number) => "mot ".repeat(count) + "!";
  test.each([["B1", 60, 120], ["B2", 200, 300]] as const)("%s: up to %i words to hear and %i to read", (level, listen, read) => {
    const lesson = (more: number) => {
      const { lesson } = withStep("listen", { script: [{ voice: "F", text: words(listen - 10) }, { voice: "M", text: words(10 + more) }] });
      Object.assign(lesson.steps.find((step) => step.type === "read")!, { text: words(read + more) });
      return lesson.steps;
    };
    expect(tooLong(lesson(0), level)).toEqual([]);
    expect(tooLong(lesson(1), level).map(({ message }) => message)).toEqual([
      `has ${listen + 1} words, more than ${listen} (${level})`, `has ${read + 1} words, more than ${read} (${level})`,
    ]);
  });
});

describe("a checkpoint file", () => {
  test("passes with only marked steps", () => {
    expect(issues(testCheckpoint())).toEqual([]);
  });

  test("fails with an explain step", () => {
    const checkpoint = testCheckpoint();
    checkpoint.steps.push(testLesson().steps[0]);
    expect(issues(checkpoint)).toEqual(["steps: A checkpoint has only marked steps"]);
  });

  test("fails with 11 or 13 questions", () => {
    const few = testCheckpoint();
    const last = few.steps.pop()!;
    expect(issues(few)).toEqual(["steps: A checkpoint has exactly 12 marked steps"]);
    const many = testCheckpoint();
    many.steps.push({ ...last, id: "g13" });
    expect(issues(many)).toEqual(["steps: A checkpoint has exactly 12 marked steps"]);
  });

  test("fails with phrases", () => {
    expect(issues({ ...testCheckpoint(), phrases: [{ fr: "Merci", en: "Thank you" }] })).toEqual(["phrases: A checkpoint has no phrases"]);
  });
});

describe("the lesson that a checkpoint step is about", () => {
  test("every step names one of its own module", () => {
    const checkpoint = testCheckpoint("m02-check");
    Object.assign(checkpoint.steps[0], { lesson: undefined });
    Object.assign(checkpoint.steps[1], { lesson: "m01-l2" });
    Object.assign(checkpoint.steps[2], { lesson: "m02-check" });
    expect(issues(checkpoint)).toEqual([0, 1, 2].map((i) => `steps.${i}.lesson: A checkpoint step names a lesson of its module, such as m02-l1`));
  });

  test("a lesson's own steps have none", () => {
    const { lesson, index } = withStep("gap", { lesson: "m01-l1" });
    expect(issues(lesson)).toEqual([`steps.${index}.lesson: Only checkpoint steps name a lesson`]);
  });
});

describe("a paper of a mock exam", () => {
  const issues = (paper: unknown) => paperFile.safeParse(paper).error?.issues.map(({ path, message }) => `${path.join(".")}: ${message}`) ?? [];
  const words = (count: number) => "mot ".repeat(count).trim();
  function changed(id: string, i: number, change: object) {
    const paper = testPaper(id);
    Object.assign(paper.steps[i], change);
    return issues(paper);
  }

  test.each(paperSkills)("%s passes", (skill) => expect(issues(testPaper(`x01-${skill}`))).toEqual([]));

  test("has its number of steps, of its own kind, numbered from 1", () => {
    const paper = testPaper("x01-reading");
    paper.steps.pop();
    expect(issues(paper)).toEqual(["steps: A reading paper has exactly 39 steps"]);
    expect(changed("x01-reading", 2, { id: "r3" })).toEqual(['steps.2.id: Expected "q3"']);
    const mixed = testPaper("x01-listening");
    mixed.steps[4] = { ...testPaper("x01-reading").steps[4] };
    expect(issues(mixed)).toEqual(["steps.4.type: A listening paper has only listen steps"]);
  });

  test("has no fields of a lesson", () => {
    expect(issues({ ...testPaper(), phrases: [] })).toHaveLength(1);
    expect(changed("x01-listening", 0, { lesson: "m01-l1" })).toEqual(["steps.0.lesson: Only checkpoint steps name a lesson"]);
  });

  test("a recording is as long as its third allows, and all fit the time", () => {
    const script = (count: number) => ({ script: [{ voice: "F", text: words(count) }] });
    expect(changed("x01-listening", 12, script(61))).toEqual(["steps.12.script: has 61 words, more than 60 in this third of the paper"]);
    expect(changed("x01-listening", 13, script(120))).toEqual([]);
    expect(changed("x01-listening", 26, script(200))).toEqual([]);
    expect(changed("x01-reading", 26, { text: words(301) })).toEqual(["steps.26.text: has 301 words, more than 300 in this third of the paper"]);
    const long = testPaper("x01-listening");
    long.steps.slice(-13).concat(long.steps.slice(13, 18)).forEach((step, i) => Object.assign(step, script(i < 13 ? 200 : 50)));
    expect(issues(long)).toEqual([expect.stringMatching(/^steps: have \d+ words together, more than 2800$/)]);
  });

  test("the tasks have the exam's order, lengths and times", () => {
    expect(changed("x01-writing", 1, { maxWords: 160 })).toEqual(["steps.1.minWords: Task 2 has 120 to 150 words"]);
    expect(changed("x01-writing", 2, { task: 2 })).toEqual(["steps.2.task: Expected 3: the tasks are in order"]);
    expect(changed("x01-speaking", 1, { prepSeconds: 60 })).toEqual(["steps.1.seconds: Task 2 has prepSeconds 120 and seconds 210"]);
    expect(changed("x01-speaking", 2, { checklist: undefined })).toEqual(["steps.2.checklist: Every speaking task of a paper has a checklist"]);
    expect(changed("x01-speaking", 0, { questions: undefined })).toEqual(["steps.0.questions: Task 1 has the examiner's questions"]);
    const questions = Array(6).fill({ text: "Oui ?", seconds: 16 });
    expect(changed("x01-speaking", 0, { questions })).toEqual(["steps.0.questions: take 126 seconds with 5 to ask each one, more than 120"]);
  });
});

describe("the course outline", () => {
  test("course.json passes", () => {
    expect(courseFile.safeParse(rawCourse).success).toBe(true);
  });

  test("fails when a lesson is out of order", () => {
    const course = structuredClone(rawCourse);
    course.modules[0].lessons.reverse();
    expect(courseFile.safeParse(course).error?.issues[0]).toMatchObject({ path: ["modules", 0, "lessons", 0, "id"], message: "Expected m01-l1" });
  });

  test("fails when two modules share an id", () => {
    const course = structuredClone(rawCourse);
    course.modules[1] = course.modules[0];
    expect(courseFile.safeParse(course).error?.issues).toMatchObject([{ path: ["modules", 1, "id"], message: 'Duplicate module id "m01"' }]);
  });
  test("fails when a mock exam comes twice or after no module", () => {
    const course = structuredClone(rawCourse);
    course.mocks = [course.mocks[0], { ...course.mocks[0], after: "m99" }];
    expect(courseFile.safeParse(course).error?.issues.map(({ message }) => message)).toEqual([`Duplicate mock exam id "${rawCourse.mocks[0].id}"`, 'No module "m99"']);
  });
});
