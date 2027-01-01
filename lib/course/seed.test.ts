import { expect, test } from "vitest";
import { shuffled } from "./answers";
import { learnerSeed } from "./seed";

const learners = Array.from({ length: 200 }, (_, i) => `1f0c5e3a-0000-4000-8000-${String(i).padStart(12, "0")}`);

test("a learner keeps the same seed, and it doesn't show who it is", () => {
  const [learner] = learners;
  expect(learnerSeed(learner)).toBe(learnerSeed(learner));
  expect(learnerSeed(learner)).toMatch(/^[0-9a-f]{12}$/);
  expect(learner.replaceAll("-", "")).not.toContain(learnerSeed(learner));
});

test("the right option stands in every place about equally often, over learners", () => {
  const places = [0, 0, 0, 0];
  for (const learner of learners) places[shuffled(["right", "b", "c", "d"], `${learnerSeed(learner)} m01-l1 c1 1`).indexOf("right")]++;
  for (const count of places) expect(count).toBeGreaterThan(25);
});
