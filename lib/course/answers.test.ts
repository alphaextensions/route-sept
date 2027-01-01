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
    ["l´ai", ["l'ai"]],
    ["l`ai", ["l'ai"]],
    ["l′ai", ["l'ai"]],
    ["l' ai", ["l'ai"]],
    ["peut\u2011être", ["peut-être"]],
    ["peut–être", ["peut-être"]],
    ["« suis »", ["suis"]],
    ['"suis."', ["suis"]],
    ["“suis”", ["suis"]],
    ["'suis'", ["suis"]],
    ["‘suis’", ["suis"]],
    ["‘ Suis. ’", ["suis"]],
    ["'l'ai'.", ["l'ai"]],
    ["l'", ["l'"]],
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

  test("an apostrophe that belongs to the answer is not a quotation mark", () => {
    expect(checkTyped("l", ["l'"])).toBe("wrong");
    expect(checkTyped("'suis", ["suis"])).toBe("wrong");
  });

  test.each(["", " . ", "'", "''", "es", "je suis", "sui s"])("%j is wrong for suis", (given) => {
    expect(checkTyped(given, ["suis"])).toBe("wrong");
  });
});

test.each(["", " ", "?", "«»"])("checkTyped: %j is never right, even for an answer with no word", (given) => {
  expect(checkTyped(given, ["?"])).toBe("wrong");
});

describe("checkDictation", () => {
  /** The words of the text that aren't right, with their mark. */
  const slips = (given: string, text: string) =>
    checkDictation(given, text).words.filter(({ ok }) => ok !== "right").map(({ word, ok }) => `${word}: ${ok}`);

  test("ignores case, spaces, punctuation and the kind of apostrophe or hyphen", () => {
    expect(checkDictation(" «bonjour  j’ ai peut–être froid»", "Bonjour, j'ai peut-être froid !")).toEqual({
      result: "right",
      words: ["Bonjour", "j'ai", "peut-être", "froid"].map((word) => ({ word, ok: "right" })),
    });
  });

  test.each([
    ["Oui – non", "Oui, non."],
    ["Oui–non", "Oui, non."],
    ["Oui non", "Oui – non."],
    ["Oui, non", "Oui–non."],
    ["Il a peut-être raison", "Il a peut\u2011être raison."],
    ["Il a peut\u2011être raison", "Il a peut-être raison."],
    // Some keyboards write it for a hyphen.
    ["Il a peut–être raison–non", "Il a peut-être raison, non ?"],
    ["‘Oui, c'est ça’", "Oui, c'est ça."],
  ])("%j is right for %j", (given, text) => {
    expect(checkDictation(given, text).result).toBe("right");
  });

  test("a hyphen is part of its word", () => {
    expect(slips("Il a peut être raison", "Il a peut-être raison.")).toEqual(["peut-être: wrong"]);
  });

  test("marks the one wrong word", () => {
    expect(checkDictation("Je prends le train demain.", "Je prends le bus demain.").result).toBe("wrong");
    expect(slips("Je prends le train demain.", "Je prends le bus demain.")).toEqual(["bus: wrong"]);
  });

  test("an accent slip is told apart from a wrong word, whatever the commas", () => {
    expect(checkDictation("Bonjour je suis a Montreal", "Bonjour, je suis à Montréal.").result).toBe("accents");
    expect(slips("Bonjour je suis a Montreal", "Bonjour, je suis à Montréal.")).toEqual(["à: accents", "Montréal: accents"]);
    expect(checkDictation("ma soeur", "Ma sœur.").result).toBe("accents");
  });

  test("one wrong word outweighs an accent slip", () => {
    expect(checkDictation("Je suis a Toronto", "Je suis à Montréal.").result).toBe("wrong");
  });

  test("a missing word doesn't make the words after it wrong", () => {
    expect(slips("Je le bus demain", "Je prends le bus demain.")).toEqual(["prends: wrong"]);
  });

  test("a word is paired with its exact match before one without accents", () => {
    expect(slips("Il à parler", "Il a à parler.")).toEqual(["a: wrong"]);
  });

  test("an extra word is wrong, though every word of the text is there", () => {
    expect(checkDictation("Je prends bien le bus", "Je prends le bus.").result).toBe("wrong");
    expect(slips("Je prends bien le bus", "Je prends le bus.")).toEqual([]);
  });

  test("nothing typed is wrong, even for a text with no word", () => {
    expect(checkDictation(" ! ", "Bonjour.")).toEqual({ result: "wrong", words: [{ word: "Bonjour", ok: "wrong" }] });
    expect(checkDictation("", "…").result).toBe("wrong");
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
