import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { QuestionReview, type Reviewed } from "./QuestionReview";

const item: Reviewed = {
  id: "r1",
  level: "B1",
  audio: "",
  text: "Bonjour,\nLe magasin ferme lundi.",
  question: "Quand ferme-t-il ?",
  options: ["Lundi.", "Mardi.", "Jeudi.", "Samedi."],
  chosen: 1,
  right: 0,
  why: "It says « ferme lundi ».",
  script: "",
  asText: false,
};
const html = (changes: Partial<Reviewed> = {}) => renderToStaticMarkup(<QuestionReview number={1} item={{ ...item, ...changes }} />);

test("a reading question shows its text again, with the quoted words marked and no player", () => {
  expect(html()).toContain("Read it again");
  expect(html()).toContain("Bonjour,\nLe magasin <mark>ferme lundi</mark>.");
  expect(html()).not.toMatch(/<audio|Listen again/);
});

test("a listening question has its player and transcript", () => {
  const listening = html({ text: null, audio: "/audio/l1.mp3", script: "Il ferme lundi." });
  expect(listening).toMatch(/Listen again.*<audio.*Il <mark>ferme lundi<\/mark>/);
  expect(listening).not.toContain("Read it again");
});
