import { AuthApiError } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { sendLink } from "./actions";

const signInWithOtp = vi.fn();
vi.mock("@supabase/supabase-js", async (original) => ({
  ...(await original<typeof import("@supabase/supabase-js")>()),
  createClient: () => ({ auth: { signInWithOtp } }),
}));

const { mayAskForLink, countAsRefused } = vi.hoisted(() => ({ mayAskForLink: vi.fn(), countAsRefused: vi.fn() }));
vi.mock("@/lib/sign-in-limit", () => ({ mayAskForLink, countAsRefused }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const email = "learner@example.test";
const send = () => {
  const form = new FormData();
  form.set("email", email);
  return sendLink({ email: "" }, form);
};

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  signInWithOtp.mockReset();
  mayAskForLink.mockReset().mockResolvedValue(true);
  countAsRefused.mockReset().mockResolvedValue(undefined);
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
  // It wasn't sent, so what was counted, by the same visitor at the same moment, counts as refused.
  expect(countAsRefused.mock.calls).toEqual([mayAskForLink.mock.calls[0]]);
});

test("another failure is logged by status, without the address", async () => {
  signInWithOtp.mockResolvedValue({ error: new AuthApiError("boom", 500, undefined) });
  await expect(send()).resolves.toMatchObject({ error: expect.stringContaining("try again") });
  expect(logged.mock.calls).toEqual([["Sign-in link not sent:", 500]]);
});

test("past the limit nothing is sent, and the message says what to do", async () => {
  mayAskForLink.mockResolvedValue(false);
  await expect(send()).resolves.toEqual({ email, error: expect.stringMatching(/newest link in your inbox.*try again in an hour/) });
  expect(signInWithOtp).not.toHaveBeenCalled();
});

test("when the limit can't be checked nothing is sent, and the fault is logged by its code only", async () => {
  mayAskForLink.mockRejectedValue(Object.assign(new Error(email), { code: "57014" }));
  await expect(send()).resolves.toMatchObject({ error: expect.stringContaining("try again in a moment") });
  expect(signInWithOtp).not.toHaveBeenCalled();
  expect(logged.mock.calls).toEqual([["Sign-in link not sent:", "57014"]]);
});

test("a link that was sent stays counted", async () => {
  signInWithOtp.mockResolvedValue({ error: null });
  await expect(send()).resolves.toEqual({ email, sent: true });
  expect(countAsRefused).not.toHaveBeenCalled();
});
