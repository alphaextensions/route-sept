import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { Check } from "@/lib/checks/types";
import { Overview } from "./Overview";

const atReading: Check = {
  id: "c1",
  startedAt: "2026-03-01T10:00:00.000Z",
  finishedAt: null,
  current: "reading",
  running: false,
  outOfTime: false,
  listening: { attemptId: "a1", right: 3 },
  reading: { attemptId: "a2", right: null },
  scores: { listening: { correct: 3, answered: 6, total: 6, asText: 0 }, reading: null },
  writing: null,
  speaking: null,
};

const minutes = { listening: 5, reading: 9, writing: 8, speaking: 3 };
const overview = (check: Check, timeUp: boolean, started = false) =>
  renderToStaticMarkup(<Overview check={check} started={started} minutes={minutes} timeUp={timeUp} begin={async () => {}} />);

test("the note about the time names the part that ran out, and goes once the next part has started", () => {
  const atWriting: Check = { ...atReading, current: "writing", reading: { attemptId: "a2", right: 3 } };
  expect(overview(atReading, true)).toContain("The time for listening ran out");
  expect(overview(atWriting, true)).toContain("The time for reading ran out");
  expect(overview(atReading, false)).not.toContain("ran out");
  expect(overview({ ...atReading, running: true }, true, true)).not.toContain("ran out");
  // An old address: writing has no clock.
  expect(overview({ ...atWriting, current: "speaking", writing: { text: "Salut" } }, true)).not.toContain("ran out");
});
