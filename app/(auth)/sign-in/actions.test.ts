import { AuthApiError } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { passwordMark } from "@/lib/chosen-password";
import { evenly } from "@/lib/evenly";
import { signUpIn } from "@/lib/password-path";
import { openSignUp } from "@/lib/sign-up-cookie";
import { sendPasswordLink } from "../forgot-password/actions";
import { signUp } from "../sign-up/actions";
import { sendLink, signIn } from "./actions";

const signInWithOtp = vi.fn();
const signInWithPassword = vi.fn();
const resetPasswordForEmail = vi.fn();
const signOut = vi.fn();
const setSession = vi.fn();
vi.mock("@supabase/supabase-js", async (original) => ({
  ...(await original<typeof import("@supabase/supabase-js")>()),
  createClient: () => ({ auth: { signInWithOtp, signInWithPassword, resetPasswordForEmail, signOut } }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { setSession } }) }));
const jar = { set: vi.fn() };
/** What is left for after the answer. */
let later: (() => Promise<void>)[] = [];
vi.mock("next/server", () => ({ after: (work: () => Promise<void>) => void later.push(work) }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`redirect ${path}`); } }));
// The pace is tested in lib/evenly.test.ts.
vi.mock("@/lib/evenly", () => ({ evenly: vi.fn((work: () => unknown) => work()) }));

const limits = vi.hoisted(() => ({ takeLink: vi.fn(), takePasswordTry: vi.fn(), forgetPasswordTry: vi.fn() }));
const { takeLink, takePasswordTry, forgetPasswordTry } = limits;
vi.mock("@/lib/sign-in-limit", () => limits);
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => jar }));

/** The owner's switch. Most tests here have it on, to keep what it turns off alive. */
const offer = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/sign-in-by-link", () => ({ get SIGN_IN_BY_LINK() { return offer.on; } }));

const email = "learner@example.test";
const send = () => {
  const form = new FormData();
  form.set("email", email);
  return sendLink({ email: "" }, form);
};

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  later = [];
  offer.on = true;
  for (const mock of [signInWithOtp, resetPasswordForEmail, setSession, signOut]) mock.mockReset().mockResolvedValue({ error: null });
  signInWithPassword.mockReset();
  takePasswordTry.mockReset().mockResolvedValue(7);
  forgetPasswordTry.mockReset().mockResolvedValue(undefined);
  jar.set.mockReset();
  vi.mocked(evenly).mockClear();
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "key");
  takeLink.mockReset().mockResolvedValue("ok");
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("SITE_URL", "http://localhost:3100");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_test");
});
afterEach(() => {
  logged.mockRestore();
  vi.unstubAllEnvs();
});

test("what Supabase says about asking too often stays in the log: it says so only for an address with an account", async () => {
  signInWithOtp.mockResolvedValue({ error: new AuthApiError("wait", 429, "over_email_send_rate_limit") });
  await expect(send()).resolves.toEqual({ email, sent: true });
  expect(logged.mock.calls).toEqual([["Sign-in link not sent:", "over_email_send_rate_limit"]]);
});

test("a second link within the wait is not sent, whatever it was for", async () => {
  takeLink.mockResolvedValue("wait");
  const answer = { email, error: expect.stringMatching(/wait one minute before you ask for another link/) };
  for (const ask of [send, create, forgot]) await expect(ask()).resolves.toEqual(answer);
  expect(signInWithOtp).not.toHaveBeenCalled();
  expect(later).toEqual([]);
});

test("another failure is logged by status, without the address", async () => {
  signInWithOtp.mockResolvedValue({ error: new AuthApiError("boom", 500, undefined) });
  await expect(send()).resolves.toMatchObject({ error: expect.stringContaining("try again") });
  expect(logged.mock.calls).toEqual([["Sign-in link not sent:", 500]]);
});

test("past the limit nothing is sent, and the message says what to do", async () => {
  takeLink.mockResolvedValue("too many");
  await expect(send()).resolves.toEqual({ email, error: expect.stringMatching(/Try again in one hour.*may still work/) });
  expect(signInWithOtp).not.toHaveBeenCalled();
});

test("when the limit can't be checked nothing is sent, and the fault is logged by its code only", async () => {
  takeLink.mockRejectedValue(Object.assign(new Error(email), { code: "57014" }));
  await expect(send()).resolves.toMatchObject({ error: expect.stringContaining("try again in a moment") });
  expect(signInWithOtp).not.toHaveBeenCalled();
  expect(logged.mock.calls).toEqual([["Sign-in link not sent:", "57014"]]);
});

const password = "violet-tram-orage-42";
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ email, password, next: "/progress", ...fields })) data.set(name, value);
  return data;
};
const withPassword = (fields = {}) => signIn({ email: "" }, form(fields));
const create = (fields = {}) => signUp({ email: "" }, form(fields));
const forgot = (fields = {}) => sendPasswordLink({ email: "" }, form(fields));
const session = (app_metadata = {}) => ({ data: { user: { email, app_metadata }, session: { access_token: "a", refresh_token: "r", user: { email } } }, error: null });
const chosen = { password_for: passwordMark(email) };
const callbackTo = (next: string) => `http://localhost:3100/auth/callback?next=${encodeURIComponent(next)}`;
const nothingKept = () => expect(JSON.stringify(logged.mock.calls)).not.toMatch(/violet|learner@/);

test("the right password signs in, goes on to next, and doesn't count as a wrong one", async () => {
  signInWithPassword.mockResolvedValue(session(chosen));
  await expect(withPassword()).rejects.toThrow("redirect /progress");
  expect(signInWithPassword.mock.calls).toEqual([[{ email, password }]]);
  expect(setSession).toHaveBeenCalledWith(expect.objectContaining({ access_token: "a", refresh_token: "r" }));
  expect(forgetPasswordTry.mock.calls).toEqual([[7]]);
  await expect(withPassword({ next: "https://evil.example" })).rejects.toThrow("redirect /today");
});

test("a wrong password, an address without an account and one that was never confirmed get the same answer, at an even pace", async () => {
  const answers = [];
  for (const code of ["invalid_credentials", "email_not_confirmed"]) {
    signInWithPassword.mockResolvedValue({ data: {}, error: new AuthApiError("no", 400, code) });
    answers.push(await withPassword());
  }
  // Nor does a password that was not chosen here open an account, should the database ever keep one.
  signInWithPassword.mockResolvedValue(session({ password_for: passwordMark("other@example.test") }));
  answers.push(await withPassword());
  expect(signOut).toHaveBeenCalledOnce();
  expect(answers[0]).toEqual({ email, error: expect.stringMatching(/not right.*No password yet.*Forgot your password/), field: "password" });
  for (const answer of answers) expect(answer).toEqual(answers[0]);
  expect(vi.mocked(evenly)).toHaveBeenCalledTimes(3);
  expect(setSession).not.toHaveBeenCalled();
  nothingKept();
});

test("after too many wrong passwords none is checked, and the link still works", async () => {
  takePasswordTry.mockResolvedValue(null);
  const answer = await withPassword();
  expect(answer).toEqual({ email, error: expect.stringMatching(/Too many wrong passwords.*Forgot your password/) });
  expect(signInWithPassword).not.toHaveBeenCalled();
  await expect(withPassword({ way: "link", password: "" })).resolves.toEqual({ email, sent: true });
});

test("with sign-in links turned off none can be asked for, past the page either, while sign-up and a forgotten password still mail theirs", async () => {
  offer.on = false;
  const refusal = { email, error: expect.stringContaining("We don’t send sign-in links now. Press “Forgot your password?”") };
  for (const ask of [send, () => withPassword({ way: "link", password: "" }), () => withPassword({ way: "link" })]) await expect(ask()).resolves.toEqual(refusal);
  for (const call of [takeLink, signInWithOtp, signInWithPassword, jar.set]) expect(call).not.toHaveBeenCalled();
  await expect(create()).resolves.toEqual({ email, sent: true });
  expect(signInWithOtp).toHaveBeenCalledOnce();
  await expect(forgot()).resolves.toEqual({ email, sent: true });
  await later[0]();
  expect(resetPasswordForEmail).toHaveBeenCalledOnce();
});

test("when Supabase can't check the password it doesn't count as wrong, and only the code is logged", async () => {
  signInWithPassword.mockResolvedValue({ data: {}, error: new AuthApiError(`boom ${email}`, 500, "unexpected_failure") });
  await expect(withPassword()).resolves.toEqual({ email, error: expect.stringContaining("try again in a moment") });
  expect(forgetPasswordTry.mock.calls).toEqual([[7]]);
  expect(logged.mock.calls).toEqual([["Password not checked:", "unexpected_failure"]]);
});

test("an empty password and a bad address are told at their field, and never checked", async () => {
  await expect(withPassword({ password: "" })).resolves.toMatchObject({ field: "password" });
  await expect(withPassword({ email: "learner" })).resolves.toMatchObject({ field: "email" });
  expect(takePasswordTry).not.toHaveBeenCalled();
});

test("signing up mails a link and leaves the password sealed in this browser; Supabase gets none", async () => {
  await expect(create()).resolves.toEqual({ email, sent: true });
  const link = new URL(signInWithOtp.mock.calls[0][0].options.emailRedirectTo);
  const { id } = signUpIn(link.searchParams.get("next")!)!;
  expect(signInWithOtp.mock.calls).toEqual([[{ email, options: { emailRedirectTo: callbackTo(`/account/password?next=%2Fprogress&sign-up=${id}`) } }]]);
  const [name, value, options] = jar.set.mock.calls.at(-1)!;
  expect([name, options.httpOnly, options.path]).toEqual(["sign-up", true, "/auth/confirm"]);
  expect(openSignUp(value, email, id)).toBe(password);
  expect(value).not.toContain("violet");
  expect(vi.mocked(evenly)).toHaveBeenCalledOnce();
});

test("an address longer than any real one is refused by every form before anything else, and not sent back whole", async () => {
  const long = `${"1".repeat(250)}@example.test`;
  const start = performance.now();
  for (const ask of [withPassword, create, forgot]) {
    for (const email of [long, `${"1".repeat(400_000)}a@example.test`, `${" ".repeat(400_000)}a@example.test`]) {
      const answer = await ask({ email });
      expect(answer).toMatchObject({ field: "email" });
      expect(answer.email.length).toBeLessThanOrEqual(254);
    }
  }
  expect(performance.now() - start).toBeLessThan(500);
  for (const call of [takeLink, takePasswordTry]) expect(call).not.toHaveBeenCalled();
});

test("a password that is refused is never sent back, and no link is mailed", async () => {
  for (const bad of ["short", "password123", email]) {
    const answer = await create({ password: bad });
    expect(answer).toEqual({ email, error: expect.any(String), field: "password" });
    expect({ ...answer, email: "" }).not.toMatchObject({ error: expect.stringContaining(bad) });
  }
  expect(signInWithOtp).not.toHaveBeenCalled();
  expect(jar.set).not.toHaveBeenCalled();
});

const takenBack = [["sign-up", "", expect.objectContaining({ path: "/auth/confirm", maxAge: 0 })]];

test("when no new link goes out, the password of the first sign-up still waits for its own link, and the page says so", async () => {
  takeLink.mockResolvedValue("wait");
  await expect(create()).resolves.toEqual({ email, error: expect.stringMatching(/wait one minute.*that link sets the password you typed then/) });
  takeLink.mockResolvedValue("too many");
  await expect(create()).resolves.toEqual({ email, error: expect.stringMatching(/Too many links.*that link sets the password you typed then/) });
  takeLink.mockResolvedValue("ok");
  signInWithOtp.mockResolvedValue({ error: new AuthApiError("boom", 500, "unexpected_failure") });
  await expect(create()).resolves.toMatchObject({ error: expect.stringContaining("try again in a moment") });
  expect(jar.set).not.toHaveBeenCalled();
});

test("links for a forgotten password are counted apart from those that sign in", async () => {
  await forgot();
  await create();
  await send();
  expect(takeLink.mock.calls.map(([, kind]) => kind)).toEqual(["password", "sign-in", "sign-in"]);
});

test.each([["a plain link", () => send()], ["a link for a forgotten password", () => forgot()]])("asking for %s takes back a password that still waits in this browser", async (_, ask) => {
  await expect(ask()).resolves.toEqual({ email, sent: true });
  expect(jar.set.mock.calls).toEqual(takenBack);
});

test("a forgotten password: the answer comes before Supabase is asked, so nothing tells whether there is an account", async () => {
  resetPasswordForEmail.mockResolvedValue({ error: new AuthApiError("wait", 429, "over_email_send_rate_limit") });
  await expect(forgot()).resolves.toEqual({ email, sent: true });
  expect(resetPasswordForEmail).not.toHaveBeenCalled();
  expect(later).toHaveLength(1);
  await later[0]();
  expect(resetPasswordForEmail.mock.calls).toEqual([[email, { redirectTo: callbackTo("/account/password?next=%2Fprogress") }]]);
  expect(logged.mock.calls).toEqual([["Sign-in link not sent:", "over_email_send_rate_limit"]]);
});

test("links for a forgotten password share the limit of the others", async () => {
  takeLink.mockResolvedValue("too many");
  await expect(forgot()).resolves.toEqual({ email, error: expect.stringMatching(/Too many links were requested.*try a sign-in link instead/) });
  expect(later).toEqual([]);
  // No new link goes out, so a password that waits for an earlier one still waits.
  expect(jar.set).not.toHaveBeenCalled();
  await expect(forgot({ email: "learner" })).resolves.toMatchObject({ field: "email" });
});
