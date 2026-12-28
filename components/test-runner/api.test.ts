import { afterEach, expect, test, vi } from "vitest";
import { attemptApi } from "./api";

const fetch = vi.fn<typeof globalThis.fetch>();
vi.stubGlobal("fetch", fetch);
afterEach(() => void fetch.mockReset());
const reply = (status: number, body?: unknown) =>
  fetch.mockResolvedValueOnce(body === undefined ? new Response(null, { status }) : Response.json(body, { status }));

test("only a 204 means that answers were saved", async () => {
  reply(204);
  await expect(attemptApi.save("t1", [], 3)).resolves.toBeUndefined();
  expect(fetch.mock.calls[0]).toMatchObject(["/api/attempts/t1/answers", { method: "PUT", body: '{"answers":[],"currentIndex":3}' }]);
  // Hotel and airport networks answer any address with their own page.
  fetch.mockResolvedValueOnce(new Response("<html>Welcome to our Wi-Fi", { status: 200 }));
  await expect(attemptApi.save("t1", [], 3)).rejects.toMatchObject({ reason: "unreachable" });
});

test("tells apart why a request failed", async () => {
  const cases = [
    [401, "SIGNED_OUT", "signed-out"],
    [404, "NOT_FOUND", "missing"],
    [409, "ALREADY_FINISHED", "finished"],
    [500, "SERVER_ERROR", "unreachable"],
    [503, "SIGN_IN_UNAVAILABLE", "unreachable"],
  ] as const;
  for (const [status, error, reason] of cases) {
    reply(status, { error });
    await expect(attemptApi.save("t1", [], 0)).rejects.toMatchObject({ reason });
  }
  fetch.mockResolvedValueOnce(new Response("Not found", { status: 404 }));
  await expect(attemptApi.save("t1", [], 0)).rejects.toMatchObject({ reason: "unreachable" });
  fetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  await expect(attemptApi.save("t1", [], 0)).rejects.toMatchObject({ reason: "unreachable" });
});

test("a result is only taken from a finished attempt", async () => {
  reply(200, { status: "finished", id: "t1" });
  await expect(attemptApi.finish("t1", [])).resolves.toMatchObject({ id: "t1" });
  reply(200, {});
  await expect(attemptApi.finish("t1", [])).rejects.toMatchObject({ reason: "unreachable" });
});

test("a failed recording gives its transcript", async () => {
  reply(200, { script: "Bonjour" });
  await expect(attemptApi.heard("t1", "l1", true)).resolves.toBe("Bonjour");
  reply(200, {});
  await expect(attemptApi.heard("t1", "l1", false)).resolves.toBeUndefined();
});
