import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { readBody, respond } from "./http";

const apiUser = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", () => ({ apiUser }));

const work = vi.fn(async () => ({ fine: true }));
afterEach(() => void work.mockClear());
const ask = (method: string, headers: Record<string, string>) => {
  apiUser.mockResolvedValue({ id: "user-1" });
  return respond(new Request("http://localhost:3100/api/attempts", { method, headers: { host: "route-sept.test", ...headers } }), work);
};

test.each<Record<string, string>>([
  { "sec-fetch-site": "same-origin", origin: "https://route-sept.test" }, { origin: "https://route-sept.test" }, {},
  { origin: "https://www.route-sept.test", "x-forwarded-host": "www.route-sept.test" },
])("a change from our own pages is taken: %j", async (headers) => {
  for (const method of ["POST", "PUT"]) expect((await ask(method, headers)).status).toBe(200);
});

test.each<Record<string, string>>([
  { "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "same-site" }, { "sec-fetch-site": "none" },
  { origin: "https://evil.test" }, { origin: "null" }, { origin: "https://route-sept.test.evil.test" },
])("a change from elsewhere is refused before anything is read: %j", async (headers) => {
  apiUser.mockClear();
  const response = await ask("POST", headers);
  expect([response.status, await response.json()]).toEqual([403, { error: "OTHER_SITE" }]);
  expect(apiUser).not.toHaveBeenCalled();
  expect(work).not.toHaveBeenCalled();
});

test("reading changes nothing, so a link from elsewhere may ask", async () => {
  expect((await ask("GET", { "sec-fetch-site": "cross-site" })).status).toBe(200);
});

test("a body that says it is far too large isn't read", async () => {
  const request = (size: number) => new Request("http://localhost:3100/api", { method: "POST", body: '{"a":1}', headers: { "content-length": String(size) } });
  await expect(readBody(request(7), z.object({ a: z.number() }))).resolves.toEqual({ a: 1 });
  const large = request(10_000_000);
  await expect(readBody(large, z.object({ a: z.number() }))).rejects.toMatchObject({ code: "INVALID" });
  expect(large.bodyUsed).toBe(false);
});

test("a body that comes in pieces without saying its size is read no further than the most we take", async () => {
  const inPieces = (pieces: number, text: string) => {
    let sent = 0;
    const cancel = vi.fn();
    const body = new ReadableStream({
      pull(controller) {
        if (sent++ < pieces) controller.enqueue(new TextEncoder().encode(text));
        else controller.close();
      },
      cancel,
    });
    const request = new Request("http://localhost:3100/api", { method: "POST", body, duplex: "half" } as RequestInit);
    expect(request.headers.get("content-length")).toBeNull();
    return { request, cancel, sent: () => sent };
  };
  const text = z.array(z.string());
  const large = inPieces(100, " ".repeat(10_000));
  await expect(readBody(large.request, text)).rejects.toMatchObject({ code: "INVALID" });
  expect(large.sent()).toBeLessThan(30);
  expect(large.cancel).toHaveBeenCalled();
  // Cut in the middle of a letter, a small one is still whole.
  const bytes = new TextEncoder().encode('["été"]');
  const body = new ReadableStream({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
  await expect(readBody(new Request("http://localhost:3100/api", { method: "POST", body, duplex: "half" } as RequestInit), text)).resolves.toEqual(["été"]);
});
