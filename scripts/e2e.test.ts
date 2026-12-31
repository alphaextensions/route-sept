import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { prepare } from "./e2e-build";

vi.setConfig({ testTimeout: 60_000 });

describe("the build for the browser tests", () => {
  let root: string;
  const write = (name: string, text: string) => {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), text);
  };
  let builds = 0;
  let reason = "";
  const build = (why = "") => {
    reason = why;
    write(".next/BUILD_ID", `build-${++builds}`);
    return 0;
  };
  const env = { SITE_URL: "http://localhost:3100" };
  const reused = (more: Record<string, string> = {}, how = build) => prepare(root, { ...env, ...more }, how).reused;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "e2e-build-"));
    execFileSync("git", ["init", "-q"], { cwd: root });
    write(".gitignore", ".next/\nnode_modules/\n.env*\n");
    write("app/page.tsx", "one");
    write("content/course/bundle.json", "{}");
    execFileSync("git", ["add", "."], { cwd: root });
    expect(reused()).toBe(false);
    expect(reused()).toBe(true);
  });
  afterEach(() => rmSync(root, { recursive: true }));

  test.each([
    ["app/page.tsx", "a changed page", () => write("app/page.tsx", "two")],
    ["content/course/bundle.json", "a changed lesson bundle", () => write("content/course/bundle.json", "[]")],
    ["components/new.tsx", "a new file that git doesn't know yet", () => write("components/new.tsx", "")],
    ["somewhere/else.ts", "a folder nobody has heard of", () => write("somewhere/else.ts", "")],
    ["app/page.tsx", "a deleted file", () => rmSync(join(root, "app/page.tsx"))],
    [".env.local", "an .env file, which git ignores", () => write(".env.local", "A=1")],
    ["node_modules/.package-lock.json", "other packages installed", () => write("node_modules/.package-lock.json", "{}")],
  ])("is made again because of %s: %s; then used again", (name, _, change) => {
    change();
    expect(reused()).toBe(false);
    expect(reason).toBe(`changed: ${name}`);
    expect(reused()).toBe(true);
  });

  test("is made again for other settings, in CI and when asked", () => {
    expect(reused({ NEXT_PUBLIC_SUPABASE_URL: "http://other" })).toBe(false);
    expect(reused()).toBe(false);
    expect(reused({ TEST_RUN: "abc" })).toBe(true);
    expect(reused({ CI: "true" })).toBe(false);
    expect(reused({ E2E_REBUILD: "1" })).toBe(false);
  });

  test("is not one that another command made, or that is gone", () => {
    build();
    expect(reused()).toBe(false);
    utimesSync(join(root, ".next/BUILD_ID"), 1, 1);
    expect(reused()).toBe(false);
    rmSync(join(root, ".next/BUILD_ID"));
    expect(reused()).toBe(false);
  });

  test("is not used again when it failed, or when a file changed meanwhile", () => {
    write("app/page.tsx", "two");
    expect(prepare(root, env, () => (build(), 3))).toEqual({ reused: false, status: 3 });
    const edited = () => {
      write("app/page.tsx", "three");
      return build();
    };
    expect(reused({}, edited)).toBe(false);
    expect(reused()).toBe(false);
    expect(reused()).toBe(true);
  });

  test("stays after a change to a test or the README", () => {
    for (const name of ["e2e/admin.spec.ts", "lib/exam/score.test.ts", "README.md", "supabase/config.toml"]) write(name, "x");
    expect(reused()).toBe(true);
  });
});

describe("the choice of browser tests", () => {
  const list = (...args: string[]) => spawnSync(process.execPath, ["scripts/e2e-tests.ts", ...args, "--print"], { encoding: "utf8" });

  test("Playwright finds one test for each line of the smoke set", () => {
    const { stdout, stderr } = list("smoke");
    expect(stderr).toBe("");
    const lines = stdout.trim().split("\n").length;
    const found = spawnSync(process.execPath, ["scripts/e2e-tests.ts", "smoke", "--list"], { encoding: "utf8" });
    expect(found.stdout).toContain(`Total: ${lines} tests in `);
  });

  test("an area is its spec files and the smoke set", () => {
    const smoke = list("smoke").stdout;
    expect(list("area", "admin").stdout).toBe(`admin.spec.ts\n${smoke}`);
    expect(list("area", "start").stdout).toContain("start-writing.spec.ts\nstart.spec.ts\n");
  });

  test("an area that doesn't exist is refused, with the names there are", () => {
    const { status, stderr } = list("area", "nothing");
    expect(status).toBe(1);
    expect(stderr).toContain('No area "nothing". Areas: account, admin');
    expect(list("area").status).toBe(1);
  });
});
