import { describe, expect, test } from "vitest";
import { deal } from "./deal";
import { itemIds } from "./sets";

function expectValidDeal(ids: string[], order: Record<string, number[]>) {
  expect(Object.keys(order).sort()).toEqual([...ids].sort());
  for (const id of ids) expect([...order[id]].sort()).toEqual([0, 1, 2, 3]);
  const at = ids.map((id) => order[id].indexOf(0));
  for (const n of [0, 1, 2, 3]) expect(at.filter((x) => x === n).length).toBeLessThanOrEqual(Math.ceil(ids.length / 4));
  expect(at.some((x, i) => i > 1 && x === at[i - 1] && x === at[i - 2])).toBe(false);
}

test("right answers are balanced and never three in a row", () => {
  for (let run = 0; run < 200; run++) {
    const ids = itemIds("L", "full");
    expectValidDeal(ids, deal(ids));
  }
});

describe.each([1, 2, 3, 12, 39])("%i ids", (size) => {
  const ids = Array.from({ length: size }, (_, i) => `q${i}`);

  test("deals a valid order", () => {
    for (let run = 0; run < 200; run++) expectValidDeal(ids, deal(ids));
  });

  test.each([0, 0.25, 0.5, 0.75, 0.9999])("finishes when random is stuck at %f", (value) => {
    expectValidDeal(ids, deal(ids, () => value));
  });
});

test("the same random numbers give the same order", () => {
  const seeded = () => {
    let seed = 1;
    return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  };
  const ids = itemIds("R", "full");
  expect(deal(ids, seeded())).toEqual(deal(ids, seeded()));
});
