import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { openSignUp, sealSignUp, signUpCookieOptions } from "./sign-up-cookie";

beforeEach(() => void vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "key"));
afterAll(() => void vi.unstubAllEnvs());
const [email, password] = ["a@example.test", "violet-tram-é-42"];

test("it opens for the address it was made for, however that is written", () => {
  expect(openSignUp(sealSignUp(email, password), "A@Example.test")).toBe(password);
});

test("it doesn't open for another address, without a cookie, after an hour, or with a new server key", () => {
  const cookie = sealSignUp(email, password, 1_000);
  expect(openSignUp(cookie, email, 1_000 + 3_599_999)).toBe(password);
  expect(openSignUp(cookie, email, 1_000 + 3_600_000)).toBeNull();
  expect(openSignUp(cookie, "b@example.test", 2_000)).toBeNull();
  expect(openSignUp(undefined, email)).toBeNull();
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "new key");
  expect(openSignUp(cookie, email, 2_000)).toBeNull();
});

test("a changed cookie, a short one and nonsense don't open", () => {
  const bytes = Buffer.from(sealSignUp(email, password), "base64url");
  for (const at of [0, 12, 30, bytes.length - 1]) {
    const changed = Buffer.from(bytes);
    changed[at] ^= 1;
    expect(openSignUp(changed.toString("base64url"), email)).toBeNull();
  }
  for (const cookie of ["", "x", "nonsense", bytes.subarray(0, 20).toString("base64url")]) expect(openSignUp(cookie, email)).toBeNull();
});

test("nobody can read the password in it, and two for one password differ", () => {
  const cookie = sealSignUp(email, password);
  expect(Buffer.from(cookie, "base64url").toString("latin1")).not.toMatch(/violet|example/);
  expect(sealSignUp(email, password)).not.toBe(cookie);
});

test("only the page that uses a link gets it, and no script", () => {
  expect(signUpCookieOptions).toMatchObject({ httpOnly: true, sameSite: "strict", path: "/auth/confirm", maxAge: 3_600 });
});
