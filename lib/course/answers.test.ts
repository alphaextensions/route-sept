import { describe, expect, test } from "vitest";
import { checkDictation, checkTyped, shuffled } from "./answers";

describe("checkTyped", () => {
  test.each([
    [" Suis. ", ["suis"]],
    ["l’ai", ["l'ai"]],
    ["l'ai", ["l’ai"]],
    ["il  y   a", ["il y a"]],
    ["ça va ?", ["Ça va"]],
    ["ça va", ["Ça va\u00a0?"]],
    ["e\u0301tais", ["étais"]],
    ["ai été", ["suis allé", "ai été"]],
  ])("%j is right for %j", (given, accepted) => {
    expect(checkTyped(given, accepted)).toBe("right");
  });

  test.each([
    ["etais", ["étais"]],
    ["à", ["a"]],
    ["ca", ["ça"]],
    ["soeur", ["sœur"]],
  ])("%j differs from %j only by accents", (given, accepted) => {
    expect(checkTyped(given, accepted)).toBe("accents");
  });

  test("an exact match wins over one without accents", () => {
    expect(checkTyped("a", ["à", "a"])).toBe("right");
  });

  test.each(["", " . ", "es", "je suis", "sui s"])("%j is wrong for suis", (given) => {
    expect(checkTyped(given, ["suis"])).toBe("wrong");
  });
});

describe("checkDictation", () => {
  const wrong = (given: string, text: string) => checkDictation(given, text).words.filter(({ ok }) => !ok).map(({ word }) => word);

  test("ignores case, spaces, punctuation and the kind of apostrophe", () => {
    expect(checkDictation(" bonjour  j’ai froid", "Bonjour, j'ai froid !")).toEqual({
      right: true,
      words: [{ word: "Bonjour", ok: true }, { word: "j'ai", ok: true }, { word: "froid", ok: true }],
    });
  });

  test("marks the one wrong word", () => {
    const result = checkDictation("Je prends le train demain.", "Je prends le bus demain.");
    expect(result.right).toBe(false);
    expect(result.words.map(({ ok }) => ok)).toEqual([true, true, true, false, true]);
  });

  test("a missing word doesn't make the words after it wrong", () => {
    expect(wrong("Je le bus demain", "Je prends le bus demain.")).toEqual(["prends"]);
  });

  test("an extra word is not right, though every word of the text is there", () => {
    expect(checkDictation("Je prends bien le bus", "Je prends le bus.").right).toBe(false);
    expect(wrong("Je prends bien le bus", "Je prends le bus.")).toEqual([]);
  });

  test("a word without its accent is wrong", () => {
    expect(wrong("Il est a Montreal", "Il est à Montréal.")).toEqual(["à", "Montréal"]);
  });

  test("nothing typed is wrong", () => {
    expect(checkDictation("", "Bonjour.")).toEqual({ right: false, words: [{ word: "Bonjour", ok: false }] });
  });
});

describe("shuffled", () => {
  const seeds = Array.from({ length: 400 }, (_, i) => `m01-l1:c${i}`);

  test("gives the same order for the same seed and leaves the list alone", () => {
    const items = ["a", "b", "c", "d", "e"];
    expect(shuffled(items, "seed")).toEqual(shuffled(items, "seed"));
    expect(items).toEqual(["a", "b", "c", "d", "e"]);
  });

  test.each([[["a", "b", "c"]], [["a", "b", "c", "a"]], [["a", "b", "c", "d"]]])("%j keeps its items but never its order", (items) => {
    for (const seed of seeds) {
      const result = shuffled(items, seed);
      expect(result).not.toEqual(items);
      expect([...result].sort()).toEqual([...items].sort());
    }
  });

  test("puts the first item, the right answer, in every place about equally often", () => {
    const places = [0, 0, 0, 0];
    for (const seed of seeds) places[shuffled([0, 1, 2, 3], seed).indexOf(0)]++;
    for (const count of places) expect(count).toBeGreaterThan(60);
  });

  test("short lists work", () => {
    expect(shuffled([], "seed")).toEqual([]);
    expect(shuffled(["a"], "seed")).toEqual(["a"]);
    expect(shuffled(["a", "b"], "seed").sort()).toEqual(["a", "b"]);
  });
});
