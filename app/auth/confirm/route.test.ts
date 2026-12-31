import { AuthApiError, AuthSessionMissingError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { markOf } from "@/lib/first-sign-in";
import { POST } from "./route";

const verifyOtp = vi.fn();
const setSession = vi.fn();
const signOut = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { verifyOtp, setSession, signOut } }) }));
const updateUserById = vi.fn();
const endOthers = vi.fn();
const generateLink = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ auth: { admin: { updateUserById, signOut: endOthers, generateLink } } }) }));

/** What Supabase answers with for a good link. `method`: how it says the session was opened. */
const session = (name: string, app_metadata = {}, method = "otp", dates = {}) => {
  const access_token = `a.${Buffer.from(JSON.stringify({ name, amr: [{ method, timestamp: 1 }] })).toString("base64url")}.c`;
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

const ways = [["our link", undefined], ["Supabase's standard link", standard]] as const;
const first = () => {
  verifyOtp.mockResolvedValue(session("link"));
  setSession.mockResolvedValue(session("link"));
};
const recorded = ["u1", { app_metadata: known }];
const expired = "/sign-in?expired=1&next=%2Fprogress%3Ftab%3D2";

test.each(ways)("the first sign-in by %s sets a password nobody knows and ends the other sessions; only our link is recorded", async (_, body) => {
  const last = body ? [] : [recorded];
  first();
  expect(await location(post(sameOrigin, body))).toBe("/progress?tab=2");
  expect(updateUserById.mock.calls).toEqual([["u1", { password: expect.stringMatching(/^[\w-]{43}-aA1$/) }], ...last]);
  expect(endOthers.mock.calls).toEqual([[token("link"), "others"]]);
  expect(signOut).not.toHaveBeenCalled();
  const passwords = [updateUserById.mock.calls[0][1].password];
  await post(sameOrigin, body);
  expect(updateUserById.mock.calls[1 + last.length][1].password).not.toBe(passwords[0]);
  expect(logged).not.toHaveBeenCalled();
});

test.each(ways)("a later sign-in by %s leaves the other devices and the password alone", async (_, body) => {
  expect(await location(post(sameOrigin, body))).toBe("/progress?tab=2");
  for (const call of [updateUserById, endOthers, generateLink, signOut]) expect(call).not.toHaveBeenCalled();
});

test.each([
  ["for another address", { secured_for: markOf("attacker@example.test") }],
  ["with no address, as before", { secured_at: "2026-12-31T00:00:00.000Z" }],
])("an account that was made safe %s is made safe again", async (_, marker) => {
  verifyOtp.mockResolvedValue(session("link", marker));
  expect(await location(post())).toBe("/progress?tab=2");
  expect(updateUserById.mock.calls).toEqual([["u1", { password: expect.any(String) }], recorded]);
  expect(endOthers).toHaveBeenCalledOnce();
});

test("an old session, brought here after the account moved to another address, never marks it", async () => {
  setSession.mockResolvedValue(session("attacker", { secured_for: markOf("attacker@example.test") }));
  await post(sameOrigin, standard);
  expect(updateUserById.mock.calls).toEqual([["u1", { password: expect.any(String) }]]);
  // So the owner's own link still ends the sessions, and marks it.
  verifyOtp.mockResolvedValue(session("owner", { secured_for: markOf("attacker@example.test") }));
  await post();
  expect(endOthers).toHaveBeenLastCalledWith(token("owner"), "others");
  expect(updateUserById).toHaveBeenLastCalledWith(...recorded);
});

test("only a learner whose account was open before is told that other devices were signed out", async () => {
  const at = "2026-12-31T12:00:00Z";
  const elsewhere = "/auth/signed-out-elsewhere?next=%2Fprogress%3Ftab%3D2";
  verifyOtp.mockResolvedValue(session("link", {}, "otp", { email_confirmed_at: "2026-12-01T12:00:00Z", last_sign_in_at: at }));
  expect(await location(post())).toBe(elsewhere);
  verifyOtp.mockResolvedValue(session("link", known, "otp", { email_confirmed_at: "2026-12-01T12:00:00Z", last_sign_in_at: at }));
  expect(await location(post())).toBe("/progress?tab=2");
  verifyOtp.mockResolvedValue(session("link", {}, "otp", { email_confirmed_at: at, last_sign_in_at: at }));
  expect(await location(post())).toBe("/progress?tab=2");
});

/** What the client makes of "session_not_found". */
const gone = new AuthSessionMissingError();

test("when the new password ended this session too, it is opened again, and only then are the others counted as ended", async () => {
  first();
  verifyOtp.mockResolvedValueOnce(session("link")).mockResolvedValueOnce(session("again"));
  endOthers.mockResolvedValueOnce({ error: gone });
  expect(await location(post())).toBe("/progress?tab=2");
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
  expect(await location(post())).toBe(expired);
  expect(signOut.mock.calls).toEqual([[{ scope: "local" }]]);
  expect(updateUserById).not.toHaveBeenCalledWith(...recorded);
  expect(logged.mock.calls).toEqual([["A first sign-in could not be made safe:", code]]);
});

test("a sign-in that can't be recorded goes on, and the next one does it again", async () => {
  first();
  updateUserById.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: new AuthApiError("boom", 500, "unexpected_failure") });
  expect(await location(post())).toBe("/progress?tab=2");
  expect(logged.mock.calls).toEqual([["The first sign-in could not be recorded:", "unexpected_failure"]]);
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
