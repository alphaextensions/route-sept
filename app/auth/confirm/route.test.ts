import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { POST } from "./route";

const verifyOtp = vi.fn();
const setSession = vi.fn();
const signOut = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { verifyOtp, setSession, signOut } }) }));

const from = "http://localhost:3100/auth/callback?next=%2Fprogress%3Ftab%3D2";
const post = (
  headers: Record<string, string> = { "sec-fetch-site": "same-origin" },
  body: Record<string, string> = { token_hash: "secret-token", from },
) =>
  POST(
    new Request("http://localhost:3100/auth/confirm", {
      method: "POST",
      headers,
      body: new URLSearchParams(body),
    }),
  );
const location = async (response: Promise<Response>) => (await response).headers.get("location");

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  verifyOtp.mockReset().mockResolvedValue({ error: null });
  setSession.mockReset().mockResolvedValue({ error: null });
  signOut.mockReset().mockResolvedValue({ error: null });
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("SITE_URL", "http://localhost:3100");
});
afterEach(() => {
  logged.mockRestore();
  vi.unstubAllEnvs();
});

test("verifies the token and goes to next, uncached", async () => {
  const response = await post();
  expect(verifyOtp).toHaveBeenCalledWith({ type: "email", token_hash: "secret-token" });
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("/progress?tab=2");
  expect(response.headers.get("cache-control")).toContain("no-store");
});

const site = "http://localhost:3100";

test.each([
  ["this site as origin", { origin: site, "sec-fetch-site": "same-origin" }],
  ["this site as origin and no Sec-Fetch-Site, as older Safari sends", { origin: site }],
  ["no origin, but Sec-Fetch-Site same-origin", { "sec-fetch-site": "same-origin" }],
] as [string, Record<string, string>][])("accepts a post with %s", async (_, headers) => {
  expect(await location(post(headers))).toBe("/progress?tab=2");
  expect(verifyOtp).toHaveBeenCalledOnce();
});

test.each([
  ["another origin", { origin: "https://evil.example" }],
  ["another origin that claims same-origin", { origin: "https://evil.example", "sec-fetch-site": "same-origin" }],
  ["a null origin", { origin: "null" }],
  ["a null origin that claims same-origin", { origin: "null", "sec-fetch-site": "same-origin" }],
  ["another port on this host", { origin: "http://localhost:3000" }],
  ["no origin, cross-site", { "sec-fetch-site": "cross-site" }],
  ["no origin, same-site", { "sec-fetch-site": "same-site" }],
  ["no origin, typed in by hand", { "sec-fetch-site": "none" }],
  ["neither header", {}],
] as [string, Record<string, string>][])("does not verify a post with %s", async (_, headers) => {
  expect(await location(post(headers))).toBe("/sign-in");
  expect(verifyOtp).not.toHaveBeenCalled();
  expect(logged.mock.calls).toEqual([["Sign-in refused: the post's origin does not match SITE_URL"]]);
});

test("accepts nothing when the site address is not configured, and says so", async () => {
  vi.stubEnv("SITE_URL", "");
  await expect(post({ origin: site })).rejects.toThrow("Missing SITE_URL");
  expect(verifyOtp).not.toHaveBeenCalled();
});

test("an invalid or expired token shows the expired page", async () => {
  verifyOtp.mockResolvedValue({ error: new AuthApiError("Token has expired or is invalid", 403, "otp_expired") });
  expect(await location(post())).toBe("/sign-in?expired=1&next=%2Fprogress%3Ftab%3D2");
});

test.each([
  [new AuthRetryableFetchError("fetch failed", 0), 0],
  [new AuthApiError("boom", 500, "unexpected_failure"), "unexpected_failure"],
  [new AuthApiError("slow down", 429, "over_request_rate_limit"), "over_request_rate_limit"],
])("%s keeps the link for another try", async (error, shown) => {
  verifyOtp.mockResolvedValue({ error });
  const back = new URL((await location(post()))!, "http://localhost:3100");
  expect(back.pathname).toBe("/auth/callback");
  expect(Object.fromEntries(back.searchParams)).toEqual({ token_hash: "secret-token", type: "email", from, retry: "1" });
  expect(logged.mock.calls).toEqual([["Sign-in link could not be checked:", shown]]);
});

const standard = { access_token: "a.b.c", refresh_token: "r", next: "/progress?tab=2" };
const sameOrigin = { "sec-fetch-site": "same-origin" };

test("the session from Supabase's standard link is kept, and goes to next", async () => {
  expect(await location(post(sameOrigin, standard))).toBe("/progress?tab=2");
  expect(setSession).toHaveBeenCalledWith({ access_token: "a.b.c", refresh_token: "r" });
  expect(verifyOtp).not.toHaveBeenCalled();
  expect(await location(post(sameOrigin, { ...standard, next: "https://evil.example" }))).toBe("/today");
});

test("a session that Supabase refuses, or that another site sends, signs nobody in", async () => {
  expect(await location(post({ origin: "https://evil.example" }, standard))).toBe("/sign-in");
  expect(setSession).not.toHaveBeenCalled();
  setSession.mockResolvedValue({ error: new AuthApiError("invalid JWT", 403, "bad_jwt") });
  expect(await location(post(sameOrigin, standard))).toBe("/sign-in?expired=1&next=%2Fprogress%3Ftab%3D2");
  expect(logged).toHaveBeenLastCalledWith("Session from a sign-in link refused:", "bad_jwt");
});

test.each([["our link", undefined], ["Supabase's standard link", standard]])("signing in by %s ends the account's other sessions, and only then goes on", async (_, body) => {
  expect(await location(post(sameOrigin, body))).toBe("/progress?tab=2");
  expect(signOut.mock.calls).toEqual([[{ scope: "others" }]]);
  // Tried twice. If they stay open, nobody is signed in here.
  signOut.mockReset().mockImplementation(async ({ scope }) => ({ error: scope === "others" ? new AuthApiError("boom", 500, "unexpected_failure") : null }));
  expect(await location(post(sameOrigin, body))).toBe("/sign-in?expired=1&next=%2Fprogress%3Ftab%3D2");
  expect(signOut.mock.calls).toEqual([[{ scope: "others" }], [{ scope: "others" }], [{ scope: "local" }]]);
  expect(logged.mock.calls).toEqual([["Other sessions could not be ended:", "unexpected_failure"]]);
});

test("a link that doesn't sign in ends no session", async () => {
  verifyOtp.mockResolvedValue({ error: new AuthApiError("Token has expired or is invalid", 403, "otp_expired") });
  await post();
  expect(signOut).not.toHaveBeenCalled();
});
