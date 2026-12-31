import { afterEach, expect, test, vi } from "vitest";
import { respond } from "./http";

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
