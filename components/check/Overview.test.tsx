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

test("a finished test shows four done parts and no way on", () => {
  const minutes = { listening: 5, reading: 9, writing: 8, speaking: 3 };
  const html = renderToStaticMarkup(<Overview check={finished} minutes={minutes} timeUp={false} begin={async () => {}} />);
  expect(html.match(/>Done</g)).toHaveLength(4);
  expect(html).not.toMatch(/To do|In progress|<button|href/);
});
