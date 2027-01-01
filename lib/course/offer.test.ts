import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import outline from "@/content/course/course.json";
import { REVIEW_SESSION } from "./limits";
import { courseFacts, durationText, exampleDay, premiumModules, sampleLesson, skillTimes } from "./offer";

type File = { minutes: number; steps: { id: string; type: string }[]; phrases: unknown[] };
// Counted here from the files themselves, not from what the site loads.
const folder = new URL("../../content/course/lessons/", import.meta.url);
const files = readdirSync(folder).filter((name) => name.startsWith("m")).map((name): [string, File] => [name.replace(".json", ""), JSON.parse(readFileSync(new URL(name, folder), "utf8"))]);
const sum = (list: typeof files, of: (file: File) => number) => list.reduce((total, [, file]) => total + of(file), 0);
const steps = (type: string) => (file: File) => file.steps.filter((step) => step.type === type).length;

test("the whole course is counted from the lesson files", () => {
  const lessons = files.filter(([id]) => !id.endsWith("-check"));
  expect(courseFacts.all).toEqual({
    modules: outline.modules.length,
    lessons: lessons.length,
    checkpoints: files.length - lessons.length,
    minutes: sum(files, ({ minutes }) => minutes),
    phrases: sum(files, ({ phrases }) => phrases.length),
    writing: sum(files, steps("write")),
    speaking: sum(files, steps("speak")),
    mocks: outline.mocks.length,
  });
  expect(courseFacts.hours).toBe(Math.round(courseFacts.all.minutes / 60));
});

test("the free part is counted from the free modules alone", () => {
  const free = outline.modules.filter((module) => module.free).map(({ id }) => id);
  const own = files.filter(([id]) => free.includes(id.split("-")[0]));
  expect(courseFacts.free).toEqual({
    modules: free.length,
    lessons: own.filter(([id]) => !id.endsWith("-check")).length,
    checkpoints: free.length,
    minutes: sum(own, ({ minutes }) => minutes),
    phrases: sum(own, ({ phrases }) => phrases.length),
    writing: sum(own, steps("write")),
    speaking: sum(own, steps("speak")),
    mocks: 0,
  });
  expect(premiumModules).toBe(`${free.length + 1} to ${outline.modules.length}`);
});

test("the time of each skill adds up to the whole, and every module is in one of them", () => {
  expect(skillTimes.reduce((total, { minutes }) => total + minutes, 0)).toBe(courseFacts.all.minutes);
  expect(skillTimes.flatMap(({ modules }) => modules).sort((a, b) => a - b)).toEqual(outline.modules.map((_, i) => i + 1));
  expect(skillTimes.find(({ skill }) => skill === "listening")!.modules).toEqual(
    outline.modules.flatMap(({ skill }, i) => (skill === "listening" ? [i + 1] : [])),
  );
});

test("what a visitor can try is an explanation and a question of a free lesson, and nothing else of it", () => {
  const { id, steps, total } = sampleLesson;
  expect(outline.modules.find((module) => module.id === id.split("-")[0])!.free).toBe(true);
  expect([steps.teach.type, steps.choice.type]).toEqual(["explain", "choice"]);
  const lesson = files.find(([other]) => other === id)![1];
  expect(total).toBe(lesson.steps.length);
  // The page says that these come after them.
  expect(lesson.steps.slice(lesson.steps.findIndex((step) => step.id === steps.choice.id) + 1).map(({ type }) => type)).toEqual(
    expect.arrayContaining(["listen", "read", "speak"]),
  );
});

test("the example day has the phrases of the first lesson and then the second lesson", () => {
  const { "m01-l1": first, "m01-l2": second } = Object.fromEntries(files);
  expect(exampleDay).toMatchObject({ phrases: Math.min(first.phrases.length, REVIEW_SESSION), lesson: { id: "m01-l2", minutes: second.minutes } });
});

test("a time reads as hours and minutes", () => {
  expect([45, 60, 245].map(durationText)).toEqual(["45 min", "1 h", "4 h 5 min"]);
});
