import { expect, test } from "vitest";
import { isStorable, storable } from "./storable";

test("a NUL and half of an emoji can't be kept; whole emoji, accents and line breaks can", () => {
  for (const text of ["a\0b", "a\ud83d", "\ude00b"]) {
    expect(isStorable(text)).toBe(false);
    expect(isStorable(storable(text))).toBe(true);
  }
  const fine = "Déjà vu 😀 👩‍🏫\n\t«ça»";
  expect(isStorable(fine)).toBe(true);
  expect(storable(fine)).toBe(fine);
});
