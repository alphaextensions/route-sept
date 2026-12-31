import { beforeEach, expect, test, vi } from "vitest";
import { AttemptError } from "@/lib/attempts/errors";
import { answerAccessRequest, endPremium, givePremium, resolveProblemReport, searchLearners } from "./actions";

const mocks = vi.hoisted(() => ({
  requireStaff: vi.fn(), giveAccess: vi.fn(), endAccess: vi.fn(), answerRequest: vi.fn(), resolveReport: vi.fn(),
  refresh: vi.fn(), set: vi.fn(), remove: vi.fn(),
}));
vi.mock("@/lib/admin/staff", () => ({
  requireStaff: mocks.requireStaff, giveAccess: mocks.giveAccess, endAccess: mocks.endAccess,
  answerRequest: mocks.answerRequest, resolveReport: mocks.resolveReport,
}));
vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("next/headers", () => ({ cookies: async () => ({ set: mocks.set, delete: mocks.remove }) }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));

const NOW = new Date("2027-03-10T15:00:00.000Z");
const LEARNER = "5b1f7c1e-3a53-4c83-9d0b-1f0f6f0f8a11";
const writes = [mocks.giveAccess, mocks.endAccess, mocks.answerRequest, mocks.resolveReport];
function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}
const give = (fields: Record<string, string>) => givePremium({}, form({ learner: LEARNER, ...fields }));
const answer = (fields: Record<string, string>) => answerAccessRequest({}, form({ learner: LEARNER, ...fields }));

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireStaff.mockResolvedValue({ id: "staff-1", email: "staff@example.test" });
  logged = vi.spyOn(console, "error").mockReset().mockImplementation(() => {});
});

test("someone who isn't staff gets not found from every action, before anything is read or done", async () => {
  mocks.requireStaff.mockRejectedValue(new Error("not found"));
  const calls = [
    give({}), endPremium({}, form({ learner: LEARNER })), answer({ answer: "accept" }),
    resolveProblemReport({}, form({ report: "7" })), searchLearners(form({ search: "ann" })),
  ];
  for (const call of calls) await expect(call).rejects.toThrow("not found");
  for (const mock of [...writes, mocks.set, mocks.refresh]) expect(mock).not.toHaveBeenCalled();
});

test("premium goes to the end that was chosen, with the reason, in the name of who is signed in", async () => {
  const until = "2027-05-02T03:59:59.000Z";
  expect(await give({ until, note: "  Paid by transfer ", staff: "someone-else" })).toEqual({ done: expect.stringContaining("Premium given") });
  expect(mocks.giveAccess.mock.calls).toEqual([["staff-1", LEARNER, new Date(until), NOW, "Paid by transfer"]]);
  expect(mocks.refresh).toHaveBeenCalledOnce();
});

test("without an end date premium lasts 12 months", async () => {
  await give({ until: "" });
  expect(mocks.giveAccess.mock.calls[0][2]).toEqual(new Date("2028-03-10T15:00:00.000Z"));
});

test.each(["2027-03-10T14:59:59.000Z", "2027-02-30T00:00:00.000Z", "2027-05-01", "soon", "2033-01-01T00:00:00.000Z"])(
  "the end date %s is not taken",
  async (until) => {
    expect(await give({ until })).toEqual({ dateError: expect.any(String) });
    expect(await answer({ answer: "accept", until })).toEqual({ dateError: expect.any(String) });
    for (const write of writes) expect(write).not.toHaveBeenCalled();
  },
);

test("ids that aren't ids, unknown answers and long notes change nothing", async () => {
  const bad = [
    give({ learner: "1" }), endPremium({}, form({})), answer({ answer: "maybe" }), answer({ learner: "x", answer: "decline" }),
    ...["0", "-1", "1.5", "1e3", ""].map((report) => resolveProblemReport({}, form({ report }))),
    give({ note: "x".repeat(501) }), endPremium({}, form({ learner: LEARNER, note: "x".repeat(501) })),
    answer({ answer: "decline", note: "x".repeat(501) }), resolveProblemReport({}, form({ report: "7", note: "x".repeat(501) })),
  ];
  for (const state of await Promise.all(bad)) expect(state).toEqual({ error: expect.any(String) });
  for (const write of writes) expect(write).not.toHaveBeenCalled();
});

test("a request is accepted with an end date or declined, whatever date the form holds", async () => {
  await answer({ answer: "accept" });
  await answer({ answer: "decline", until: "nonsense", note: "No payment" });
  expect(mocks.answerRequest.mock.calls).toEqual([
    ["staff-1", LEARNER, new Date("2028-03-10T15:00:00.000Z"), NOW, ""],
    ["staff-1", LEARNER, null, NOW, "No payment"],
  ]);
});

test("a second press says that nothing changed, and shows the page as it is", async () => {
  for (const write of writes) write.mockRejectedValue(new AttemptError("ALREADY_FINISHED"));
  const states = [
    await give({}), await endPremium({}, form({ learner: LEARNER })), await answer({ answer: "decline" }),
    await resolveProblemReport({}, form({ report: "7" })),
  ];
  for (const state of states) expect(state).toEqual({ done: expect.stringContaining("Nothing changed") });
  expect(mocks.refresh).toHaveBeenCalledTimes(4);
});

test("a learner who is gone is said, and a fault is logged by its code only", async () => {
  mocks.giveAccess.mockRejectedValueOnce(new AttemptError("NOT_FOUND"));
  expect(await give({})).toEqual({ error: expect.stringContaining("out of date") });
  expect(logged).not.toHaveBeenCalled();
  mocks.giveAccess.mockRejectedValueOnce(Object.assign(new Error("ann@example.test"), { code: "57014" }));
  expect(await give({ note: "Private" })).toEqual({ error: expect.stringContaining("our side") });
  expect(logged.mock.calls).toEqual([["Staff action failed:", "57014"]]);
  expect(mocks.refresh).not.toHaveBeenCalled();
});

test("a search goes into a cookie of that page alone, never into the address", async () => {
  await expect(searchLearners(form({ search: " ann@example.test ", access: "premium" }))).rejects.toThrow(/^redirect \/admin\/learners\?access=premium$/);
  expect(mocks.set.mock.calls).toEqual([
    ["admin-search", "ann@example.test", expect.objectContaining({ path: "/admin/learners", httpOnly: true, sameSite: "strict" })],
  ]);
  await expect(searchLearners(form({ search: "", access: "//evil.test" }))).rejects.toThrow(/^redirect \/admin\/learners$/);
  expect(mocks.remove).toHaveBeenCalledWith({ name: "admin-search", path: "/admin/learners" });
});
