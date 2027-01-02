import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { markVisitorTest } from "@/lib/attempts/visitor";
import { itemIds } from "@/lib/exam/sets";
import { LevelChart } from "./LevelChart";
import { ShortResult } from "./ShortResult";

// A visitor's result is made without a database, and shown by the same component as a saved one.
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => { throw new Error("Asked the database"); } }));

const id = "3f0c8f0e-5a55-4d0e-9f0a-2c1f7f6f1a11";
/** The result with the first `answered` questions answered, as it is drawn. */
function shown(answered: number, right = true, readAsText: string[] = []): string {
  const answers = markVisitorTest(id, []).review.slice(0, answered).map((item) => ({
    itemId: item.id, position: ((item.right + (right ? 0 : 1)) % 4) as 0 | 1 | 2 | 3,
  }));
  return renderToStaticMarkup(<ShortResult attempt={markVisitorTest(id, answers, readAsText)} timeUp={false} />);
}
const ADVICE = /Work on this next|You got every question right|Start with question/;

test.each([0, 5])("%i of 12 answered: the score, no level, no dial and no advice", (answered) => {
  const html = shown(answered);
  expect(html).toContain(`${answered} of 12`);
  expect(html).toContain("Too few answers for a level");
  expect(html).toContain(`You answered ${answered} of 12 questions.`);
  expect(html).not.toMatch(/NCLC|class="dial/);
  expect(html).not.toMatch(ADVICE);
  expect(html).toContain("Every question, explained");
});

test.each([6, 12])("%i of 12 answered: a level, as an estimate, and advice", (answered) => {
  const html = shown(answered);
  expect(html).toMatch(/NCLC \d/);
  expect(html).toContain("An estimate, not an official result.");
  expect(html).toMatch(/class="dial/);
  expect(html).toMatch(ADVICE);
});

test("all wrong is below NCLC 4, which all blank doesn't say", () => {
  expect(shown(12, false)).toContain("Below NCLC 4");
  expect(shown(0)).not.toContain("Below NCLC 4");
});

test.each([1, 12])("%i recordings read as text: practice with text, no level, and each of those questions says so", (count) => {
  const ids = itemIds("L", "short").slice(0, count);
  const html = shown(12, true, ids);
  expect(html).toContain("12 of 12");
  expect(html).toContain("Practice with text");
  expect(html).toContain(`You had the text of ${ids.length} of 12 recordings.`);
  expect(html.match(/You had the text of this one, not the recording\./g)).toHaveLength(ids.length);
  expect(html).not.toMatch(/NCLC|class="dial/);
  expect(html).not.toMatch(ADVICE);
});

test("the chart draws one dot for each test that gave a level", () => {
  const html = renderToStaticMarkup(<LevelChart results={[7, 5].map((nclc, i) => ({ id: String(i), nclc, finishedAt: "2026-03-01T10:00:00.000Z" }))} />);
  expect(html.match(/title=/g)).toHaveLength(2);
});
