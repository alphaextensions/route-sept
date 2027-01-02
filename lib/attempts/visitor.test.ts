import { randomUUID } from "node:crypto";
import { expect, test, vi } from "vitest";
import content from "@/content/tcf-canada.json";

vi.mock("server-only", () => ({}));
// A visitor's test asks no database and no sign-in service.
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => { throw new Error("Asked the database"); } }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => { throw new Error("Asked who is signed in"); } }));
import { POST } from "@/app/api/visitor-test/route";

const post = async (body: unknown) => {
  const response = await POST(new Request("http://localhost/api/visitor-test", { method: "POST", body: JSON.stringify(body) }));
  return { status: response.status, json: await response.json() };
};
const itemOf = (id: string) => content.listening.find((item) => item.id === id)!;
const start = async (id: string) => (await post({ do: "start", id })).json;

test("a visitor gets the twelve questions without their answers, in the same order each time the same test is asked for", async () => {
  const id = randomUUID();
  const view = await start(id);
  expect(view.questions.map((question: { id: string }) => question.id)).toEqual(Array.from({ length: 12 }, (_, i) => `l${i + 1}`));
  expect(Date.parse(view.deadlineAt) - Date.parse(view.serverNow)).toBe(12 * 54_000);
  expect(JSON.stringify(view)).not.toMatch(/"(answer|why|script|level|right|correct)":/);
  expect((await start(id)).questions).toEqual(view.questions);
  expect((await start(randomUUID())).questions).not.toEqual(view.questions);
});

test("the answers are marked as dealt, with the reasons", async () => {
  const id = randomUUID();
  const { questions } = await start(id);
  const right = ({ id, options }: { id: string; options: string[] }) => options.indexOf(itemOf(id).options[0]);
  const answers = questions.slice(0, 11).map((question: { id: string; options: string[] }, i: number) => ({
    itemId: question.id,
    position: i === 0 ? (right(question) + 1) % 4 : right(question),
  }));
  const { status, json } = await post({ do: "finish", id, answers });
  expect(status).toBe(200);
  expect(json).toMatchObject({ status: "finished", correct: 10, total: 12, extraTime: null });
  expect(json.nclc).toBeGreaterThan(3);
  expect(json.review.map(({ chosen, right }: { chosen: number | null; right: number }) => (chosen === null ? null : chosen === right))).toEqual([false, ...Array(10).fill(true), null]);
  expect(json.review[3]).toMatchObject({ options: questions[3].options, why: itemOf("l4").why });
  expect((await post({ do: "finish", id, answers: [] })).json).toMatchObject({ correct: 0, answered: 0, nclc: null });
});

test.each([[0, null], [5, null], [6, 5], [12, 10]])("a visitor who answers %i of 12, all right, gets the level %s", async (answered, nclc) => {
  const id = randomUUID();
  const { questions } = await start(id);
  const answers = questions.slice(0, answered).map((question: { id: string; options: string[] }) => ({
    itemId: question.id, position: question.options.indexOf(itemOf(question.id).options[0]),
  }));
  expect((await post({ do: "finish", id, answers })).json).toMatchObject({ correct: answered, answered, asText: 0, nclc });
  expect((await post({ do: "finish", id, answers, readAsText: ["l3", "l3"] })).json).toMatchObject({ correct: answered, asText: 1, nclc: null });
});

test("a visitor with every answer wrong gets the lowest level", async () => {
  const id = randomUUID();
  const answers = (await start(id)).questions.map((question: { id: string; options: string[] }) => ({
    itemId: question.id, position: (question.options.indexOf(itemOf(question.id).options[0]) + 1) % 4,
  }));
  expect((await post({ do: "finish", id, answers })).json).toMatchObject({ correct: 0, answered: 12, nclc: 3 });
});

test("nothing of any other question is given", async () => {
  expect((await post({ do: "script", itemId: "l1" })).json.script).toContain(itemOf("l1").script[0].text);
  for (const itemId of ["l13", "l16", "r1", "nonsense"]) {
    expect(await post({ do: "script", itemId })).toEqual({ status: 400, json: { error: "INVALID" } });
    expect(await post({ do: "finish", id: randomUUID(), answers: [{ itemId, position: 0 }] })).toEqual({ status: 400, json: { error: "INVALID" } });
    expect((await post({ do: "finish", id: randomUUID(), answers: [], readAsText: [itemId] })).status).toBe(400);
  }
  expect((await post({ do: "start", id: "mine" })).status).toBe(400);
});
