import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import type { TodayData } from "@/lib/course/today";
import { TodayView } from "./TodayView";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const DAY = "2026-03-01";
const plan = { next: null, reviews: 0, pace: "none", lessonsLeft: 0, lockedLeft: 0, daysLeft: null, perWeek: null } as const;
/** The page as the server sends it: without JavaScript it shows the server's day. */
function page(changes: Partial<TodayData>, planned: Partial<TodayData["plans"][string]> = {}) {
  const data: TodayData = {
    testDate: null, dailyMinutes: null, serverDay: DAY, plans: { [DAY]: { ...plan, ...planned } }, dueDays: [], lessons: [],
    finished: [{ title: "The last one", minutes: 25, doneAt: "2026-03-01T12:00:00Z" }], test: null, testFirst: false, shown: {}, ...changes,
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

test("one locked lesson and one phrase are not said in the plural", () => {
  const text = page({ dueDays: [{ due: "2026-03-02", count: 1 }] }, { lockedLeft: 1 });
  expect(text).toContain("One more lesson is part of premium. The next phrase comes back tomorrow.");
  expect(text).not.toContain("You have finished the course");
  expect(page({}, { lockedLeft: 5 })).toContain("The other 5 lessons are part of premium.");
});
