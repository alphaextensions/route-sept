import { beforeEach, expect, test, vi } from "vitest";
import { signOut } from "./actions";

const mocks = vi.hoisted(() => ({ verifiedUser: vi.fn(), isStaff: vi.fn(), signOut: vi.fn(), deleteCookie: vi.fn() }));
vi.mock("@/lib/auth", () => ({ verifiedUser: mocks.verifiedUser, requireUser: vi.fn() }));
vi.mock("@/lib/admin/staff", () => ({ isStaff: mocks.isStaff }));
vi.mock("@/lib/attempts/service", () => ({ scoreExpired: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { signOut: mocks.signOut } }) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ delete: mocks.deleteCookie }) }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.restoreAllMocks();
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.signOut.mockResolvedValue({ error: null });
  mocks.verifiedUser.mockResolvedValue({ id: "user-1" });
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});

test("signing out as staff forgets their search; who they are is asked before the session ends", async () => {
  mocks.isStaff.mockResolvedValue(true);
  await expect(signOut()).rejects.toThrow("redirect /sign-in");
  expect(mocks.isStaff).toHaveBeenCalledWith("user-1");
  expect(mocks.isStaff.mock.invocationCallOrder[0]).toBeLessThan(mocks.signOut.mock.invocationCallOrder[0]);
  expect(mocks.deleteCookie.mock.calls).toEqual([[{ name: "admin-search", path: "/admin/learners" }]]);
});

test("a learner, or nobody, signs out without a word of the staff pages", async () => {
  mocks.isStaff.mockResolvedValue(false);
  await expect(signOut()).rejects.toThrow("redirect /sign-in");
  mocks.verifiedUser.mockResolvedValue(null);
  await expect(signOut()).rejects.toThrow("redirect /sign-in");
  expect(mocks.signOut).toHaveBeenCalledTimes(2);
  expect(mocks.deleteCookie).not.toHaveBeenCalled();
});

test("when nobody can say who is staff, signing out still works", async () => {
  const fault = Object.assign(new Error("ann@example.test"), { code: "57014" });
  mocks.isStaff.mockRejectedValue(fault);
  await expect(signOut()).rejects.toThrow("redirect /sign-in");
  mocks.verifiedUser.mockRejectedValue(fault);
  await expect(signOut()).rejects.toThrow("redirect /sign-in");
  expect(mocks.signOut.mock.calls).toEqual([[{ scope: "local" }], [{ scope: "local" }]]);
  expect(mocks.deleteCookie).not.toHaveBeenCalled();
  expect(logged.mock.calls).toEqual(Array(2).fill(["Couldn't check who is staff:", "57014"]));
});
