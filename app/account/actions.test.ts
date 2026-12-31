import { beforeEach, expect, test, vi } from "vitest";
import { deleteMyAccount, saveMySettings } from "./actions";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(), getSettings: vi.fn(), saveSettings: vi.fn(), deleteAccount: vi.fn(), signOut: vi.fn(), setCookie: vi.fn(), deleteCookie: vi.fn(), isStaff: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/admin/staff", () => ({ isStaff: mocks.isStaff }));
vi.mock("@/lib/account/service", () => ({
  getSettings: mocks.getSettings, saveSettings: mocks.saveSettings, deleteAccount: mocks.deleteAccount,
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { signOut: mocks.signOut } }) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ set: mocks.setCookie, delete: mocks.deleteCookie }) }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries({ learner: "user-1", today: day(0), ...fields })) data.set(name, value);
  return data;
}
const save = (fields: Record<string, string>) => saveMySettings({ testDate: "", dailyMinutes: "", extraTime: "" }, form(fields));
const remove = (fields: Record<string, string>) => deleteMyAccount({}, form(fields));

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.restoreAllMocks();
  mocks.requireUser.mockReset().mockResolvedValue({ id: "user-1", email: "ann@example.test" });
  mocks.getSettings.mockReset().mockResolvedValue({ testDate: null, dailyMinutes: null });
  mocks.saveSettings.mockReset();
  mocks.deleteAccount.mockReset();
  mocks.setCookie.mockReset();
  mocks.deleteCookie.mockReset();
  mocks.isStaff.mockReset().mockResolvedValue(false);
  mocks.signOut.mockReset().mockResolvedValue({ error: null });
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});

test("an exam date and daily minutes are saved for the signed-in learner", async () => {
  expect(await save({ testDate: day(60), dailyMinutes: "45", extraTime: "25" })).toEqual({ testDate: day(60), dailyMinutes: "45", extraTime: "25", saved: true });
  expect(mocks.saveSettings.mock.calls).toEqual([["user-1", { testDate: day(60), dailyMinutes: 45, extraTime: 25 }]]);
});

test("all may be left empty", async () => {
  expect(await save({ testDate: "" })).toMatchObject({ saved: true });
  expect(mocks.saveSettings).toHaveBeenCalledWith("user-1", { testDate: null, dailyMinutes: null, extraTime: null });
});

test("today counts as the learner's own day; a date before it is refused, and what was typed stays", async () => {
  expect(await save({ testDate: day(-1), today: day(-1) })).toMatchObject({ saved: true });
  mocks.saveSettings.mockClear();
  const refused = await save({ testDate: day(-1), dailyMinutes: "30" });
  expect(refused).toEqual({ testDate: day(-1), dailyMinutes: "30", extraTime: "", dateError: "This day has already passed. Choose your next exam date, or leave it empty." });
  // A page whose clock is wrong doesn't decide what is past.
  expect(await save({ testDate: day(-9), today: day(-9) })).toHaveProperty("dateError");
  expect(await save({ testDate: day(-9), today: "x" })).toHaveProperty("dateError");
  expect(mocks.saveSettings).not.toHaveBeenCalled();
});

test("an exam date that has passed since doesn't stop the learner from changing the minutes", async () => {
  mocks.getSettings.mockResolvedValue({ testDate: "2026-01-15", dailyMinutes: null });
  expect(await save({ testDate: "2026-01-15", dailyMinutes: "15" })).toMatchObject({ saved: true });
});

test.each([
  ["2026-02-30", "dateError"], ["tomorrow", "dateError"], ["20277-01-01", "dateError"], [day(4 * 366), "dateError"],
])("the date %s is not taken", async (testDate, error) => {
  expect(await save({ testDate })).toHaveProperty(error);
  expect(mocks.saveSettings).not.toHaveBeenCalled();
});

test("minutes other than the four on the page are not taken", async () => {
  for (const dailyMinutes of ["20", "-15", "abc", "15.5"]) expect(await save({ dailyMinutes })).toHaveProperty("error");
  expect(mocks.saveSettings).not.toHaveBeenCalled();
});

test("extra time other than the two on the page is not taken", async () => {
  for (const extraTime of ["10", "100", "-25", "x"]) expect(await save({ extraTime })).toHaveProperty("error");
  expect(mocks.saveSettings).not.toHaveBeenCalled();
});

test("a fault keeps what was typed and is logged by its code only", async () => {
  mocks.saveSettings.mockRejectedValue(Object.assign(new Error("ann@example.test"), { code: "57014" }));
  expect(await save({ testDate: day(60) })).toMatchObject({ testDate: day(60), error: expect.stringContaining("our side") });
  expect(logged.mock.calls).toEqual([["Settings not saved:", "57014"]]);
});

test("a page made for another account changes and deletes nothing", async () => {
  expect(await save({ learner: "user-2" })).toHaveProperty("error");
  expect(await remove({ learner: "user-2", word: "delete" })).toHaveProperty("error");
  expect(mocks.saveSettings).not.toHaveBeenCalled();
  expect(mocks.deleteAccount).not.toHaveBeenCalled();
});

test("an account is deleted only with the word typed, then signed out", async () => {
  for (const word of ["", "yes", "delete it"]) expect(await remove({ word })).toHaveProperty("wordError");
  expect(mocks.deleteAccount).not.toHaveBeenCalled();
  await expect(remove({ word: " Delete " })).rejects.toThrow("redirect /account/deleted");
  expect(mocks.deleteAccount.mock.calls).toEqual([["user-1"]]);
  expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
  // Nothing tells a learner of the staff pages.
  expect(mocks.deleteCookie).not.toHaveBeenCalled();
  // Tells the next page, and only that one, whose work to take off the device.
  expect(mocks.setCookie.mock.calls).toEqual([["deleted-account", "user-1", { path: "/account/deleted", maxAge: 300, sameSite: "lax", secure: false }]]);
});

test("what staff searched for goes with their account; who they are is asked before it is deleted", async () => {
  mocks.isStaff.mockResolvedValue(true);
  await expect(remove({ word: "delete" })).rejects.toThrow("redirect /account/deleted");
  expect(mocks.isStaff.mock.invocationCallOrder[0]).toBeLessThan(mocks.deleteAccount.mock.invocationCallOrder[0]);
  expect(mocks.deleteCookie.mock.calls).toEqual([[{ name: "admin-search", path: "/admin/learners" }]]);
});

test("when nobody can say who is staff, the account is still deleted", async () => {
  mocks.isStaff.mockRejectedValue(Object.assign(new Error("ann@example.test"), { code: "57014" }));
  await expect(remove({ word: "delete" })).rejects.toThrow("redirect /account/deleted");
  expect(mocks.deleteAccount).toHaveBeenCalledOnce();
  expect(mocks.signOut).toHaveBeenCalledOnce();
  expect(mocks.deleteCookie).not.toHaveBeenCalled();
  expect(logged.mock.calls).toEqual([["Couldn't check who is staff:", "57014"]]);
});

test("when deleting fails the learner stays signed in and is told", async () => {
  mocks.deleteAccount.mockRejectedValue(Object.assign(new Error("ann@example.test"), { code: "unexpected_failure" }));
  expect(await remove({ word: "delete" })).toEqual({ error: expect.stringContaining("couldn’t delete") });
  expect(mocks.signOut).not.toHaveBeenCalled();
  expect(mocks.setCookie).not.toHaveBeenCalled();
  expect(logged.mock.calls).toEqual([["Account not deleted:", "unexpected_failure"]]);
});

test("nobody signed out changes anything", async () => {
  mocks.requireUser.mockRejectedValue(new Error("redirect /sign-in"));
  await expect(save({})).rejects.toThrow("redirect /sign-in");
  await expect(remove({ word: "delete" })).rejects.toThrow("redirect /sign-in");
  expect(mocks.deleteAccount).not.toHaveBeenCalled();
});
