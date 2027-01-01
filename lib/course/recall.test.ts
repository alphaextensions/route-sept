import { expect, test } from "vitest";
import bundle from "@/content/course/lessons/m01-l1.json";
import { checkPhrase } from "./recall";

test("the phrase itself is right, whatever its case and its signs", () => {
  for (const given of ["Par contre, j'écris lentement.", "par contre j’écris lentement", "  Par contre   j'écris lentement ! "]) {
    expect(checkPhrase(given, "Par contre, j'écris lentement.").mark).toBe("right");
  }
  expect(checkPhrase("d'une part d'autre part", "d'une part… d'autre part…").mark).toBe("right");
  expect(checkPhrase("Pourriez-vous me dire si", "Pourriez-vous me dire si… ?").mark).toBe("right");
});

test("only accents missing is almost, and other words are wrong", () => {
  expect(checkPhrase("Par contre j'ecris lentement", "Par contre, j'écris lentement.").mark).toBe("accents");
  expect(checkPhrase("Par contre je parle lentement", "Par contre, j'écris lentement.").mark).toBe("wrong");
  expect(checkPhrase("lentement", "Par contre, j'écris lentement.").mark).toBe("wrong");
  expect(checkPhrase(" ?! ", "Par contre, j'écris lentement.").mark).toBe("wrong");
});

test("a point or comma inside a number still tells numbers apart", () => {
  expect(checkPhrase("Il coûte 35 dollars", "Il coûte 3,5 dollars.").mark).toBe("wrong");
  expect(bundle.phrases.every(({ fr }) => checkPhrase(fr, fr).mark === "right")).toBe(true);
});

test("another form that the lesson accepts is as right, and accents are corrected in the learner's own form", () => {
  const [phrase, also] = ["Je suis prêt à travailler le soir.", ["Je suis prête à travailler le soir.", "Je peux travailler le soir."]];
  expect(checkPhrase("je suis prête à travailler le soir", phrase, also)).toEqual({ mark: "right", form: also[0] });
  expect(checkPhrase("je suis prete a travailler le soir", phrase, also)).toEqual({ mark: "accents", form: also[0] });
  expect(checkPhrase("je suis prêt à travailler le soir", phrase, also)).toEqual({ mark: "right", form: phrase });
  expect(checkPhrase("je travaille le soir", phrase, also)).toEqual({ mark: "wrong", form: phrase });
  expect(checkPhrase("je peux travailler le soir", phrase)).toEqual({ mark: "wrong", form: phrase });
});
