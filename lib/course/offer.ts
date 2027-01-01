import "server-only";
import type { Step } from "@/content/course/steps";
import { course, getLesson, type Module } from "./content";
import { reviewMinutes } from "./day";
import { REVIEW_SESSION } from "./limits";

// What the public pages say about the course. Every number is counted from the lessons, so it can't go out of date.

/** Only lessons that exist: one that isn't written yet is not on offer. */
const lessonsOf = (modules: Module[]) => modules.flatMap(({ lessons }) => lessons).flatMap(({ id }) => getLesson(id) ?? []);
const minutesOf = (modules: Module[]) => lessonsOf(modules).reduce((sum, { minutes }) => sum + minutes!, 0);

function count(modules: Module[]) {
  const all = lessonsOf(modules);
  const steps = (type: Step["type"]) => all.reduce((sum, lesson) => sum + lesson.steps.filter((step) => step.type === type).length, 0);
  return {
    modules: modules.length,
    lessons: all.filter(({ kind }) => kind === "lesson").length,
    checkpoints: all.filter(({ kind }) => kind === "checkpoint").length,
    minutes: minutesOf(modules),
    phrases: all.reduce((sum, { phrases }) => sum + phrases.length, 0),
    writing: steps("write"),
    speaking: steps("speak"),
    /** They are premium, whatever module they stand after. */
    mocks: modules.some(({ free }) => !free) ? course.mocks.length : 0,
  };
}

const all = count(course.modules);
export const courseFacts = { all, free: count(course.modules.filter(({ free }) => free)), hours: Math.round(all.minutes / 60) };

/** The numbers of the modules that need premium, as "2 to 18". They follow the free ones. */
export const premiumModules = `${courseFacts.free.modules + 1} to ${all.modules}`;

/** Each module with its time, in course order. */
export const moduleTimes = course.modules.map((module, i) => ({ number: i + 1, skill: module.skill, minutes: minutesOf([module]) }));

/** The time for each skill and the numbers of its modules. */
export const skillTimes = (["listening", "reading", "writing", "speaking", "grammar", "exam"] as const).map((skill) => {
  const own = moduleTimes.filter((module) => module.skill === skill);
  return { skill, modules: own.map(({ number }) => number), minutes: own.reduce((sum, { minutes }) => sum + minutes, 0) };
});

export function durationText(minutes: number): string {
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  return [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(" ");
}

/** Two steps of a free lesson that belong together, for a visitor to try. The lesson that they come from is named beside them. */
export const sampleLesson = (() => {
  const { id, title, steps } = getLesson("m01-l2")!;
  const step = <T extends Step["type"]>(type: T, stepId: string) =>
    steps.find((step): step is Extract<Step, { type: T }> => step.type === type && step.id === stepId)!;
  return { id, title, total: steps.length, steps: { teach: step("explain", "e2"), choice: step("choice", "c2") } };
})();

/** What the daily page holds for someone who finished the first lesson the day before. */
export const exampleDay = (() => {
  const [first, second] = lessonsOf(course.modules);
  const phrases = Math.min(first.phrases.length, REVIEW_SESSION);
  return {
    phrases,
    reviewMinutes: reviewMinutes(phrases),
    lesson: { id: second.id, title: second.title, minutes: second.minutes! },
    phrase: first.phrases[0],
  };
})();
