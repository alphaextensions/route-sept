import { expect, test } from "vitest";
import { hasSessionCookie } from "./session-cookie";

test.each([
  "sb-127-auth-token=base64-abc", "theme=dark; sb-abcdefgh-auth-token=x", "sb-abcdefgh-auth-token.0=x; sb-abcdefgh-auth-token.1=y",
])("%s is a session", (cookie) => expect(hasSessionCookie(cookie)).toBe(true));

test.each(["", "theme=dark", "sb-abc-auth-token-code-verifier=x", "sb-abc-auth-token=", "note=sb-abc-auth-token=x"])(
  "%j is none",
  (cookie) => expect(hasSessionCookie(cookie)).toBe(false),
);
