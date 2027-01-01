import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import type { TodayData } from "@/lib/course/today";
import { TodayView } from "./TodayView";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const DAY = "2026-03-01";
const plan: TodayData["plans"][string] = { next: null, reviews: 0, pace: "none", lessonsLeft: 0, lockedLeft: 0, daysLeft: null, perWeek: null, minutesADay: null, lessonMinutes: 0, mockMinutes: 0, lessons: [], mock: null };
/** The page as the server sends it: without JavaScript it shows the server's day. */
function page(changes: Partial<TodayData>, planned: Partial<TodayData["plans"][string]> = {}) {
  const data: TodayData = {
    userId: "u", answered: [], weakSpots: 0, modulesLeft: [], testDate: null, dailyMinutes: null, extraTime: null, serverDay: DAY, plans: { [DAY]: { ...plan, ...planned } }, dueDays: [],
    finished: [{ title: "The last one", minutes: 25, doneAt: "2026-03-01T12:00:00Z" }], test: null, testFirst: false, skipped: [], focus: null, shown: {}, ...changes,
  };
  return renderToStaticMarkup(<TodayView data={data}>{null}</TodayView>).replaceAll(/<[^>]+>/g, " ").replaceAll(/\s+/g, " ");
}

test("the finished course: a finish, and what to do now", () => {
  const text = page({});
  expect(text).toContain("You have finished the course");
  expect(text).toContain("Take the initial test again");
  expect(text).toContain("See my progress");
  expect(text).not.toContain("enough for today");
  expect(page({ test: "new" })).not.toContain("Take the initial test again");
});

test("a lesson longer than the day says over how many days to spread it", () => {
  const lesson = { id: "m13-l1", kind: "lesson", title: "A long one", goal: "", moduleTitle: "M", state: "new", minutes: 90 } as const;
  expect(page({ dailyMinutes: 15 }, { lessons: [lesson] })).toContain("About 1 hour 30 minutes: 6 days at 15 minutes a day. Stop when you like, it keeps your place");
  expect(page({}, { lessons: [{ ...lesson, state: "begun", minutes: 40 }] })).toContain("About 40 minutes left: 2 days at 30 minutes a day.");
  expect(page({ finished: [] }, { lessons: [{ ...lesson, minutes: 25 }] })).toMatch(/About 25 minutes Start/);
});

test("a checkpoint that wasn't passed was tried today, not done", () => {
  const text = page({ finished: [{ title: "Checkpoint: Start here", minutes: 15, doneAt: "2026-03-01T12:00:00Z", failed: { firstRight: 7, marked: 12 } }] });
  expect(text).toContain("Tried today Checkpoint: Start here : 7 of 12 right first time, and 9 pass.");
  expect(text).not.toContain("Done today");
  expect(page({})).toContain("Done today");
});

test("the weakest skill is named with its modules, and where the plan goes", () => {
  const modules = [{ number: 3, title: "R", locked: false }, { number: 10, title: "R", locked: false }];
  const focus = { skill: "reading", modules, next: false, later: true } as const;
  expect(page({ focus })).toContain("modules 3 and 10 teach it. Everyone starts with module 1; after it, your plan goes to module 3.");
  expect(page({ focus: { ...focus, next: true, later: false } })).toContain("So your plan goes to module 3 now");
  expect(page({ focus: { ...focus, modules: modules.map((module) => ({ ...module, locked: true })) } })).toContain("They are part of premium.");
});

test("skipped tasks wait on the daily page, three lessons at most", () => {
  const skipped = [1, 2, 3, 4].map((n) => ({ id: `m0${n}-l1`, title: `Lesson ${n}`, count: n }));
  const text = page({ skipped });
  expect(text).toContain("Tasks to finish");
  expect(text).toMatch(/Lesson 1 1 task Lesson 2 2 tasks Lesson 3 3 tasks The course page/);
});

test("a long queue says how many wait, how many are for today, and when that is enough", () => {
  const answered = (count: number) => Array.from({ length: count }, () => "2026-03-01T12:00:00Z");
  const text = page({ dailyMinutes: 45 }, { reviews: 112 });
  expect(text).toContain("Review 40 phrases");
  expect(text).toContain("112 are waiting, and 40 are enough for today. They come 15 at a time");
  expect(page({ dailyMinutes: 45, answered: answered(15) }, { reviews: 97 })).toContain("Review 25 phrases");
  const after = page({ dailyMinutes: 45, answered: answered(40) }, { reviews: 72 });
  expect(after).toContain("You have reviewed 40 phrases today, and that is plenty. 72 more are waiting and can stay until tomorrow, or do a few more now");
  expect(after).not.toContain("Start the review");
});

test("only when the time is short, the learner chooses what to leave out, with what a day takes then", () => {
  const modulesLeft = [{ id: "m07", number: 7, title: "Grammar 2", lessons: 5, minutes: 150, out: false }, { id: "m13", number: 12, title: "Grammar 3", lessons: 5, minutes: 150, out: true }];
  const planned = { pace: "tight", lessonsLeft: 20, lessonMinutes: 600, mockMinutes: 300, daysLeft: 30, perWeek: 5, minutesADay: 43 } as const;
  const text = page({ testDate: "2026-03-31", dailyMinutes: 30, modulesLeft }, planned);
  expect(text).toMatch(/Choose what to leave out .*7\. Grammar 2 \( ?2 hours 30 minutes ?\).*12\. Grammar 3/);
  expect(text).toContain("The mock exams and the last module always stay");
  expect(text).toContain("With this choice: about 45 minutes a day. You have 30.");
  expect(page({ testDate: "2026-03-31", dailyMinutes: 60, modulesLeft: modulesLeft.map((module) => ({ ...module, out: false })) }, { ...planned, pace: "on-track" })).not.toContain("leave out");
});

test("without an exam to come, what was left out can still be put back", () => {
  const left = { id: "m07", number: 7, title: "Grammar 2", lessons: 5, minutes: 150, out: true };
  for (const text of [page({ modulesLeft: [left] }), page({ testDate: "2026-02-01", modulesLeft: [left] }, { pace: "past" })]) {
    expect(text).toMatch(/Choose what to leave out .*7\. Grammar 2/);
    expect(text).not.toContain("With this choice");
  }
  expect(page({ modulesLeft: [{ ...left, out: false }] })).not.toContain("leave out");
});

test("one locked lesson and one phrase are not said in the plural", () => {
  const text = page({ dueDays: [{ due: "2026-03-02", count: 1 }] }, { lockedLeft: 1 });
  expect(text).toContain("One more lesson is part of premium. The next phrase comes back tomorrow.");
  expect(text).not.toContain("You have finished the course");
  expect(page({}, { lockedLeft: 5 })).toContain("The other 5 lessons are part of premium.");
});

test("mistakes of the mock exams that can be practised today have a place in the day, and none has no place", () => {
  expect(page({ weakSpots: 7 })).toMatch(/Practise your weak spots 7 mistakes to practise/);
  expect(page({})).not.toContain("weak spots");
});
