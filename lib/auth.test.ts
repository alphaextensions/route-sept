import { AuthApiError, AuthRetryableFetchError, AuthSessionMissingError, AuthUnknownError } from "@supabase/supabase-js";
import { beforeEach, expect, test, vi } from "vitest";
import { apiUser, requireUser } from "./auth";

const getUser = vi.fn();
vi.mock("./supabase/server", () => ({ createClient: async () => ({ auth: { getUser } }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-pathname": "/progress?tab=2" }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));

beforeEach(() => getUser.mockReset());
const answers = (error: unknown) => getUser.mockResolvedValue({ data: { user: null }, error });

test.each([
  ["no session", new AuthSessionMissingError()],
  ["a rejected token", new AuthApiError("invalid JWT", 403, "bad_jwt")],
  ["a deleted user", new AuthApiError("User not found", 404, "user_not_found")],
])("%s means signed out", async (_, error) => {
  answers(error);
  await expect(apiUser()).resolves.toBeNull();
  await expect(requireUser()).rejects.toThrow("redirect:/sign-in?next=%2Fprogress%3Ftab%3D2");
});

test.each([
  ["a network failure", new AuthRetryableFetchError("fetch failed", 0), 0],
  ["a server error", new AuthApiError("boom", 500, "unexpected_failure"), "unexpected_failure"],
  ["a gateway error", new AuthRetryableFetchError("bad gateway", 502), 502],
  ["a rate limit", new AuthApiError("slow down", 429, "over_request_rate_limit"), "over_request_rate_limit"],
  ["an unreadable answer", new AuthUnknownError("not JSON", null), "AuthUnknownError"],
])("%s is an error, not signed out", async (_, error, code) => {
  answers(error);
  await expect(apiUser()).rejects.toMatchObject({ message: "Couldn't check who is signed in", code });
  await expect(requireUser()).rejects.toThrow("Couldn't check who is signed in");
});

test("a confirmed user is returned", async () => {
  getUser.mockResolvedValue({ data: { user: { id: "u1", email: "a@example.test" } }, error: null });
  await expect(requireUser()).resolves.toEqual({ id: "u1", email: "a@example.test" });
  await expect(apiUser()).resolves.toEqual({ id: "u1" });
});
