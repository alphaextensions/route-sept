import { expect, test } from "vitest";
import { noLevel, scoreOf } from "./evidence";

test.each([
  [6, 0, false], [6, 2, false], [6, 3, true], [6, 6, true],
  [12, 0, false], [12, 5, false], [12, 6, true], [12, 12, true],
])("of %i questions, %i answered: a level is %s", (total, answered, level) => {
  const why = noLevel({ total, answered, asText: 0 });
  if (level) return expect(why).toBeNull();
  expect(why).toEqual({
    label: "Too few answers for a level",
    reasons: [`You answered ${answered} of ${total} questions. That is too few to estimate a level: answer at least half of them next time.`],
  });
});

test.each([[1, "1 of the 12 recordings didn’t play, so you got its text"], [12, "12 of the 12 recordings didn’t play, so you got their text"]])("%i recordings read as text leave no level, however much was answered", (asText, what) => {
  expect(noLevel({ total: 12, answered: 12, asText })).toEqual({
    label: "Practice with text",
    reasons: [`${what} instead. Answers from a text can’t show a listening level, so this result gives none.`],
  });
});

test("both reasons are given when both hold", () => {
  const why = noLevel({ total: 6, answered: 1, asText: 1 });
  expect(why?.label).toBe("Practice with text");
  expect(why?.reasons).toHaveLength(2);
});

test("a stored attempt: wrong answers are answers, blanks are not", () => {
  const score = (choices: (number | null)[]) =>
    scoreOf({ item_ids: ["a", "b"], read_as_text: ["a"], responses: choices.map((choice) => ({ choice, correct: choice === 0 })) });
  expect(score([1, 2])).toEqual({ correct: 0, answered: 2, total: 2, asText: 1 });
  expect(score([null, null])).toEqual({ correct: 0, answered: 0, total: 2, asText: 1 });
  expect(score([0])).toEqual({ correct: 1, answered: 1, total: 2, asText: 1 });
});
