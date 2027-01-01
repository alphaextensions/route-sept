import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AttemptError } from "@/lib/attempts/errors";
import { MAX_TRIES } from "@/lib/course/limits";
import { POST as RESTART, PUT as SAVE } from "./[lesson]/progress/route";
import { POST as REPORT } from "./[lesson]/report/route";
import { GET as LOAD_WORK, PUT as SAVE_WORK } from "./[lesson]/work/route";

const apiUser = vi.hoisted(() => vi.fn());
const service = vi.hoisted(() => ({ saveStep: vi.fn(), restartLesson: vi.fn(), saveWork: vi.fn(), getWork: vi.fn() }));
const reportProblem = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", () => ({ apiUser }));
vi.mock("@/lib/course/progress", () => service);
vi.mock("@/lib/course/reports", () => ({ reportProblem }));

const lesson = "m01-l3";
const text = "Bonjour Clara";
const writer = "7b0f1c5e-3c1b-4a55-9d0e-6a4f0f3b2c11";
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const input = { run: 1, step: 3, answers: { c1: { right: true, tries: 1 } }, done: false };
const routes = {
  save: { handler: SAVE, service: service.saveStep, method: "PUT", query: "", body: { ...input, today: day(0) } as object },
  restart: { handler: RESTART, service: service.restartLesson, method: "POST", query: "", body: { run: 2 } as object },
  work: { handler: SAVE_WORK, service: service.saveWork, method: "PUT", query: "?step=w1", body: { body: text, rev: 3, base: 2, writer } as object },
  report: { handler: REPORT, service: reportProblem, method: "POST", query: "", body: { stepId: "c1", note: text } as object },
};
type Name = keyof typeof routes;
const names = Object.keys(routes) as Name[];
const context = { params: Promise.resolve({ lesson }) };
function call(name: Name, body: unknown = routes[name].body, learner = "user-1", query = routes[name].query) {
  const { handler, method } = routes[name];
  const request = new NextRequest(`http://localhost:3100/${query}`, { method, body: JSON.stringify(body), headers: { "X-Learner": learner } });
  return handler(request, context);
}

const logs = (["error", "warn", "info", "log"] as const).map((method) => vi.spyOn(console, method));
const logged = () => logs.flatMap((log) => log.mock.calls);
beforeEach(() => {
  apiUser.mockReset().mockResolvedValue({ id: "user-1" });
  for (const name of names) routes[name].service.mockReset();
  service.saveStep.mockResolvedValue({ run: 1 });
  service.restartLesson.mockResolvedValue({ run: 3 });
  service.saveWork.mockResolvedValue({ body: text, rev: 3, writer, conflict: false });
  service.getWork.mockReset();
  for (const log of logs) log.mockReset().mockImplementation(() => {});
});
// Whatever happened, what the learner wrote is nobody else's to read.
afterEach(() => expect(JSON.stringify(logged())).not.toMatch(/Bonjour|Clara/));

async function expectError(response: Response, status: number, error: string) {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
}

test("saving a step gives the service what the device knows and the learner's day, and answers with the progress", async () => {
  const response = await call("save");
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ run: 1 });
  expect(service.saveStep.mock.calls).toEqual([["user-1", lesson, input, day(0)]]);
});

test("the learner's day may be the one before or after the server's", async () => {
  for (const today of [day(-1), day(1)]) expect((await call("save", { ...input, today })).status).toBe(200);
});

test("a device with a wrong date saves all the same, on the server's day", async () => {
  for (const today of [day(-2), day(2), "2019-01-01"]) expect((await call("save", { ...input, today })).status).toBe(200);
  expect(service.saveStep.mock.calls.map(([, , , today]) => today)).toEqual([day(0), day(0), day(0)]);
});

test("starting again names the run it starts from", async () => {
  expect(await (await call("restart")).json()).toEqual({ run: 3 });
  expect(service.restartLesson.mock.calls).toEqual([["user-1", lesson, 2]]);
});

test("a text is saved for its step, and the kept one comes back", async () => {
  service.saveWork.mockResolvedValue({ body: "D'un autre appareil", rev: 7, writer: "phone", conflict: true });
  const response = await call("work");
  expect(await response.json()).toEqual({ text: "D'un autre appareil", rev: 7, writer: "phone" });
  expect(service.saveWork.mock.calls).toEqual([["user-1", lesson, "w1", { body: text, rev: 3, base: 2, writer }]]);
});

test("loading a text: the kept one, or an empty one", async () => {
  const load = (query: string) => LOAD_WORK(new NextRequest(`http://localhost:3100/${query}`), context);
  service.getWork.mockResolvedValueOnce({ body: text, rev: 3, writer });
  expect(await (await load("?step=w1")).json()).toEqual({ text, rev: 3, writer });
  service.getWork.mockResolvedValueOnce(null);
  expect(await (await load("?step=w1")).json()).toEqual({ text: "", rev: 0, writer: null });
  expect(service.getWork.mock.calls[0]).toEqual(["user-1", lesson, "w1"]);
  await expectError(await load(""), 400, "INVALID");
  await expectError(await load("?step=../x"), 400, "INVALID");
  apiUser.mockResolvedValue(null);
  await expectError(await load("?step=w1"), 401, "SIGNED_OUT");
});

test("a report: its note is trimmed, and the answer says whether the step had an open one", async () => {
  reportProblem.mockResolvedValueOnce("ok");
  const response = await call("report", { stepId: "c1", note: "  Two right answers " });
  expect([response.status, await response.json()]).toEqual([200, { outcome: "ok" }]);
  reportProblem.mockResolvedValueOnce("open");
  expect(await (await call("report", { stepId: "c1", note: "" })).json()).toEqual({ outcome: "open" });
  expect(reportProblem.mock.calls).toEqual([["user-1", lesson, "c1", "Two right answers"], ["user-1", lesson, "c1", ""]]);
});

test("a report too many: 429", async () => {
  reportProblem.mockRejectedValue(new AttemptError("TOO_MANY_REPORTS"));
  await expectError(await call("report"), 429, "TOO_MANY_REPORTS");
});

const answers = (answer: unknown) => ({ ...input, today: day(0), answers: { c1: answer } });
const saveWith = (changes: object) => ({ ...input, today: day(0), ...changes });
const wrong: [Name, unknown][] = [
  ...[
    ...[-1, 1.5, "3", null].map((step) => saveWith({ step })),
    ...[0, -1, 1.5, null].map((run) => saveWith({ run })),
    ...[undefined, "2026-02-30", "today", `${day(0)}T00:00:00Z`].map((today) => saveWith({ today })),
    saveWith({ done: "true" }),
    saveWith({ user: "user-2" }),
    ...[0, -1, 1.5, MAX_TRIES + 1, "1"].map((tries) => answers({ right: true, tries })),
    ...["true", 1, null].map((right) => answers({ right, tries: 1 })),
    answers({ right: true, tries: 1, text }),
    saveWith({ answers: { "a step": { right: true, tries: 1 } } }),
    saveWith({ answers: [] }),
    null,
  ].map((body): [Name, unknown] => ["save", body]),
  ...[{}, { run: 0 }, { run: "2" }, { run: 1, step: 3 }].map((body): [Name, unknown] => ["restart", body]),
  ...[{ body: "é".repeat(9_001) }, { rev: 0 }, { base: -1 }, { writer: "phone" }, { body: "a\0b" }, { body: "a\ud83d" }].map((changes): [Name, unknown] => ["work", { ...routes.work.body, ...changes }]),
  ...[{ note: text }, { stepId: "c1" }, { stepId: "c1", note: "x".repeat(501) }, { stepId: "", note: "" }, { stepId: "c1", note: "a\0b" }, { stepId: "c1", note: "\ude00" }].map((body): [Name, unknown] => ["report", body]),
];
test.each(wrong.map(([name, body], i) => ({ name, i, body })))("$name: 400 for wrong content $i", async ({ name, body }) => {
  await expectError(await call(name, body), 400, "INVALID");
  expect(routes[name].service).not.toHaveBeenCalled();
});

test.each(names)("%s: refused when signed out, and for another account than the page was made for", async (name) => {
  await expectError(await call(name, undefined, "user-2"), 403, "OTHER_ACCOUNT");
  apiUser.mockResolvedValue(null);
  await expectError(await call(name), 401, "SIGNED_OUT");
  expect(routes[name].service).not.toHaveBeenCalled();
});

test.each(names)("%s: 404 for a missing lesson, 403 for a locked one, 500 without details for a fault", async (name) => {
  routes[name].service.mockRejectedValue(new AttemptError("NOT_FOUND"));
  await expectError(await call(name), 404, "NOT_FOUND");
  routes[name].service.mockRejectedValue(new AttemptError("LOCKED"));
  await expectError(await call(name), 403, "LOCKED");
  routes[name].service.mockRejectedValue(Object.assign(new Error(text), { code: "23514" }));
  await expectError(await call(name), 500, "SERVER_ERROR");
  expect(logged()).toEqual([["Attempt request failed:", "23514"]]);
});
