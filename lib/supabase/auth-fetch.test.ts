import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createServerClient } from "@supabase/ssr";
import { AuthRetryableFetchError } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, test } from "vitest";
import { authFetch } from "./auth-fetch";

/** A provider that answers as told, for real. */
let server: Server;
let base: string;
let calls: string[];
let answer: (path: string) => [status: number, body: object] | "hang" | "half";
beforeEach(async () => {
  calls = [];
  server = createServer((request, response) => {
    calls.push(request.url!);
    const said = answer(request.url!);
    if (said === "hang") return;
    response.writeHead(said === "half" ? 200 : said[0], { "content-type": "application/json" });
    if (said === "half") return void response.write("{");
    response.end(JSON.stringify(said[1]));
  }).listen(0);
  await new Promise((done) => server.once("listening", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => (server.closeAllConnections(), server.close()));

const now = () => Math.floor(Date.now() / 1000);
/** A client as the site makes it, with a session that runs out at `expires`. What it writes to the cookies is in `written`. */
function visitor(expires: number) {
  const session = { access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: expires, user: { id: "u1" } };
  const cookies = [{ name: "sb-127-auth-token", value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}` }];
  const written: { name: string; value: string }[] = [];
  const auth = authFetch(300);
  const client = createServerClient(base, "key", { global: { fetch: auth.fetch }, cookies: { getAll: () => cookies, setAll: (list) => void written.push(...auth.keep(list)) } });
  return { client, written };
}

test.each(["hang", "half"] as const)("a provider that %ss is given up, as one that can't be reached", async (how) => {
  answer = () => how;
  const start = performance.now();
  const { error } = await visitor(now() + 3_000).client.auth.getUser();
  expect(error).toBeInstanceOf(AuthRetryableFetchError);
  expect(performance.now() - start).toBeLessThan(1_500);
});

test.each([
  ["hangs", "hang", 1],
  ["has a fault", [503, {}], 2],
  ["is over its limit", [429, { error_code: "over_request_rate_limit", msg: "no" }], 1],
] as const)("when the provider %s at a renewal, that ends soon, and the session stays for the next time", async (_, how, times) => {
  answer = () => how as never;
  const { client, written } = visitor(1);
  const start = performance.now();
  const { data, error } = await client.auth.getUser();
  expect(performance.now() - start).toBeLessThan(1_500);
  expect(data.user).toBeNull();
  // Which lib/auth.ts doesn't take for signed out.
  expect(error?.status).toBe(429);
  expect(calls).toHaveLength(times);
  expect(written).toEqual([]);
});

test("a session that the provider refuses to renew is gone, as before", async () => {
  answer = () => [400, { error_code: "refresh_token_not_found", msg: "no" }];
  const { client, written } = visitor(1);
  await client.auth.getSession();
  expect(written).toEqual([expect.objectContaining({ name: "sb-127-auth-token", value: "" })]);
});

test("a fault that passes is tried once more, and the renewed session is kept", async () => {
  answer = () => (calls.length === 1 ? [503, {}] : [200, { access_token: "d.e.f", refresh_token: "r2", token_type: "bearer", expires_in: 3600, expires_at: now() + 3600, user: { id: "u1" } }]);
  const { client, written } = visitor(1);
  expect((await client.auth.getSession()).data.session?.refresh_token).toBe("r2");
  expect(written).toEqual([expect.objectContaining({ name: "sb-127-auth-token", value: expect.stringContaining("base64-") })]);
});

test("only the auth provider's own calls are cut short: data may take longer", async () => {
  answer = () => "hang";
  const call = authFetch(50).fetch(`${base}/rest/v1/attempts`).then(() => "answered", () => "gave up");
  expect(await Promise.race([call, new Promise((done) => setTimeout(() => done("waiting"), 300))])).toBe("waiting");
});
