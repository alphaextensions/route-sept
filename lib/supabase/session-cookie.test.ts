import { expect, test } from "vitest";
import { flagFor, hasSession, seemsSignedIn } from "./session-cookie";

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
