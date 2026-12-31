import { expect, test } from "vitest";
import bundle from "@/content/course/lessons/m01-l1.json";
import { checkPhrase } from "./recall";

test("the phrase itself is right, whatever its case and its signs", () => {
  for (const given of ["Par contre, j'écris lentement.", "par contre j’écris lentement", "  Par contre   j'écris lentement ! "]) {
    expect(checkPhrase(given, "Par contre, j'écris lentement.")).toBe("right");
  }
  expect(checkPhrase("d'une part d'autre part", "d'une part… d'autre part…")).toBe("right");
  expect(checkPhrase("Pourriez-vous me dire si", "Pourriez-vous me dire si… ?")).toBe("right");
});

test("only accents missing is almost, and other words are wrong", () => {
  expect(checkPhrase("Par contre j'ecris lentement", "Par contre, j'écris lentement.")).toBe("accents");
  expect(checkPhrase("Par contre je parle lentement", "Par contre, j'écris lentement.")).toBe("wrong");
  expect(checkPhrase("lentement", "Par contre, j'écris lentement.")).toBe("wrong");
  expect(checkPhrase(" ?! ", "Par contre, j'écris lentement.")).toBe("wrong");
});

test("a point or comma inside a number still tells numbers apart", () => {
  expect(checkPhrase("Il coûte 35 dollars", "Il coûte 3,5 dollars.")).toBe("wrong");
  expect(bundle.phrases.every(({ fr }) => checkPhrase(fr, fr) === "right")).toBe(true);
});
