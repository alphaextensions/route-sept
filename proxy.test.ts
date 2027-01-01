import { existsSync, readdirSync } from "node:fs";
import type { NextConfig } from "next";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { KNOWN, STAFF } from "./lib/addresses";
import nextConfig from "./next.config";
import { config, proxy } from "./proxy";

const isStaff = vi.hoisted(() => vi.fn());
vi.mock("@/lib/admin/staff", () => ({ isStaff }));

const fetch = vi.fn();
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://auth.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "key");
  vi.stubGlobal("fetch", fetch.mockReset());
  isStaff.mockReset();
  vi.spyOn(console, "error").mockReset().mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** As Supabase makes them. */
const token = () => `e30.${Buffer.from(JSON.stringify({ iss: "http://auth.test/auth/v1", sub: "6f0f1a52-4a52-4b0c-9c1e-0c6f5d1c2b3a", iat: now() - 3_700, exp: now() - 100 })).toString("base64url")}.c2ln`;
function visit(expiresAt?: number, path = "/progress?page=2", access_token = token()) {
  const session = { access_token, refresh_token: "abcdef123456", token_type: "bearer", expires_in: 3600, expires_at: expiresAt, user: { id: "u1" } };
  const cookie = `sb-auth-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  return proxy(new NextRequest(`http://localhost:3100${path}`, { headers: expiresAt ? { cookie } : {} }));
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

test("a made-up session costs the auth server nothing, and is taken away", async () => {
  const response = await visit(1, "/", "a.b.c");
  expect(response.status).toBe(200);
  expect(fetch).not.toHaveBeenCalled();
  // No page sees it, or that page would ask for the renewal.
  expect(response.headers.get("x-middleware-request-cookie") ?? "").not.toContain("base64-");
  expect(response.headers.getSetCookie()).toEqual([expect.stringMatching(/^sb-auth-auth-token=;.*Max-Age=0/)]);
});

test("the session is out of reach of scripts, and a flag that they can read says that there is one", async () => {
  const fresh = { access_token: "d.e.f", refresh_token: "r2", token_type: "bearer", expires_in: 3600, expires_at: now() + 3600, user: { id: "u1" } };
  fetch.mockResolvedValue(Response.json(fresh));
  const cookies = (await visit(1)).headers.getSetCookie();
  expect(cookies.find((cookie) => cookie.startsWith("sb-auth-auth-token="))).toMatch(/; HttpOnly/i);
  const flag = cookies.find((cookie) => cookie.startsWith("signed-in=1"));
  expect(flag).toBeDefined();
  expect(flag).not.toMatch(/HttpOnly/i);
  expect((await visit()).headers.getSetCookie()).toEqual([]);
});

test("only scripts with this visit's nonce run, and the page gets that nonce", async () => {
  const [one, two] = [await visit(), await visit(undefined, "/nope")];
  const policy = one.headers.get("content-security-policy")!;
  const script = policy.split("; ").find((rule) => rule.startsWith("script-src"))!;
  const nonce = script.match(/'nonce-([^']+)'/)![1];
  expect(script).not.toMatch(/unsafe/);
  expect(one.headers.get("x-middleware-request-x-nonce")).toBe(nonce);
  expect(one.headers.get("x-middleware-request-content-security-policy")).toBe(policy);
  for (const rule of ["default-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"]) expect(policy).toContain(rule);
  expect(two.headers.get("content-security-policy")).toContain("'nonce-");
  expect(two.headers.get("content-security-policy")).not.toContain(nonce);
});

const sentTo = (response: Response) => response.headers.get("x-middleware-rewrite");
const NOWHERE = "http://localhost:3100/not-here";
/** The auth server's answer to "who is this?". */
const confirmed = () => Response.json({ id: "u1", email: "ann@example.test", aud: "authenticated" });

test.each(["/admin", "/admin/audit", "/admin.rsc", "/admin.x", "/nope", "/nope/audit", "/administration", "/%61dmin", "/adminx"])(
  "%s doesn't exist for a visitor",
  async (path) => {
    expect(sentTo(await visit(undefined, path))).toBe(NOWHERE);
    expect(isStaff).not.toHaveBeenCalled();
  },
);

test("staff pages exist for staff alone, whom the auth server confirms", async () => {
  fetch.mockImplementation(async () => confirmed());
  isStaff.mockResolvedValue(true);
  expect(sentTo(await visit(now() + 3000, "/admin/audit"))).toBeNull();
  expect(String(fetch.mock.calls[0][0])).toContain("/auth/v1/user");
  expect(isStaff).toHaveBeenCalledWith("u1");
  isStaff.mockResolvedValue(false);
  expect(sentTo(await visit(now() + 3000, "/admin/audit"))).toBe(NOWHERE);
  // A cookie that the auth server doesn't take, whatever it says.
  isStaff.mockReset();
  fetch.mockImplementation(async () => Response.json({ msg: "bad token" }, { status: 403 }));
  expect(sentTo(await visit(now() + 3000, "/admin/audit"))).toBe(NOWHERE);
  expect(isStaff).not.toHaveBeenCalled();
  expect(console.error).not.toHaveBeenCalled();
});

test("staff pages stay hidden when nobody can say who is there, and the fault is logged", async () => {
  fetch.mockImplementation(async () => confirmed());
  isStaff.mockRejectedValue(Object.assign(new Error("ann@example.test"), { code: "57014" }));
  expect(sentTo(await visit(now() + 3000, "/admin"))).toBe(NOWHERE);
  expect(vi.mocked(console.error).mock.calls).toEqual([["Couldn't check who is staff:", "57014"]]);
});

test("a learner's visit to any address that doesn't exist asks the same as one to a staff page", async () => {
  fetch.mockImplementation(async () => confirmed());
  isStaff.mockResolvedValue(false);
  for (const path of ["/admin", "/zzmin"]) {
    fetch.mockClear();
    isStaff.mockClear();
    expect(sentTo(await visit(now() + 3000, path))).toBe(NOWHERE);
    expect([path, fetch.mock.calls.length, isStaff.mock.calls.length]).toEqual([path, 1, 1]);
  }
  isStaff.mockResolvedValue(true);
  expect(sentTo(await visit(now() + 3000, "/zzmin"))).toBe(NOWHERE);
});

test("a renewed session reaches the browser from a hidden page too", async () => {
  const fresh = { access_token: "d.e.f", refresh_token: "r2", token_type: "bearer", expires_in: 3600, expires_at: now() + 3600, user: { id: "u1" } };
  fetch.mockImplementation(async (url) => (String(url).includes("/token") ? Response.json(fresh) : confirmed()));
  isStaff.mockResolvedValue(false);
  const response = await visit(1, "/admin");
  expect(sentTo(response)).toBe(NOWHERE);
  expect(response.headers.get("set-cookie")).toContain("sb-auth-auth-token=");
});

test("every address of the site is known here", () => {
  /** What stands in a folder of app/, those in (groups) included. */
  const first = (folder: string): string[] =>
    readdirSync(folder, { withFileTypes: true }).flatMap(({ name, parentPath }) => {
      if (name.startsWith("(")) return first(`${parentPath}/${name}`);
      if (existsSync(`${parentPath}/${name}/`)) return [name];
      return /^(robots|sitemap|manifest|icon|apple-icon|opengraph-image|twitter-image)\./.test(name) ? [name.split(".")[0]] : [];
    });
  // The proxy doesn't run for audio/.
  const files = readdirSync("public").filter((name) => name !== "audio").map((name) => name.split(".")[0]);
  expect([...first("app"), ...files, "", "_next"].sort()).toEqual([...KNOWN, STAFF].sort());
});

/** The addresses that next.config.ts adds and nothing here knows. */
async function unknownIn({ rewrites, redirects }: NextConfig): Promise<string[]> {
  const rewritten = (await rewrites?.()) ?? [];
  const all = [...((await redirects?.()) ?? []), ...(Array.isArray(rewritten) ? rewritten : Object.values(rewritten).flatMap((some) => some ?? []))];
  return all.map(({ source }) => source).filter((source) => !KNOWN.has(source.split("/")[1].split(".")[0]));
}

test("every address that next.config.ts rewrites or redirects is known here", async () => {
  expect(await unknownIn(nextConfig)).toEqual([]);
  // And if it had some:
  const to = (source: string) => ({ source, destination: "/today", permanent: false });
  expect(await unknownIn({ redirects: async () => [to("/old"), to("/learn/old")] })).toEqual(["/old"]);
  expect(await unknownIn({ rewrites: async () => [to("/:any*")] })).toEqual(["/:any*"]);
  expect(await unknownIn({ rewrites: async () => ({ beforeFiles: [to("/a")], afterFiles: [to("/b/:c")], fallback: [to("/start")] }) })).toEqual(["/a", "/b/:c"]);
});

test("the host's own addresses are left alone, and those that only look like them are not", () => {
  const runs = (url: string) => unstable_doesMiddlewareMatch({ config, nextConfig, url });
  for (const url of ["/_vercel/insights/script.js", "/_vercel/speed-insights/vitals", "/_next/static/a.js", "/audio/a.mp3"]) expect(runs(url), url).toBe(false);
  for (const url of ["/", "/admin", "/admin/audit", "/_vercelx", "/nope/_vercel/a"]) expect(runs(url), url).toBe(true);
});

test("when the auth server hangs, the page still comes, and the session stays", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  fetch.mockImplementation((_: string, init: RequestInit) => new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal!.reason))));
  const response = visit(1, "/");
  await vi.advanceTimersByTimeAsync(6_000);
  vi.useRealTimers();
  expect((await response).status).toBe(200);
  expect((await response).headers.getSetCookie()).toEqual([expect.stringMatching(/^signed-in=1/)]);
  expect((await response).headers.get("x-middleware-request-cookie")).toContain("base64-");
}, 8_000);
