import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { proxy } from "./proxy";

const fetch = vi.fn();
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://auth.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "key");
  vi.stubGlobal("fetch", fetch.mockReset());
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function visit(expiresAt?: number) {
  const session = { access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: expiresAt, user: { id: "u1" } };
  const cookie = `sb-auth-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  return proxy(new NextRequest("http://localhost:3100/progress?page=2", { headers: expiresAt ? { cookie } : {} }));
}
const now = () => Math.floor(Date.now() / 1000);

test("a request with a session that is still good, or with none, asks the auth server nothing", async () => {
  expect((await visit(now() + 3000)).status).toBe(200);
  const response = await visit();
  expect(fetch).not.toHaveBeenCalled();
  expect(response.headers.get("x-middleware-request-x-pathname")).toBe("/progress?page=2");
});

test("a session that has run out is renewed, for the page and for the browser", async () => {
  const fresh = { access_token: "d.e.f", refresh_token: "r2", token_type: "bearer", expires_in: 3600, expires_at: now() + 3600, user: { id: "u1" } };
  fetch.mockResolvedValue(Response.json(fresh));
  const response = await visit(1);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(String(fetch.mock.calls[0][0])).toContain("/auth/v1/token?grant_type=refresh_token");
  expect(response.headers.get("set-cookie")).toContain("sb-auth-auth-token=");
  expect(response.headers.get("x-middleware-request-cookie")).toContain("sb-auth-auth-token=");
});
