import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { Check } from "@/lib/checks/types";
import { Overview } from "./Overview";

const finished: Check = {
  id: "c1",
  startedAt: "2026-03-01T10:00:00.000Z",
  finishedAt: "2026-03-01T10:25:00.000Z",
  current: null,
  running: false,
  listening: { attemptId: "a1", right: 3 },
  reading: { attemptId: "a2", right: 3 },
  writing: { text: "Salut" },
  speaking: { skipped: true },
};

const minutes = { listening: 5, reading: 9, writing: 8, speaking: 3 };
const overview = (check: Check, timeUp: boolean, started = false) =>
  renderToStaticMarkup(<Overview check={check} started={started} minutes={minutes} timeUp={timeUp} begin={async () => {}} />);

test("a finished test shows four done parts and no way on", () => {
  const html = overview(finished, false);
  expect(html.match(/>Done</g)).toHaveLength(4);
  expect(html).not.toMatch(/To do|In progress|<button|href/);
});

test("the note about the time names the part that ran out, and goes once the next part has started", () => {
  const reading: Check = { ...finished, finishedAt: null, current: "reading", reading: { attemptId: "a2", right: null }, writing: null, speaking: null };
  const writing: Check = { ...reading, current: "writing", reading: { attemptId: "a2", right: 3 } };
  expect(overview(reading, true)).toContain("The time for listening ran out");
  expect(overview(writing, true)).toContain("The time for reading ran out");
  expect(overview(reading, false)).not.toContain("ran out");
  expect(overview({ ...reading, running: true }, true, true)).not.toContain("ran out");
  // An old address: writing has no clock, and a finished test has nothing next.
  expect(overview({ ...writing, current: "speaking", writing: { text: "Salut" } }, true)).not.toContain("ran out");
  expect(overview(finished, true)).not.toContain("ran out");
});
