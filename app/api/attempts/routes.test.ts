import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AttemptError } from "@/lib/attempts/errors";
import { GET } from "./[id]/route";
import { PUT } from "./[id]/answers/route";
import { POST as FINISH } from "./[id]/finish/route";
import { POST as HEARD } from "./[id]/heard/route";
import { POST as START } from "./route";

const apiUser = vi.hoisted(() => vi.fn());
const service = vi.hoisted(() => ({
  startAttempt: vi.fn(),
  getAttempt: vi.fn(),
  saveAnswers: vi.fn(),
  markHeard: vi.fn(),
  finishAttempt: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ apiUser }));
vi.mock("@/lib/attempts/service", () => service);

const id = "3f0c8f0e-5a55-4d0e-9f0a-2c1f7f6f1a11";
const answer = { itemId: "l1", position: 2, answeredAt: "2026-03-01T10:00:10.000Z", rev: 1 };
const start = { id, paper: "L", setKind: "short" };
const context = { params: Promise.resolve({ id }) };
const request = (body: unknown) =>
  new Request("http://localhost:3100/api/attempts", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const routes = {
  start: { call: (body: unknown = start) => START(request(body)), service: service.startAttempt },
  get: { call: () => GET(new Request("http://localhost:3100/"), context), service: service.getAttempt },
  answers: {
    call: (body: unknown = { answers: [answer], currentIndex: 1 }) => PUT(request(body), context),
    service: service.saveAnswers,
  },
  heard: {
    call: (body: unknown = { itemId: "l1", failed: false }) => HEARD(request(body), context),
    service: service.markHeard,
  },
  finish: { call: (body: unknown = { answers: [answer] }) => FINISH(request(body), context), service: service.finishAttempt },
};
type Name = keyof typeof routes;
const names = Object.keys(routes) as Name[];

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  apiUser.mockReset().mockResolvedValue({ id: "user-1" });
  for (const name of names) routes[name].service.mockReset().mockResolvedValue({ from: name });
  service.saveAnswers.mockResolvedValue(undefined);
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => logged.mockRestore());

async function expectError(response: Response, status: number, error: string) {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
  expect(response.headers.get("cache-control")).toBe("private, no-store");
}

test("each route passes the signed-in user and the checked body to the service", async () => {
  for (const name of names) {
    const response = await routes[name].call();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.status).toBe(name === "answers" ? 204 : 200);
    if (name !== "answers") expect(await response.json()).toEqual({ from: name });
  }
  expect(service.startAttempt.mock.calls).toEqual([["user-1", start]]);
  expect(service.getAttempt.mock.calls).toEqual([["user-1", id]]);
  expect(service.saveAnswers.mock.calls).toEqual([["user-1", id, [answer], 1]]);
  expect(service.markHeard.mock.calls).toEqual([["user-1", id, "l1", false]]);
  expect(service.finishAttempt.mock.calls).toEqual([["user-1", id, [answer], expect.any(Date), []]]);
});

test.each(names)("%s: 401 when signed out", async (name) => {
  apiUser.mockResolvedValue(null);
  await expectError(await routes[name].call(), 401, "SIGNED_OUT");
  expect(routes[name].service).not.toHaveBeenCalled();
});

test("a page made for another learner is refused, whoever is signed in now", async () => {
  const call = (learner: string) =>
    START(new Request("http://localhost:3100/api/attempts", { method: "POST", body: JSON.stringify(start), headers: { "X-Learner": learner } }));
  await expectError(await call("user-2"), 403, "OTHER_ACCOUNT");
  expect(service.startAttempt).not.toHaveBeenCalled();
  expect((await call("user-1")).status).toBe(200);
});

test.each(names)("%s: 503 when sign-in can't be checked", async (name) => {
  apiUser.mockRejectedValue(Object.assign(new Error("secret"), { code: "unexpected_failure" }));
  await expectError(await routes[name].call(), 503, "SIGN_IN_UNAVAILABLE");
  expect(logged.mock.calls).toEqual([["Attempt request refused, sign-in could not be checked:", "unexpected_failure"]]);
  expect(routes[name].service).not.toHaveBeenCalled();
});

test.each(names)("%s: 404 for a missing attempt", async (name) => {
  if (name === "get") service.getAttempt.mockResolvedValue(null);
  else routes[name].service.mockRejectedValue(new AttemptError("NOT_FOUND"));
  await expectError(await routes[name].call(), 404, "NOT_FOUND");
  expect(logged).not.toHaveBeenCalled();
});

test.each(["start", "answers", "heard"] as const)("%s: 409 when already finished", async (name) => {
  routes[name].service.mockRejectedValue(new AttemptError("ALREADY_FINISHED"));
  await expectError(await routes[name].call(), 409, "ALREADY_FINISHED");
});

test("start: 429 when the learner has started too many tests", async () => {
  service.startAttempt.mockRejectedValue(new AttemptError("TOO_MANY_TESTS"));
  await expectError(await routes.start.call(), 429, "TOO_MANY_TESTS");
});

test.each(["answers", "heard", "finish"] as const)("%s: 400 when the service rejects the content", async (name) => {
  routes[name].service.mockRejectedValue(new AttemptError("INVALID"));
  await expectError(await routes[name].call(), 400, "INVALID");
});

test.each(names)("%s: 500 without details, logging only the code", async (name) => {
  routes[name].service.mockRejectedValue(Object.assign(new Error("Key (l1, secret) exists"), { code: "23505" }));
  await expectError(await routes[name].call(), 500, "SERVER_ERROR");
  expect(logged.mock.calls).toEqual([["Attempt request failed:", "23505"]]);
});

test.each(["L", "R"])("start: the %s part of the four-skill test is accepted", async (paper) => {
  const body = { id, paper, setKind: "level" };
  expect((await routes.start.call(body)).status).toBe(200);
  expect(service.startAttempt.mock.calls).toEqual([["user-1", body]]);
});

const manyAnswers = Array(40).fill(answer);
test.each([
  ["start", "not JSON"],
  ["start", {}],
  ["start", { ...start, id: "not-a-uuid" }],
  ["start", { ...start, paper: "R" }],
  ["start", { ...start, setKind: "full" }],
  ["start", { ...start, paper: "R", setKind: "full" }],
  ["answers", "not JSON"],
  ["answers", { answers: [answer] }],
  ["answers", { answers: [answer], currentIndex: -1 }],
  ["answers", { answers: [answer], currentIndex: 1.5 }],
  ["answers", { answers: manyAnswers, currentIndex: 1 }],
  ["answers", { answers: [{ ...answer, position: 4 }], currentIndex: 1 }],
  ["answers", { answers: [{ ...answer, position: "2" }], currentIndex: 1 }],
  ["answers", { answers: [{ ...answer, answeredAt: "yesterday" }], currentIndex: 1 }],
  ["answers", { answers: [{ ...answer, rev: undefined }], currentIndex: 1 }],
  ["answers", { answers: [{ ...answer, rev: 0 }], currentIndex: 1 }],
  ["answers", { answers: [{ ...answer, rev: 1.5 }], currentIndex: 1 }],
  ["answers", { answers: [{ ...answer, rev: 1_000_001 }], currentIndex: 1 }],
  ["heard", { itemId: "l1" }],
  ["heard", { itemId: "l1", failed: "true" }],
  ["finish", {}],
  ["finish", { answers: manyAnswers }],
  ["finish", { answers: [], readAsText: "l1" }],
] as [Name, unknown][])("%s: 400 for %j", async (name, body) => {
  await expectError(await routes[name].call(body), 400, "INVALID");
  expect(routes[name].service).not.toHaveBeenCalled();
});

test("a cleared answer and a full test's 39 answers are accepted", async () => {
  const answers = Array(39).fill({ ...answer, position: null });
  expect((await routes.finish.call({ answers, readAsText: ["l1"] })).status).toBe(200);
  expect(service.finishAttempt.mock.calls[0][4]).toEqual(["l1"]);
});
