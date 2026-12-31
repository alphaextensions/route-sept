import { expect, test } from "vitest";
import { bandText, roughBand } from "./rough-level";

test("bands by number right", () => {
  expect([0, 1, 2, 3, 4, 5, 6].map(roughBand)).toEqual(["below-5", "below-5", "below-5", "5-6", "5-6", "7-up", "7-up"]);
});

test("band wording", () => {
  expect(bandText).toEqual({ "below-5": "Below NCLC 5", "5-6": "About NCLC 5 to 6", "7-up": "About NCLC 7 or above" });
});
