import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AttemptError } from "@/lib/attempts/errors";
import { PUT as DRAFT } from "./[id]/draft/route";
import { POST as WRITING } from "./[id]/writing/route";

const apiUser = vi.hoisted(() => vi.fn());
const service = vi.hoisted(() => ({ saveDraft: vi.fn(), submitWriting: vi.fn() }));
vi.mock("@/lib/auth", () => ({ apiUser }));
vi.mock("@/lib/checks/service", () => service);

const id = "3f0c8f0e-5a55-4d0e-9f0a-2c1f7f6f1a11";
const text = "Salut Nora,\n\nÀ bientôt";
const context = { params: Promise.resolve({ id }) };
const routes = {
  draft: { handler: DRAFT, service: service.saveDraft },
  writing: { handler: WRITING, service: service.submitWriting },
};
type Name = keyof typeof routes;
const names = Object.keys(routes) as Name[];
function call(name: Name, body: unknown = { body: text }, learner = "user-1") {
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
  for (const log of logs) log.mockReset().mockImplementation(() => {});
});
// Whatever happened, the learner's text is nobody else's to read.
afterEach(() => expect(JSON.stringify(logged())).not.toMatch(/Salut|Nora/));

async function expectError(response: Response, status: number, error: string) {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
}

test.each(names)("%s: 204, with the text given to the service as it was written", async (name) => {
  const response = await call(name);
  expect(response.status).toBe(204);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(routes[name].service.mock.calls).toEqual([["user-1", id, text]]);
  expect(logged()).toEqual([]);
});

test.each(names)("%s: an empty text and one of 9,000 characters are accepted", async (name) => {
  for (const body of ["", "é".repeat(9_000)]) expect((await call(name, { body })).status).toBe(204);
});

const wrong = [{ body: "é".repeat(9_001) }, {}, { body: null }, { body: 7 }, { body: text, words: 3 }, [text], text];
test.each(names.flatMap((name) => wrong.map((body, i) => ({ name, i, body }))))("$name: 400 for wrong content $i", async ({ name, body }) => {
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
