import { afterEach, expect, test, vi } from "vitest";
import { createAttemptApi } from "./api";

const attemptApi = createAttemptApi("user-1");
const fetch = vi.fn<typeof globalThis.fetch>();
vi.stubGlobal("fetch", fetch);
afterEach(() => void fetch.mockReset());
const reply = (status: number, body?: unknown) =>
  fetch.mockResolvedValueOnce(body === undefined ? new Response(null, { status }) : Response.json(body, { status }));

test("only a 204 means that answers were saved", async () => {
  reply(204);
  await expect(attemptApi.save("t1", [], 3)).resolves.toBeUndefined();
  expect(fetch.mock.calls[0]).toMatchObject(["/api/attempts/t1/answers", { method: "PUT", body: '{"answers":[],"currentIndex":3}', headers: { "X-Learner": "user-1" } }]);
  // Hotel and airport networks answer any address with their own page.
  fetch.mockResolvedValueOnce(new Response("<html>Welcome to our Wi-Fi", { status: 200 }));
  await expect(attemptApi.save("t1", [], 3)).rejects.toMatchObject({ reason: "unreachable" });
});

test("tells apart why a request failed", async () => {
  const cases = [
    [401, "SIGNED_OUT", "signed-out"],
    [404, "NOT_FOUND", "missing"],
    [409, "ALREADY_FINISHED", "finished"],
    [403, "OTHER_ACCOUNT", "other-account"],
    [403, "LOCKED", "locked"],
    [429, "TOO_MANY_REPORTS", "too-many"],
    [400, "INVALID", "rejected"],
    [429, "TOO_MANY_TESTS", "too-many"],
    [500, "SERVER_ERROR", "server"],
    [503, "SIGN_IN_UNAVAILABLE", "server"],
  ] as const;
  for (const [status, error, reason] of cases) {
    reply(status, { error });
    await expect(attemptApi.save("t1", [], 0)).rejects.toMatchObject({ reason });
  }
  fetch.mockResolvedValueOnce(new Response("Bad gateway", { status: 502 }));
  await expect(attemptApi.save("t1", [], 0)).rejects.toMatchObject({ reason: "server" });
  fetch.mockResolvedValueOnce(new Response("Not found", { status: 404 }));
  await expect(attemptApi.save("t1", [], 0)).rejects.toMatchObject({ reason: "unreachable" });
  fetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  await expect(attemptApi.save("t1", [], 0)).rejects.toMatchObject({ reason: "unreachable" });
});

test("a result is only taken from a finished attempt", async () => {
  reply(200, { status: "finished", id: "t1" });
  await expect(attemptApi.finish("t1", [], [])).resolves.toMatchObject({ id: "t1" });
  reply(200, {});
  await expect(attemptApi.finish("t1", [], [])).rejects.toMatchObject({ reason: "unreachable" });
});

test("a loaded attempt comes with the server's time, corrected for half the way there and back", async () => {
  const times = [1_000, 1_400];
  const measured = vi.spyOn(performance, "now").mockImplementation(() => times.shift()!);
  const attempt = { status: "running", id: "t1", serverNow: "2026-03-01T10:00:00.000Z" };
  reply(200, attempt);
  await expect(attemptApi.load("t1")).resolves.toEqual({
    attempt,
    time: { server: Date.parse(attempt.serverNow) + 200, at: 1_400 },
  });
  measured.mockRestore();
});

test("a failed recording gives its transcript", async () => {
  reply(200, { script: "Bonjour" });
  await expect(attemptApi.heard("t1", "l1", true)).resolves.toBe("Bonjour");
  reply(200, {});
  await expect(attemptApi.heard("t1", "l1", false)).resolves.toBeUndefined();
});

test("a start sends the given paper and set kind, or else the short listening test", async () => {
  const sent = () => JSON.parse(String(fetch.mock.lastCall![1]!.body));
  const attempt = { status: "running", id: "t1", serverNow: "2026-03-01T10:00:00.000Z" };
  reply(200, attempt);
  await attemptApi.start("t1", { paper: "R", setKind: "level" });
  expect(fetch.mock.lastCall![0]).toBe("/api/attempts");
  expect(sent()).toEqual({ id: "t1", paper: "R", setKind: "level" });
  reply(200, attempt);
  await attemptApi.start("t1");
  expect(sent()).toEqual({ id: "t1", paper: "L", setKind: "short" });
});
