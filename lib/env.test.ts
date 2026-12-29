import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { checkEnv, env } from "./env";

const names = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SITE_URL"] as const;
beforeEach(() => names.forEach((name) => vi.stubEnv(name, `value of ${name}`)));
afterEach(() => vi.unstubAllEnvs());

test("gives the value, and passes the check when all are set", () => {
  for (const name of names) expect(env(name)).toBe(`value of ${name}`);
  expect(checkEnv).not.toThrow();
});

test.each(names)("names %s when it is missing or empty", (name) => {
  for (const value of [undefined, ""]) {
    vi.stubEnv(name, value);
    expect(() => env(name)).toThrow(`Missing ${name}`);
    expect(checkEnv).toThrow(`Missing ${name}`);
  }
});

test("the check names everything that is missing, and no values", () => {
  vi.stubEnv("SITE_URL", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  let message = "";
  try {
    checkEnv();
  } catch (error) {
    message = (error as Error).message;
  }
  expect(message).toContain("Missing SUPABASE_SERVICE_ROLE_KEY, SITE_URL");
  expect(message).not.toContain("value of");
});
