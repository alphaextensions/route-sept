import { expect, test } from "vitest";
import { examDateError } from "./exam-date";

test("today and later days up to three years ahead can be an exam date", () => {
  for (const day of ["2026-03-10", "2026-03-11", "2029-03-12"]) expect(examDateError(day, "2026-03-10"), day).toBeUndefined();
});

test("a past day, a slip of the finger and something else than a day are told apart", () => {
  expect(examDateError("2026-03-09", "2026-03-10")).toContain("already passed");
  for (const day of ["2029-03-13", "20270-03-10", "2026-02-30", "soon"]) expect(examDateError(day, "2026-03-10"), day).toContain("doesn’t look like");
});
