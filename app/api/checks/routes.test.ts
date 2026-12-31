import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AttemptError } from "@/lib/attempts/errors";
import { PUT as DRAFT } from "./[id]/draft/route";
import { POST as SPEAKING } from "./[id]/speaking/route";
import { POST as WRITING } from "./[id]/writing/route";

const apiUser = vi.hoisted(() => vi.fn());
const service = vi.hoisted(() => ({ saveDraft: vi.fn(), submitWriting: vi.fn(), finishSpeaking: vi.fn() }));
vi.mock("@/lib/auth", () => ({ apiUser }));
vi.mock("@/lib/checks/service", () => service);

const id = "3f0c8f0e-5a55-4d0e-9f0a-2c1f7f6f1a11";
const text = "Salut Nora,\n\nÀ bientôt";
const context = { params: Promise.resolve({ id }) };
const routes = {
  draft: { handler: DRAFT, service: service.saveDraft, body: { body: text, rev: 3 } },
  writing: { handler: WRITING, service: service.submitWriting, body: { body: text } },
  speaking: {
    handler: SPEAKING,
    service: service.finishSpeaking,
    body: { skipped: false, i3: { seconds: 32, pauses: 2 }, t1: null },
  },
};
type Name = keyof typeof routes;
const names = Object.keys(routes) as Name[];
const textNames = ["draft", "writing"] as const;
function call(name: Name, body: unknown = routes[name].body, learner = "user-1") {
  const request = new Request("http://localhost:3100/", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { "X-Learner": learner },
  });
  return routes[name].handler(request, context);
}

const logs = (["error", "warn", "info", "log"] as const).map((method) => vi.spyOn(console, method));
const logged = () => logs.flatMap((log) => log.mock.calls);
beforeEach(() => {
  apiUser.mockReset().mockResolvedValue({ id: "user-1" });
  for (const name of names) routes[name].service.mockReset().mockResolvedValue(undefined);
  service.saveDraft.mockResolvedValue({ saved: true, rev: 3 });
  for (const log of logs) log.mockReset().mockImplementation(() => {});
});
// Whatever happened, the learner's text is nobody else's to read.
afterEach(() => expect(JSON.stringify(logged())).not.toMatch(/Salut|Nora/));

async function expectError(response: Response, status: number, error: string) {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
}

test("draft: 200, with whether it was saved and the stored revision", async () => {
  service.saveDraft.mockResolvedValue({ saved: false, rev: 7 });
  const response = await call("draft");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ saved: false, rev: 7 });
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(service.saveDraft.mock.calls).toEqual([["user-1", id, text, 3]]);
  expect(logged()).toEqual([]);
});

test("writing: 204, with the text given to the service as it was written", async () => {
  const response = await call("writing");
  expect(response.status).toBe(204);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(service.submitWriting.mock.calls).toEqual([["user-1", id, text]]);
  expect(logged()).toEqual([]);
});

test.each(textNames)("%s: an empty text and one of 9,000 characters are accepted", async (name) => {
  for (const body of ["", "é".repeat(9_000)]) expect((await call(name, { ...routes[name].body, body })).ok).toBe(true);
});

const answer = { seconds: 32, pauses: 2 };
test.each([
  { skipped: true },
  { skipped: false, i3: null, t1: null },
  { skipped: false, i3: { seconds: 1, pauses: 0 }, t1: { seconds: 1, pauses: 0 } },
  { skipped: false, i3: { seconds: 45, pauses: 30 }, t1: { seconds: 90, pauses: 30 } },
])("speaking: 204, with the numbers given to the service: %j", async (input) => {
  const response = await call("speaking", input);
  expect(response.status).toBe(204);
  expect(service.finishSpeaking.mock.calls).toEqual([["user-1", id, input]]);
});

test("draft: the first and the last revision are accepted", async () => {
  for (const rev of [1, 1_000_000]) expect((await call("draft", { body: text, rev })).status).toBe(200);
});

const wrong: [Name, unknown][] = [
  ...textNames.flatMap((name) => {
    const right = routes[name].body;
    const bodies = [{ ...right, body: "é".repeat(9_001) }, { ...right, body: undefined }, { ...right, body: null }, { ...right, body: 7 }, { ...right, words: 3 }, [text], text];
    return bodies.map((body): [Name, unknown] => [name, body]);
  }),
  ...[undefined, null, "3", 0, -1, 1.5, 1_000_001].map((rev): [Name, unknown] => ["draft", { body: text, rev }]),
  ["writing", { body: text, rev: 3 }],
  ...[
    { skipped: true, i3: null, t1: null },
    { skipped: true, i3: answer },
    { skipped: false },
    { skipped: false, i3: answer },
    { skipped: false, i3: answer, t1: answer, audio: "UklGRg==" },
    { skipped: "true" },
    { i3: answer, t1: answer },
    {},
    [],
    ...[
      { ...answer, seconds: 46 },
      { ...answer, seconds: 0 },
      { ...answer, seconds: 1.5 },
      { ...answer, seconds: "32" },
      { ...answer, pauses: 31 },
      { ...answer, pauses: -1 },
      { ...answer, pauses: 0.5 },
      { ...answer, url: "blob:x" },
      { seconds: 32 },
      32,
    ].map((i3) => ({ skipped: false, i3, t1: null })),
    { skipped: false, i3: null, t1: { ...answer, seconds: 91 } },
  ].map((body): [Name, unknown] => ["speaking", body]),
];
test.each(wrong.map(([name, body], i) => ({ name, i, body })))("$name: 400 for wrong content $i", async ({ name, body }) => {
  await expectError(await call(name, body), 400, "INVALID");
  expect(routes[name].service).not.toHaveBeenCalled();
});

test.each(names)("%s: 401 when signed out", async (name) => {
  apiUser.mockResolvedValue(null);
  await expectError(await call(name), 401, "SIGNED_OUT");
  expect(routes[name].service).not.toHaveBeenCalled();
});

test.each(names)("%s: 403 when another account is signed in than the page was made for", async (name) => {
  await expectError(await call(name, undefined, "user-2"), 403, "OTHER_ACCOUNT");
  expect(routes[name].service).not.toHaveBeenCalled();
});

test.each(names)("%s: 404 for another learner's test, 409 when it is done", async (name) => {
  routes[name].service.mockRejectedValue(new AttemptError("NOT_FOUND"));
  await expectError(await call(name), 404, "NOT_FOUND");
  routes[name].service.mockRejectedValue(new AttemptError("ALREADY_FINISHED"));
  await expectError(await call(name), 409, "ALREADY_FINISHED");
});

test.each(names)("%s: 500 without details, logging only the code", async (name) => {
  routes[name].service.mockRejectedValue(Object.assign(new Error(`Failing row contains (${text})`), { code: "23514" }));
  await expectError(await call(name), 500, "SERVER_ERROR");
  expect(logged()).toEqual([["Attempt request failed:", "23514"]]);
});
