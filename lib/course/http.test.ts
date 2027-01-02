import { expect, test } from "vitest";
import { progressSchema } from "./http";

const sent = { run: 1, step: 39, answers: { q1: { right: true, tries: 1 } }, done: true, today: "2026-03-01" };
const takes = (asText?: unknown) => progressSchema.safeParse({ ...sent, ...(asText !== undefined && { asText }) }).success;

test("a save can name the recordings that were read as text, and one from an older page doesn't", () => {
  expect(takes()).toBe(true);
  expect(takes([])).toBe(true);
  expect(takes(["q1", "q39"])).toBe(true);
  for (const bad of ["q1", [1], ["_before"], ["Bonjour tout le monde"], null, Array.from({ length: 101 }, () => "q1")]) expect(takes(bad)).toBe(false);
});
