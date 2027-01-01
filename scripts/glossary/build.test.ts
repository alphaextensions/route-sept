import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { asText, buildGlossary, conjugate, feminine, plural } from "./build";

test("fr-en.json is what the word lists make", () => {
  // Not `toBe`: the difference of two such files would take minutes to print.
  expect(asText(buildGlossary()) === readFileSync("content/glossary/fr-en.json", "utf8"), "Run: node scripts/glossary/build.ts").toBe(true);
});

test.each([
  ["manger", ["mangeons", "mangeait", "mangiez"]],
  ["commencer", ["commençons", "commença"]],
  ["appeler", ["appelle", "appelons", "appellera"]],
  ["acheter", ["achète", "achètera", "acheté"]],
  ["préférer", ["préfère", "préférerait"]],
  ["régler", ["règle", "réglera"]],
  ["nettoyer", ["nettoie", "nettoiera", "nettoyons"]],
  ["envoyer", ["envoie", "enverra"]],
  ["finir", ["finissent", "finie"]],
  ["répartir", ["répartissent"]],
  ["repartir", ["repart", "reparti"]],
  ["ouvrir", ["ouvre", "ouverte"]],
  ["maintenir", ["maintient", "maintiendra"]],
  ["fuir", ["fuyait"]],
  ["comprendre", ["comprennent", "comprise"]],
  ["craindre", ["craignent", "craint"]],
  ["vendre", ["vend", "vendu"]],
  ["connaître", ["connaît", "connue"]],
  ["écrire", ["écrivent", "écrit"]],
])("%s has its forms", (verb, forms) => {
  expect(conjugate(verb)).toEqual(expect.arrayContaining(forms));
});

test("a verb without a pattern, plurals and feminines", () => {
  expect(() => conjugate("xyz")).toThrow("xyz");
  expect(["journal", "travail", "jeu", "pneu", "tuyau", "prix"].map(plural)).toEqual(["journaux", "travaux", "jeux", "pneus", "tuyaux", "prix"]);
  expect(["heureux", "actif", "premier", "ancien", "utile", "grand"].map(feminine)).toEqual(["heureuse", "active", "première", "ancienne", "utile", "grande"]);
});
