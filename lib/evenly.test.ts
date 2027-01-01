import { expect, test } from "vitest";
import { evenly } from "./evenly";

const took = async (work: number, fail = false) => {
  const start = performance.now();
  await evenly(() => new Promise<void>((done, refuse) => setTimeout(fail ? () => refuse(new Error("no")) : done, work)), 100).catch(() => {});
  return performance.now() - start;
};

test("quick and slower work take the same time, whether it fails or not", async () => {
  for (const time of await Promise.all([took(1), took(60), took(1, true), took(60, true)])) {
    expect(time).toBeGreaterThanOrEqual(98);
    expect(time).toBeLessThan(160);
  }
  expect(await took(120)).toBeGreaterThanOrEqual(198);
});

test("it gives back what the work gave, and its fault", async () => {
  expect(await evenly(async () => 7, 1)).toBe(7);
  await expect(evenly(() => Promise.reject(new Error("boom")), 1)).rejects.toThrow("boom");
});
