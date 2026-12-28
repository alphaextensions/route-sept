import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { POST } from "./route";

const verifyOtp = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { verifyOtp } }) }));

const from = "http://localhost:3100/auth/callback?next=%2Fprogress%3Ftab%3D2";
const post = (headers: Record<string, string> = { "sec-fetch-site": "same-origin" }) =>
  POST(
    new Request("http://localhost:3100/auth/confirm", {
      method: "POST",
      headers,
      body: new URLSearchParams({ token_hash: "secret-token", from }),
    }),
  );
const location = async (response: Promise<Response>) => (await response).headers.get("location");

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  verifyOtp.mockReset().mockResolvedValue({ error: null });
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

test.each([
  { "sec-fetch-site": "cross-site" },
  { "sec-fetch-site": "same-site" },
  { "sec-fetch-site": "cross-site", origin: "http://localhost:3100" },
  { origin: "https://evil.example" },
  { origin: "null" },
  {},
] as Record<string, string>[])("does not verify a post from elsewhere %j", async (headers) => {
  expect(await location(post(headers))).toBe("/sign-in");
  expect(verifyOtp).not.toHaveBeenCalled();
});

test("accepts an older browser that names this site as origin", async () => {
  expect(await location(post({ origin: "http://localhost:3100" }))).toBe("/progress?tab=2");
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
