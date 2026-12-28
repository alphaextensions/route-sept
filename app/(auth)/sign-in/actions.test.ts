import { AuthApiError } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { sendLink } from "./actions";

const signInWithOtp = vi.fn();
vi.mock("@supabase/supabase-js", async (original) => ({
  ...(await original<typeof import("@supabase/supabase-js")>()),
  createClient: () => ({ auth: { signInWithOtp } }),
}));

const email = "learner@example.test";
const send = () => {
  const form = new FormData();
  form.set("email", email);
  return sendLink({ email: "" }, form);
};

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("SITE_URL", "http://localhost:3100");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_test");
});
afterEach(() => {
  logged.mockRestore();
  vi.unstubAllEnvs();
});

test("asking too often gets a plain message", async () => {
  signInWithOtp.mockResolvedValue({ error: new AuthApiError("wait", 429, "over_email_send_rate_limit") });
  await expect(send()).resolves.toEqual({
    email,
    error: "Too many links have been requested. Please wait a few minutes, then try again.",
  });
  expect(logged.mock.calls).toEqual([["Sign-in link not sent:", "over_email_send_rate_limit"]]);
});

test("another failure is logged by status, without the address", async () => {
  signInWithOtp.mockResolvedValue({ error: new AuthApiError("boom", 500, undefined) });
  await expect(send()).resolves.toMatchObject({ error: expect.stringContaining("try again") });
  expect(logged.mock.calls).toEqual([["Sign-in link not sent:", 500]]);
});
