import { expect, test } from "vitest";
import { flagFor, hasSession, madeUp, seemsSignedIn } from "./session-cookie";

const cookie = (name: string, value = "x") => ({ name, value });

test.each(["sb-127-auth-token", "sb-abcdefgh-auth-token.0"])("%s holds a session", (name) => {
  expect(hasSession([cookie("theme"), cookie(name)])).toBe(true);
  expect(hasSession([cookie(name, "")])).toBe(false);
});
test.each(["theme", "sb-abc-auth-token-code-verifier", "x-sb-abc-auth-token"])("%s holds none", (name) => expect(hasSession([cookie(name)])).toBe(false));

test("the flag follows the session, and is left alone when it is right", () => {
  const session = cookie("sb-127-auth-token");
  expect(flagFor([session])).toMatchObject({ name: "signed-in", value: "1", options: { path: "/" } });
  expect(flagFor([session, cookie("signed-in", "1")])).toBeNull();
  expect(flagFor([cookie("signed-in", "1")])).toMatchObject({ value: "", options: { maxAge: 0 } });
  expect(flagFor([])).toBeNull();
});

test("a page reads the flag, and nothing that only looks like it", () => {
  expect(["signed-in=1", "a=b; signed-in=1; c=d"].map(seemsSignedIn)).toEqual([true, true]);
  expect(["", "signed-in=", "not-signed-in=1", "a=signed-in=1"].map(seemsSignedIn)).toEqual([false, false, false, false]);
});

const now = Date.now();
const seconds = Math.floor(now / 1000);
const [id, url] = ["6f0f1a52-4a52-4b0c-9c1e-0c6f5d1c2b3a", "https://abcdefgh.supabase.co"];
const real = { iss: `${url}/auth/v1`, sub: id, iat: seconds - 3_700, exp: seconds - 100 };
const jwt = (claims: object) => `${Buffer.from('{"alg":"ES256"}').toString("base64url")}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.c2ln`;
const session = (claims: object, fields: object = {}) => `base64-${Buffer.from(JSON.stringify({ access_token: jwt(claims), refresh_token: "abcdef123456", expires_at: seconds - 100, user: { id }, ...fields })).toString("base64url")}`;
const name = "sb-abcdefgh-auth-token";
const judge = (value: string, at = url) => madeUp([cookie("theme"), cookie(name, value)], at, now);

test.each([
  ["a moment ago", {}, url],
  ["a year ago", { iat: seconds - 365 * 86_400, exp: seconds - 365 * 86_400 + 3_600 }, url],
  ["by a clock that runs ahead", { iat: seconds + 600, exp: seconds + 4_200 }, url],
  ["with the longest life that Supabase allows", { iat: seconds - 604_900 }, url],
  ["under a domain of its own", { iss: "https://auth.example.test/auth/v1" }, url],
  ["before the domain of its own", {}, "https://abcdefgh.example.test"],
])("a real session that ran out %s may be renewed", (_, claims, at) => {
  expect(judge(session({ ...real, ...claims }), at)).toEqual([]);
});

test("a real one in pieces may be renewed, and a made-up one goes with all its pieces", () => {
  const pieces = (value: string) => value.match(/.{1,90}/g)!.map((part, i) => cookie(`${name}.${i}`, part));
  expect(madeUp(pieces(session(real)), url, now)).toEqual([]);
  const made = pieces(session({}));
  expect(madeUp(made, url, now)).toEqual(made.map((piece) => piece.name));
});

test.each([
  ["no token", session(real, { access_token: "x" })],
  ["a token that says nothing", session(real, { access_token: "a.b.c" })],
  ["another project's token", session({ ...real, iss: "https://zyxwvuts.supabase.co/auth/v1" })],
  ["a token from elsewhere", session({ ...real, iss: "https://evil.example" })],
  ["a token for nobody", session({ ...real, sub: "u1" })],
  ["a token that never ran out", session({ ...real, exp: undefined })],
  ["a token older than any cookie", session({ ...real, iat: 1, exp: 3_601 })],
  ["a token from the future", session({ ...real, iat: seconds + 200_000, exp: seconds + 203_600 })],
  ["a token that lasts for years", session({ ...real, exp: seconds + 10 ** 8 })],
  ["nothing to renew it with", session(real, { refresh_token: "r" })],
])("one that ran out with %s is made up", (_, value) => expect(judge(value)).toEqual([name]));

test("one that wouldn't be renewed now, or can't be read, is left to the auth client", () => {
  for (const value of [session({}, { expires_at: seconds + 3_000 }), session({}, { expires_at: undefined }), "base64-x", "x", "null", ""]) expect(judge(value), value).toEqual([]);
  expect(madeUp([cookie("sb-other-auth-token", session({}))], url, now)).toEqual([]);
});
