import { describe, expect, test } from "vitest";
import { compareVersions } from "./compare";

const task = { minWords: 1, maxWords: 200, message: false };
const compare = (before: string, after: string, changes: Partial<typeof task> = {}) => compareVersions(before, after, { ...task, ...changes });

describe("comparing two versions", () => {
  test("a slip that is gone is fixed, one that stays remains, and another one is new", () => {
    const { fixed, remaining, added } = compare("Donc je habite ici. Il est tres grand.", "Donc j'habite ici. Il est tres grand. Elle est deja là.");
    expect(fixed).toEqual([{ kind: "elision", found: ["je habite"] }]);
    expect(remaining).toEqual([{ kind: "accents", found: ["tres"] }]);
    expect(added).toEqual([{ kind: "accents", found: ["deja"] }]);
  });

  test("a slip is the same wherever it stands, with a capital or another apostrophe", () => {
    const { fixed, remaining, added } = compare("Donc je habite ici parce que il pleut.", "Parce que il pleut, Je habite ici, donc.");
    expect([fixed, added]).toEqual([[], []]);
    expect(remaining).toEqual([{ kind: "elision", found: ["Parce que il", "Je habite"] }]);
    expect(compare("Donc j'ai allé au parc.", "Donc hier j’ai allé au parc.")).toMatchObject({ fixed: [], added: [], remaining: [{ kind: "grammar", rule: "auxiliary" }] });
  });

  test("a slip made twice and mended once is still there", () => {
    expect(compare("Donc je habite ici et je habite là.", "Donc je habite ici et j'habite là.")).toMatchObject({ fixed: [], remaining: [{ found: ["je habite"] }], added: [] });
  });

  test("of many slips of one kind, the later ones are neither fixed nor new only because the short list had no room", () => {
    const six = "tres, deja, meme, ecole, francais, numero";
    expect(compare(`Donc ${six}.`, `Donc ${six.replace("tres", "très")}.`)).toEqual({
      fixed: [{ kind: "accents", found: ["tres"] }],
      remaining: [{ kind: "accents", found: ["deja", "meme", "ecole", "francais", "numero"] }],
      added: [], words: { before: 7, after: 7 },
    });
    expect(compare(`Donc ${six}.`, `Donc apres, ${six}.`).fixed).toEqual([]);
  });

  test("two places of one rule can part: one fixed, one still there", () => {
    const { fixed, remaining } = compare("Donc j'ai allé au parc. Elle a venu hier.", "Donc je suis allé au parc. Elle a venu hier.");
    expect(fixed).toEqual([{ kind: "grammar", rule: "auxiliary", found: ["j'ai allé"] }]);
    expect(remaining).toEqual([{ kind: "grammar", rule: "auxiliary", found: ["Elle a venu"] }]);
  });

  test("the words are counted for both, and too long after too short is another tip", () => {
    const { fixed, remaining, added, words } = compare("donc un deux", "donc un deux trois quatre cinq six", { minWords: 4, maxWords: 6 });
    expect(words).toEqual({ before: 3, after: 7 });
    expect(fixed).toEqual([{ kind: "length", words: 3, min: 4, max: 6 }]);
    expect(added).toEqual([{ kind: "length", words: 7, min: 4, max: 6 }]);
    expect(remaining).toEqual([]);
    expect(compare("donc un", "donc un deux", { minWords: 4 }).remaining).toEqual([{ kind: "length", words: 3, min: 4, max: 200 }]);
  });

  test("a word that is still repeated is given as often as it is used now", () => {
    expect(compare(`Donc ${"grand ".repeat(7)}`, `Donc ${"grand ".repeat(5)}`).remaining).toEqual([{ kind: "repeated", word: "grand", times: 5 }]);
  });

  test("one block is fixed by a new line, not by a text that is too short for paragraphs", () => {
    const words = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `mot${from + i}`).join(" ");
    const block = `Donc ${words(0, 90)}`;
    expect(compare(block, `Donc ${words(0, 45)}\n${words(45, 90)}`).fixed).toEqual([{ kind: "paragraphs" }]);
    expect(compare(block, `Donc ${words(0, 20)}`).fixed).toEqual([]);
  });

  test("the greeting and the sign-off of a message", () => {
    expect(compare("Donc je viens demain.", "Salut Nora, donc je viens demain.", { message: true })).toMatchObject({ fixed: [{ kind: "greeting" }], remaining: [{ kind: "sign-off" }], added: [] });
  });

  test("the same text twice changes nothing", () => {
    const text = "Je habite ici. Il est tres grand.";
    const { fixed, added } = compare(text, text);
    expect([fixed, added]).toEqual([[], []]);
  });
});
