import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { passwordMark } from "@/lib/chosen-password";
import { choosePassword, mailMeALink } from "./actions";

const mocks = vi.hoisted(() => ({
  user: vi.fn(), getSession: vi.fn(), signInWithPassword: vi.fn(), signOut: vi.fn(), updateUserById: vi.fn(), signOutOthers: vi.fn(), check: vi.fn(), mailPasswordLink: vi.fn(), take: vi.fn(), forget: vi.fn(), rpc: vi.fn(), dropNote: vi.fn(), cookie: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireUser: mocks.user, verifiedUser: mocks.user }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getSession: mocks.getSession, signInWithPassword: mocks.signInWithPassword, signOut: mocks.signOut } }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: mocks.rpc, from: () => ({ delete: () => ({ eq: (...user: unknown[]) => ({ eq: (...leave: unknown[]) => ({ select: () => mocks.dropNote(...user, ...leave) }) }) }) }), auth: { admin: { updateUserById: mocks.updateUserById, signOut: mocks.signOutOthers } } }) }));
vi.mock("@supabase/supabase-js", async (original) => ({ ...(await original<typeof import("@supabase/supabase-js")>()), createClient: () => ({ auth: { signInWithPassword: mocks.check } }) }));
vi.mock("@/lib/sign-in-limit", () => ({ takePasswordTry: mocks.take, forgetPasswordTry: mocks.forget }));
vi.mock("@/lib/emailed-link", () => ({ mailPasswordLink: mocks.mailPasswordLink }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ set: mocks.cookie }) }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`redirect ${path}`); } }));

const [email, password, current] = ["a@example.test", "violet-tram-orage-42", "older-tram-orage-41"];
const has = { password_for: passwordMark(email) };
const openedBy = (method: string, minutesAgo: number) => {
  const claims = { amr: [{ method, timestamp: Math.floor(Date.now() / 1000) - minutesAgo * 60 }] };
  mocks.getSession.mockResolvedValue({ data: { session: { access_token: `a.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.c` } } });
};
const choose = (fields: Record<string, string> = {}) => {
  const form = new FormData();
  for (const [name, value] of Object.entries({ learner: "u1", password, ...fields })) form.set(name, value);
  return choosePassword({}, form);
};
const saved = [["u1", { password, app_metadata: { password_leave: "leave" } }]];

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.user.mockResolvedValue({ id: "u1", email, app_metadata: has });
  mocks.updateUserById.mockResolvedValue({ error: null });
  mocks.dropNote.mockResolvedValue({ data: [{ used: true }], error: null });
  mocks.rpc.mockResolvedValue({ data: "leave", error: null });
  mocks.signOutOthers.mockResolvedValue({ error: null });
  mocks.signInWithPassword.mockResolvedValue({ data: { session: { access_token: "new" } }, error: null });
  mocks.check.mockResolvedValue({ data: { user: { email, app_metadata: has }, session: {} }, error: null });
  mocks.take.mockResolvedValue(1);
  mocks.forget.mockResolvedValue(undefined);
  openedBy("password", 1);
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
  for (const name of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"]) vi.stubEnv(name, "http://x");
});
afterEach(() => {
  logged.mockRestore();
  vi.unstubAllEnvs();
});

test("with the current password the new one is saved, and every other session ends", async () => {
  await expect(choose({ current })).rejects.toThrow("redirect /account?password=saved#sign-in");
  expect(mocks.check.mock.calls).toEqual([[{ email, password: current }]]);
  expect(mocks.rpc.mock.calls).toEqual([["note_password", { p_user: "u1" }]]);
  expect(mocks.updateUserById.mock.calls).toEqual(saved);
  expect(mocks.signOutOthers.mock.calls).toEqual([["new", "others"]]);
  expect(mocks.forget).toHaveBeenCalledOnce();
});

test("a wrong current password, or none, changes nothing, and wrong ones are counted", async () => {
  await expect(choose()).resolves.toMatchObject({ field: "current" });
  expect(mocks.take).not.toHaveBeenCalled();
  mocks.check.mockResolvedValue({ data: {}, error: new AuthApiError("no", 400, "invalid_credentials") });
  await expect(choose({ current: "nope" })).resolves.toEqual({ error: expect.stringContaining("That is not your current password."), field: "current" });
  expect(mocks.forget).not.toHaveBeenCalled();
  mocks.take.mockResolvedValue(null);
  await expect(choose({ current })).resolves.toMatchObject({ error: expect.stringContaining("Too many wrong passwords") });
  expect(mocks.updateUserById).not.toHaveBeenCalled();
});

test("just after an emailed link the current one isn't asked for, and it goes on to next", async () => {
  openedBy("otp", 29);
  await expect(choose({ next: "/progress" })).rejects.toThrow("redirect /progress");
  expect(mocks.check).not.toHaveBeenCalled();
  expect(mocks.updateUserById.mock.calls).toEqual(saved);
  await expect(choose({ next: "https://evil.example" })).rejects.toThrow("redirect /today");
});

test("half an hour later the link isn't enough: a device left signed in can't take the account", async () => {
  openedBy("otp", 31);
  await expect(choose()).resolves.toMatchObject({ field: "current" });
  mocks.user.mockResolvedValue({ id: "u1", email, app_metadata: {} });
  await expect(choose({ current })).resolves.toMatchObject({ error: expect.stringContaining("ask for a new one") });
  expect(mocks.updateUserById).not.toHaveBeenCalled();
});

test("a password that can't be used is refused before the current one is looked at", async () => {
  await expect(choose({ current, password: "password123" })).resolves.toMatchObject({ field: "password" });
  expect(mocks.take).not.toHaveBeenCalled();
});

test("one that Supabase knows from a leak is refused; the old one stays", async () => {
  mocks.updateUserById.mockResolvedValueOnce({ error: new AuthApiError("leaked", 422, "weak_password") });
  await expect(choose({ current })).resolves.toEqual({ error: expect.stringContaining("stolen from another website"), field: "password" });
  expect(mocks.updateUserById.mock.calls).toEqual(saved);
  // Nothing else may use the leave that was given for it.
  expect(mocks.dropNote.mock.calls).toEqual([["user_id", "u1", "leave", "leave"]]);
});

test("another account in the meantime, or a fault, is told without the password in the log", async () => {
  await expect(choose({ learner: "u2", current })).resolves.toMatchObject({ error: expect.stringContaining("Another account") });
  mocks.updateUserById.mockResolvedValue({ error: new AuthApiError(password, 500, "unexpected_failure") });
  mocks.dropNote.mockResolvedValue({ data: [{ used: false }], error: null });
  await expect(choose({ current })).resolves.toMatchObject({ error: expect.stringContaining("not changed") });
  expect(logged.mock.calls).toEqual([["Password not changed:", "unexpected_failure"]]);
});

test("a learner asks for a link to their own address only", async () => {
  mocks.mailPasswordLink.mockResolvedValue(null);
  const form = new FormData();
  form.set("learner", "u1");
  form.set("email", "other@example.test");
  await expect(mailMeALink({}, form)).resolves.toEqual({ sent: true });
  expect(mocks.mailPasswordLink.mock.calls).toEqual([[email, null]]);
  // One that waits from an unfinished sign-up is not what this link is for.
  expect(mocks.cookie.mock.calls).toEqual([["sign-up", "", expect.objectContaining({ maxAge: 0 })]]);
  // Without a new link, the earlier one is still the way on.
  mocks.cookie.mockClear();
  mocks.mailPasswordLink.mockResolvedValue("Please wait");
  await expect(mailMeALink({}, form)).resolves.toEqual({ error: "Please wait" });
  expect(mocks.cookie).not.toHaveBeenCalled();
  form.set("learner", "u2");
  await expect(mailMeALink({}, form)).resolves.toMatchObject({ error: expect.stringContaining("Another account") });
});

/** What `choose` comes to, without waiting for the pauses between its tries. */
const inNoTime = async (fields: Record<string, string>) => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  const answer = choose(fields).catch((error: Error) => error.message);
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  return answer;
};
const refused = new AuthApiError("no", 400, "invalid_credentials");
const unknown = [["a limit", new AuthApiError("no", 429, "over_request_rate_limit")], ["a network fault", new AuthRetryableFetchError("fetch failed", 0)], ["a fault of Supabase", new AuthApiError("no", 500, "unexpected_failure")]] as const;

/** What the database says about the leave that was given for our write: it was used, it was not, or another has taken its place. */
const [used, unused, replaced] = [{ data: [{ used: true }], error: null }, { data: [{ used: false }], error: null }, { data: [], error: null }];

test("whatever goes wrong, no working password is ever taken away", async () => {
  const errors = [null, refused, new AuthApiError("leaked", 422, "weak_password"), ...unknown.map(([, error]) => error)];
  const answers = [used, unused, replaced, { data: null, error: { code: "57014" } }];
  for (const write of errors) for (const signIn of errors) for (const answer of answers) {
    mocks.updateUserById.mockClear().mockResolvedValue({ error: write });
    mocks.signInWithPassword.mockResolvedValue(signIn ? { data: {}, error: signIn } : { data: { session: { access_token: "new" } }, error: null });
    mocks.dropNote.mockResolvedValue(answer);
    await inNoTime({ current });
    expect(mocks.updateUserById.mock.calls).toEqual(saved);
  }
});

test.each([["it was refused", { error: new AuthApiError("no", 500, "unexpected_failure") }], ["it came too late", { error: null }]])("when the database says that the password was not written (%s), the page says so at once", async (_, write) => {
  mocks.updateUserById.mockResolvedValue(write);
  mocks.dropNote.mockResolvedValue(unused);
  await expect(choose({ current })).resolves.toEqual({ error: expect.stringContaining("Your password was not changed.") });
  expect(mocks.signInWithPassword).not.toHaveBeenCalled();
});

test("a leaked password is refused as such, also when its leave can't be taken back", async () => {
  mocks.updateUserById.mockResolvedValue({ error: new AuthApiError("leaked", 422, "weak_password") });
  mocks.dropNote.mockResolvedValue({ data: null, error: { code: "57014" } });
  await expect(choose({ current })).resolves.toEqual({ error: expect.stringContaining("stolen from another website"), field: "password" });
  expect(mocks.updateUserById.mock.calls).toEqual(saved);
});

test("when Supabase is slow as well, it isn't asked for ever", async () => {
  const start = Date.now();
  let late = 0;
  vi.spyOn(Date, "now").mockImplementation(() => start + late);
  mocks.signInWithPassword.mockImplementation(async () => ((late += 5_000), { data: {}, error: new AuthRetryableFetchError("timeout", 0) }));
  await expect(inNoTime({ current })).resolves.toContain("redirect /sign-in?saved=1");
  expect(mocks.signInWithPassword).toHaveBeenCalledTimes(2);
  vi.mocked(Date.now).mockRestore();
});

test.each(unknown)("when %s keeps the new password from signing in, it stays, nothing else ends, and the page says so", async (_, error) => {
  mocks.signInWithPassword.mockResolvedValue({ data: {}, error });
  await expect(inNoTime({ current, next: "/progress" })).resolves.toBe("redirect /sign-in?saved=1&next=%2Fprogress");
  await expect(inNoTime({ current })).resolves.toBe("redirect /sign-in?saved=1&next=%2Faccount");
  expect(mocks.signInWithPassword).toHaveBeenCalledTimes(8);
  expect(mocks.updateUserById.mock.calls).toEqual([...saved, ...saved]);
  expect(mocks.signOutOthers).not.toHaveBeenCalled();
  // Its own session ended with the write, so only its cookie is left to go.
  expect(mocks.signOut.mock.calls).toEqual([[{ scope: "local" }], [{ scope: "local" }]]);
});

test.each(unknown)("after %s the sign-in is tried again, and goes on as ever", async (_, error) => {
  mocks.signInWithPassword.mockResolvedValueOnce({ data: {}, error });
  await expect(inNoTime({ current })).resolves.toBe("redirect /account?password=saved#sign-in");
  expect(mocks.updateUserById.mock.calls).toEqual(saved);
});

test("when the answer to the write is lost, the database tells whether it was written, without Supabase", async () => {
  const lost = { error: new AuthRetryableFetchError("fetch failed", 0) };
  mocks.updateUserById.mockResolvedValue(lost);
  await expect(inNoTime({ current })).resolves.toBe("redirect /account?password=saved#sign-in");
  mocks.signInWithPassword.mockResolvedValue({ data: {}, error: unknown[1][1] });
  await expect(inNoTime({ current })).resolves.toContain("redirect /sign-in?saved=1");
  // Neither answers: nothing is promised.
  mocks.dropNote.mockResolvedValue({ data: null, error: { code: "" } });
  await expect(inNoTime({ current })).resolves.toEqual({ error: expect.stringContaining("Something went wrong") });
});

test("when only ending the other sessions can't be confirmed, the password is saved, and the page says that", async () => {
  mocks.signOutOthers.mockResolvedValue({ error: unknown[1][1] });
  await expect(choose({ current })).rejects.toThrow("redirect /sign-in?saved=1&next=%2Faccount");
});
