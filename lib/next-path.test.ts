import { expect, test } from "vitest";
import { safeNext } from "./next-path";

test.each([
  "/progress",
  "/practice/listening",
  "/results/10000000-0000-0000-0000-000000000001",
  "/progress?from=email&tab=2#latest",
  "/search?q=a%2Fb",
])("keeps the same-site path %s", (path) => {
  expect(safeNext(path)).toBe(path);
});

test.each([
  undefined,
  null,
  "",
  "progress",
  "https://evil.example",
  "http:/evil.example",
  "javascript:alert(1)",
  "//evil.example",
  "///evil.example",
  "//",
  "///",
  "//[",
  "//a:b",
  "//%zz",
  "/\\evil.example",
  "\\/evil.example",
  "/progress\\..",
  "/%2Fevil.example",
  "/%2F%2Fevil.example",
  "/%5Cevil.example",
  "/%255Cevil.example",
  "/%09/evil.example",
  "/%00",
  "%2F%2Fevil.example",
  "/\t/evil.example",
  "/\n/evil.example",
  "/\r//evil.example",
  "/ /evil.example",
  " /progress",
  "/progress\u0000",
  "/progress\u007f",
  "/.//evil.example",
  "/..//evil.example",
  "/%2e//evil.example",
  "/a/..//evil.example",
])("turns %j into /progress", (value) => {
  expect(safeNext(value)).toBe("/progress");
});
