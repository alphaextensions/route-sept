import { AuthApiError, AuthSessionMissingError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { passwordMark } from "@/lib/chosen-password";
import { markOf } from "@/lib/first-sign-in";
import { sealSignUp } from "@/lib/sign-up-cookie";
import { POST } from "./route";

const verifyOtp = vi.fn();
const setSession = vi.fn();
const signOut = vi.fn();
const signInWithPassword = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { verifyOtp, setSession, signOut, signInWithPassword } }) }));
const updateUserById = vi.fn();
const endOthers = vi.fn();
const generateLink = vi.fn();
const rpc = vi.fn();
/** What the database says about the leave for our write: whether it was used. */
const takeBack = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc, from: () => ({ delete: () => ({ eq: () => ({ eq: () => ({ select: takeBack }) }) }) }), auth: { admin: { updateUserById, signOut: endOthers, generateLink } } }) }));

const jar = { get: vi.fn(), set: vi.fn() };
vi.mock("next/headers", () => ({ cookies: async () => jar }));

const now = Math.floor(Date.now() / 1000);
/** What Supabase answers with for a good link. `method` and `timestamp`: how it says the session was opened, and when. */
const session = (name: string, app_metadata = {}, method = "otp", dates = {}, timestamp = now) => {
  const access_token = `a.${Buffer.from(JSON.stringify({ name, amr: [{ method, timestamp }] })).toString("base64url")}.c`;
  return { data: { session: { access_token, user: { id: "u1", email: "a@example.test", app_metadata, ...dates } } }, error: null };
};
const token = (name: string) => session(name).data.session.access_token;
vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "key");
const known = { secured_for: markOf("A@example.test") };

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
  verifyOtp.mockReset().mockResolvedValue(session("link", known));
  setSession.mockReset().mockResolvedValue(session("link", known));
  updateUserById.mockReset().mockResolvedValue({ error: null });
  endOthers.mockReset().mockResolvedValue({ error: null });
  generateLink.mockReset().mockResolvedValue({ data: { properties: { hashed_token: "another" } }, error: null });
  signInWithPassword.mockReset().mockResolvedValue(session("new password", known, "password"));
  rpc.mockReset().mockResolvedValue({ data: "leave", error: null });
  takeBack.mockReset().mockResolvedValue({ data: [{ used: true }], error: null });
  jar.get.mockReset();
  jar.set.mockReset();
  signOut.mockReset().mockResolvedValue({ error: null });
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("SITE_URL", "http://localhost:3100");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "key");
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

/** The page that asks for a password, and then goes on. */
const ask = "/account/password?next=%2Fprogress%3Ftab%3D2";
const ways = [["our link", undefined], ["Supabase's standard link", standard]] as const;
const first = () => {
  verifyOtp.mockResolvedValue(session("link"));
  setSession.mockResolvedValue(session("link"));
};
const recorded = ["u1", { app_metadata: known }];
const random = ["u1", { password: expect.stringMatching(/^[\w-]{43}-aA1$/), app_metadata: { password_for: null } }];
const expired = "/sign-in?expired=1&next=%2Fprogress%3Ftab%3D2";
/** Our own fault, which the page must not call an old link. */
const failed = "/sign-in?failed=1&next=%2Fprogress%3Ftab%3D2";

test.each(ways)("the first sign-in by %s leaves no old password, ends the other sessions and asks for a password; only our link is recorded", async (_, body) => {
  const last = body ? [] : [recorded];
  first();
  expect(await location(post(sameOrigin, body))).toBe(ask);
  expect(updateUserById.mock.calls).toEqual([random, ...last]);
  expect(endOthers.mock.calls).toEqual([[token("link"), "others"]]);
  expect(signOut).not.toHaveBeenCalled();
  const passwords = [updateUserById.mock.calls[0][1].password];
  await post(sameOrigin, body);
  expect(updateUserById.mock.calls[1 + last.length][1].password).not.toBe(passwords[0]);
  expect(logged).not.toHaveBeenCalled();
});

test.each(ways)("a later sign-in by %s leaves the other devices and the password alone", async (_, body) => {
  expect(await location(post(sameOrigin, body))).toBe("/progress?tab=2");
  for (const call of [updateUserById, endOthers, generateLink, signOut, signInWithPassword]) expect(call).not.toHaveBeenCalled();
});

test.each([
  ["for another address", { secured_for: markOf("attacker@example.test") }],
  ["with no address, as before", { secured_at: "2026-12-31T00:00:00.000Z" }],
])("an account that was made safe %s is made safe again", async (_, marker) => {
  verifyOtp.mockResolvedValue(session("link", marker));
  expect(await location(post())).toBe(ask);
  expect(updateUserById.mock.calls).toEqual([random, recorded]);
  expect(endOthers).toHaveBeenCalledOnce();
});

test("an old session, brought here after the account moved to another address, never marks it", async () => {
  setSession.mockResolvedValue(session("attacker", { secured_for: markOf("attacker@example.test") }));
  await post(sameOrigin, standard);
  expect(updateUserById.mock.calls).toEqual([random]);
  // So the owner's own link still ends the sessions, and marks it.
  verifyOtp.mockResolvedValue(session("owner", { secured_for: markOf("attacker@example.test") }));
  await post();
  expect(endOthers).toHaveBeenLastCalledWith(token("owner"), "others");
  expect(updateUserById).toHaveBeenLastCalledWith(...recorded);
});

test("only a learner whose account was open before is told that other devices were signed out", async () => {
  const at = "2026-12-31T12:00:00Z";
  verifyOtp.mockResolvedValue(session("link", {}, "otp", { email_confirmed_at: "2026-12-01T12:00:00Z", last_sign_in_at: at }));
  expect(await location(post())).toBe(`${ask}&ended=1`);
  verifyOtp.mockResolvedValue(session("link", known, "otp", { email_confirmed_at: "2026-12-01T12:00:00Z", last_sign_in_at: at }));
  expect(await location(post())).toBe("/progress?tab=2");
  verifyOtp.mockResolvedValue(session("link", {}, "otp", { email_confirmed_at: at, last_sign_in_at: at }));
  expect(await location(post())).toBe(ask);
});

/** What the client makes of "session_not_found". */
const gone = new AuthSessionMissingError();

test("when the new password ended this session too, it is opened again, and only then are the others counted as ended", async () => {
  first();
  verifyOtp.mockResolvedValueOnce(session("link")).mockResolvedValueOnce(session("again"));
  endOthers.mockResolvedValueOnce({ error: gone });
  expect(await location(post())).toBe(ask);
  expect(verifyOtp).toHaveBeenLastCalledWith({ type: "email", token_hash: "another" });
  expect(endOthers.mock.calls).toEqual([[token("link"), "others"], [token("again"), "others"]]);
  expect(updateUserById).toHaveBeenLastCalledWith(...recorded);
});

test.each([
  ["the password can't be set", () => updateUserById.mockResolvedValue({ error: new AuthApiError("boom", 500, "unexpected_failure") }), "unexpected_failure"],
  ["ending the others fails", () => endOthers.mockResolvedValue({ error: new AuthApiError("boom", 500, "unexpected_failure") }), "unexpected_failure"],
  // The client's own `signOut` would call these three a success.
  ["ending the others is refused with 401", () => endOthers.mockResolvedValue({ error: new AuthApiError("no", 401, "no_authorization") }), "no_authorization"],
  ["ending the others is refused with 403", () => endOthers.mockResolvedValue({ error: new AuthApiError("no", 403, "bad_jwt") }), "bad_jwt"],
  ["ending the others is refused with 404", () => endOthers.mockResolvedValue({ error: new AuthApiError("no", 404, "user_not_found") }), "user_not_found"],
  ["this session is gone, and the new one as well", () => endOthers.mockResolvedValue({ error: gone }), "AuthSessionMissingError"],
  ["this session is gone and can't be opened again", () => (endOthers.mockResolvedValue({ error: gone }), generateLink.mockResolvedValue({ error: new AuthApiError("boom", 500, "unexpected_failure") })), "unexpected_failure"],
])("nobody is signed in, and nothing is recorded, when %s", async (_, fail, code) => {
  first();
  fail();
  expect(await location(post())).toBe(failed);
  expect(signOut.mock.calls).toEqual([[{ scope: "local" }]]);
  expect(updateUserById).not.toHaveBeenCalledWith(...recorded);
  expect(logged.mock.calls).toEqual([["A first sign-in could not be made safe:", code]]);
});

test("a sign-in that can't be recorded goes on, and the next one does it again", async () => {
  first();
  const boom = { error: new AuthApiError("boom", 500, "unexpected_failure") };
  updateUserById.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce(boom).mockResolvedValueOnce(boom);
  expect(await location(post())).toBe(ask);
  expect(logged.mock.calls).toEqual([["The first sign-in could not be recorded:", "unexpected_failure"]]);
  // A second try is enough.
  logged.mockClear();
  updateUserById.mockReset().mockResolvedValueOnce({ error: null }).mockResolvedValueOnce(boom).mockResolvedValue({ error: null });
  await post();
  expect(logged).not.toHaveBeenCalled();
});

test.each(["password", "anonymous"])("a session opened by %s, not by an emailed link, is refused and doesn't count as the first", async (method) => {
  setSession.mockResolvedValue(session("stranger", {}, method));
  expect(await location(post(sameOrigin, standard))).toBe(expired);
  expect(signOut.mock.calls).toEqual([[{ scope: "local" }]]);
  expect(updateUserById).not.toHaveBeenCalled();
});

test("a link that doesn't sign in changes nothing", async () => {
  verifyOtp.mockResolvedValue({ error: new AuthApiError("Token has expired or is invalid", 403, "otp_expired") });
  await post();
  for (const call of [signOut, endOthers, updateUserById]) expect(call).not.toHaveBeenCalled();
});

test("an old session from a link, kept or stolen, can't be brought here to become a new one", async () => {
  setSession.mockResolvedValue(session("stolen", {}, "otp", {}, now - 1_801));
  expect(await location(post(sameOrigin, standard))).toBe(expired);
  expect(signOut.mock.calls).toEqual([[{ scope: "local" }]]);
  expect(updateUserById).not.toHaveBeenCalled();
  expect(logged.mock.calls).toEqual([["Session refused: it did not just come from an email link"]]);
});

test("a link for a new password is checked as one, and leads to the page where it is chosen, once", async () => {
  const body = { token_hash: "secret-token", type: "recovery", from: `${site}/auth/callback?next=${encodeURIComponent(ask)}` };
  expect(await location(post(sameOrigin, body))).toBe(ask);
  expect(verifyOtp).toHaveBeenCalledWith({ type: "recovery", token_hash: "secret-token" });
  verifyOtp.mockResolvedValue(session("link"));
  expect(await location(post(sameOrigin, body))).toBe(ask);
  verifyOtp.mockResolvedValue({ error: new AuthApiError("boom", 500, "unexpected_failure") });
  expect(new URL((await location(post(sameOrigin, body)))!, site).searchParams.get("type")).toBe("recovery");
  await post(sameOrigin, { ...body, type: "invite" });
  expect(verifyOtp).toHaveBeenLastCalledWith({ type: "email", token_hash: "secret-token" });
});

/** This browser signed up a moment ago, with this address. */
const password = "violet-tram-orage-42";
const signUpLink = `${ask}&sign-up=one`;
const byLink = { token_hash: "secret-token", from: `${site}/auth/callback?next=${encodeURIComponent(signUpLink)}` };
const signUpWays = [["our link", byLink], ["Supabase's standard link", { ...standard, next: signUpLink }]] as const;
const signedUpHere = (email = "A@example.test", id = "one") => jar.get.mockImplementation((name: string) => (name === "sign-up" ? { value: sealSignUp(email, id, password) } : undefined));
/** The database takes the password only with the leave that it gave. */
const written = { password, app_metadata: { password_leave: "leave" } };
const noted = [["note_password", { p_user: "u1" }]];

test.each(signUpWays)("in the browser that signed up, %s keeps the password chosen there, ends the other sessions, and asks for nothing", async (_, body) => {
  first();
  signedUpHere();
  expect(await location(post(sameOrigin, body))).toBe("/progress?tab=2");
  // The database lets it through only after this.
  expect(rpc.mock.calls).toEqual(noted);
  // Supabase's own link still proves nothing, so it is not recorded.
  expect(updateUserById.mock.calls).toEqual([["u1", written], ...("access_token" in body ? [] : [recorded])]);
  expect(signInWithPassword.mock.calls).toEqual([[{ email: "a@example.test", password }]]);
  expect(endOthers.mock.calls).toEqual([[session("new password", {}, "password").data.session.access_token, "others"]]);
  // It is for one use.
  expect(jar.set.mock.calls).toEqual([["sign-up", "", expect.objectContaining({ path: "/auth/confirm", maxAge: 0 })]]);
});

test("the password chosen at sign-up also replaces the one of an account that was safe already", async () => {
  const dates = { email_confirmed_at: "2026-12-01T12:00:00Z", last_sign_in_at: "2026-12-31T12:00:00Z" };
  verifyOtp.mockResolvedValue(session("link", { ...known, password_for: passwordMark("a@example.test") }, "otp", dates));
  signedUpHere();
  expect(await location(post(sameOrigin, byLink))).toBe("/auth/signed-out-elsewhere?next=%2Fprogress%3Ftab%3D2");
  expect(updateUserById.mock.calls).toEqual([["u1", written]]);
});

test("a password chosen for another address in this browser is not used", async () => {
  first();
  signedUpHere("attacker@example.test");
  expect(await location(post(sameOrigin, byLink))).toBe(signUpLink);
  expect(updateUserById.mock.calls).toEqual([random, recorded]);
  expect(jar.set).not.toHaveBeenCalled();
});

test("a password that Supabase knows from a leak is not used: another one is asked for, and the account is made safe all the same", async () => {
  const weak = { error: new AuthApiError("leaked", 422, "weak_password") };
  first();
  signedUpHere();
  updateUserById.mockResolvedValueOnce(weak);
  expect(await location(post(sameOrigin, byLink))).toBe(`${signUpLink}&weak=1`);
  expect(updateUserById.mock.calls).toEqual([["u1", written], random, recorded]);
  // One that was safe keeps the password it had.
  updateUserById.mockClear().mockResolvedValueOnce(weak);
  verifyOtp.mockResolvedValue(session("link", { ...known, password_for: passwordMark("a@example.test") }));
  expect(await location(post(sameOrigin, byLink))).toBe(`${signUpLink}&weak=1`);
  expect(updateUserById.mock.calls).toEqual([["u1", written]]);
});

const boom = new AuthApiError("boom", 500, "unexpected_failure");
test.each([
  ["the database doesn't answer", "not-set", () => rpc.mockResolvedValue({ data: null, error: { code: "57014" } })],
  ["the password can't be set", "not-set", () => (updateUserById.mockResolvedValueOnce({ error: boom }), takeBack.mockResolvedValue({ data: [{ used: false }], error: null }))],
  ["the new password doesn't sign in", "unsure", () => signInWithPassword.mockResolvedValue({ data: {}, error: new AuthApiError("boom", 400, "invalid_credentials") })],
  ["it is from a leak, and the account can't be made safe", "not-set", () => updateUserById.mockResolvedValueOnce({ error: new AuthApiError("leaked", 422, "weak_password") }).mockResolvedValue({ error: boom })],
])("with a password from sign-up, nobody is signed in and nothing is recorded when %s", async (_, why, fail) => {
  first();
  signedUpHere();
  fail();
  expect(await location(post(sameOrigin, byLink))).toBe(`/sign-in?failed=${why}&next=${encodeURIComponent(signUpLink)}`);
  expect(signOut.mock.calls).toEqual([[{ scope: "local" }]]);
  expect(updateUserById).not.toHaveBeenCalledWith(...recorded);
  expect(JSON.stringify(logged.mock.calls)).not.toContain(password);
});

test.each([
  ["a link for a forgotten password", { ...byLink, type: "recovery" }, signUpLink],
  ["a plain link", { token_hash: "secret-token", from }, "/progress?tab=2"],
  ["the link of another sign-up, as of a stranger whose cookie was put here", { ...byLink, from: byLink.from.replace("one", "two") }, signUpLink.replace("one", "two")],
])("%s never uses the password that waits from a sign-up", async (_, body, to) => {
  signedUpHere();
  expect(await location(post(sameOrigin, body))).toBe(to);
  for (const call of [rpc, updateUserById, endOthers, signInWithPassword]) expect(call).not.toHaveBeenCalled();
});

test("a learner with an account who signs up and opens the link elsewhere is asked for a password there", async () => {
  expect(await location(post(sameOrigin, byLink))).toBe(signUpLink);
  expect(updateUserById).not.toHaveBeenCalled();
});

test("when Supabase can't check the session of its own link, that isn't called an old link either", async () => {
  setSession.mockResolvedValue({ error: new AuthApiError("boom", 500, "unexpected_failure") });
  expect(await location(post(sameOrigin, standard))).toBe(failed);
});

test("values longer than any real ones are never looked at", async () => {
  expect(await location(post(sameOrigin, { token_hash: "a".repeat(501), from }))).toBe(expired);
  expect(await location(post(sameOrigin, { ...standard, access_token: "a".repeat(20_001) }))).toBe(expired);
  expect(await location(post(sameOrigin, { token_hash: "a", from: `${from}${"a".repeat(10_000)}` }))).toBe("/today");
  expect(verifyOtp).toHaveBeenCalledOnce();
  expect(setSession).not.toHaveBeenCalled();
});

test.each([new AuthApiError("no", 429, "over_request_rate_limit"), new AuthRetryableFetchError("fetch failed", 0)])("a password from sign-up that is saved but can't sign in yet ($name) stays, and the page says so", async (error) => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  first();
  signedUpHere();
  signInWithPassword.mockResolvedValue({ data: {}, error });
  const sent = location(post(sameOrigin, byLink));
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  expect(await sent).toBe("/sign-in?saved=1&next=%2Fprogress%3Ftab%3D2");
  // The database knows that it is this one, so the next link leaves it alone.
  expect(updateUserById.mock.calls).toEqual([["u1", written], recorded]);
  expect(signOut.mock.calls).toEqual([[{ scope: "local" }]]);
});

test("when a link takes away a password that the account had, the next page says so, also after a fault", async () => {
  const had = session("link", { password_for: passwordMark("a@example.test") });
  verifyOtp.mockResolvedValue(had);
  expect(await location(post())).toBe(`${ask}&removed=1`);
  endOthers.mockResolvedValue({ error: boom });
  expect(await location(post())).toBe(failed.replace("failed=1", "failed=removed"));
});
