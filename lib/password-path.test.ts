import { expect, test } from "vitest";
import { choosePath, nextAfterPassword } from "./password-path";

test("the password page goes on to next, and isn't asked for twice", () => {
  expect(choosePath("/progress?tab=2")).toBe("/account/password?next=%2Fprogress%3Ftab%3D2");
  expect(choosePath("/today", { weak: true, ended: true })).toBe("/account/password?next=%2Ftoday&weak=1&ended=1");
  const first = choosePath("/progress?tab=2");
  expect(choosePath(first)).toBe(first);
  expect(choosePath(first, { ended: true })).toBe(`${first}&ended=1`);
  expect(choosePath("/account/password")).toBe("/account/password");
  // Another page whose address begins alike.
  expect(choosePath("/account")).toBe("/account/password?next=%2Faccount");
});

test("only a page on this site comes after it", () => {
  expect(nextAfterPassword("/progress")).toBe("/progress");
  expect(nextAfterPassword("https://evil.example")).toBe("/today");
  expect(nextAfterPassword(undefined)).toBeNull();
  expect(nextAfterPassword(["/a"])).toBeNull();
});
