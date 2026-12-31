import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { testCheckpoint, testLesson, testPaper } from "../content/course/test-lesson";

// Each test starts Node several times, which takes long on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "course-"));
  copyFileSync("content/course/course.json", join(dir, "course.json"));
  mkdirSync(join(dir, "lessons"));
});
afterEach(() => rmSync(dir, { recursive: true }));

function run(script: string, ...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [`scripts/${script}.ts`, ...args], { encoding: "utf8" });
  return { status, stdout, stderr };
}
function write(name: string, data: unknown) {
  writeFileSync(join(dir, "lessons", name), typeof data === "string" ? data : JSON.stringify(data));
}
const bundle = () => readFileSync(join(dir, "bundle.json"), "utf8");

describe("check-course", () => {
  const check = (...args: string[]) => run("check-course", ...args, "--lessons", join(dir, "lessons"));

  test("lists what isn't written yet, and fails on it only with --all", () => {
    write("m02-l1.json", testLesson("m02-l1"));
    const result = check("m02");
    expect(result).toMatchObject({ status: 0, stderr: "" });
    expect(result.stdout).toBe("Not written yet (4): m02-l2, m02-l3, m02-l4, m02-check\nCourse OK: 1 lesson files and 0 mock exam papers checked.\n");
    expect(check("m02", "--all").status).toBe(1);
  });

  test("names the file and the problem", () => {
    write("m02-l1.json", testLesson("m02-l2"));
    write("m02-l2.json", "{");
    write("m02-l3.json", { ...testLesson("m02-l3"), minutes: 5 });
    write("m02-l9.json", testLesson());
    const { status, stderr } = check();
    expect(status).toBe(1);
    expect(stderr).toContain('lessons/m02-l1.json: id: Expected "m02-l1"');
    expect(stderr).toContain("lessons/m02-l2.json: (root): not valid JSON");
    expect(stderr).toContain("lessons/m02-l3.json: minutes:");
    expect(stderr).toContain("lessons/m02-l9.json: (root): not in course.json");
  });

  test("measures a recording by the level of its module", () => {
    const long = (id: string) => {
      const lesson = testLesson(id);
      Object.assign(lesson.steps.find((step) => step.type === "listen")!, { script: [{ voice: "F", text: "mot ".repeat(150) }] });
      return lesson;
    };
    write("m02-l1.json", long("m02-l1"));
    write("m15-l1.json", long("m15-l1"));
    expect(check("m15").status).toBe(0);
    expect(check("m02")).toMatchObject({ status: 1, stderr: "lessons/m02-l1.json: steps.7.script: has 150 words, more than 60 (B1)\n" });
  });

  test("checks the papers of a mock exam", () => {
    write("x01-listening.json", testPaper("x01-listening"));
    expect(check("x01")).toMatchObject({ status: 0, stdout: "Not written yet (3): x01-reading, x01-writing, x01-speaking\nCourse OK: 0 lesson files and 1 mock exam papers checked.\n" });
    write("x01-reading.json", { ...testPaper("x01-reading"), minutes: 60 });
    write("x01-writing.json", testPaper("x02-writing"));
    const { status, stderr } = check("x01");
    expect(status).toBe(1);
    expect(stderr).toBe('lessons/x01-reading.json: (root): Unrecognized key: "minutes"\nlessons/x01-writing.json: id: Expected "x01-writing"\n');
  });

  test("a module's check leaves out the files of other modules", () => {
    write("m03-l1.json", "{");
    write("m03-notes.json", "{}");
    expect(check("m02").status).toBe(0);
    expect(check("m03").status).toBe(1);
  });

  test("checks every module it is given", () => {
    write("m03-l1.json", "{");
    const result = check("m02", "m03");
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("Not written yet (9): m02-l1,");
    expect(result.stderr).toContain("lessons/m03-l1.json: (root): not valid JSON");
    expect(check("m02", "m99")).toMatchObject({ status: 1, stderr: 'No lesson starts with "m99".\n' });
  });

  test("fails on a module or a folder that doesn't exist", () => {
    const unknown = { status: 1, stderr: 'No lesson starts with "m99".\n' };
    expect(check("m99")).toMatchObject(unknown);
    expect(run("check-course", "m99")).toMatchObject(unknown);
    expect(run("check-course", "--lessons", join(dir, "nope"))).toMatchObject({ status: 1, stderr: `No such folder: ${join(dir, "nope")}\n` });
  });
});

describe("build-course", () => {
  const build = (...args: string[]) => run("build-course", "--course", dir, ...args);

  test("bundles the outline and the written lessons, the same whatever the order of keys", () => {
    write("m01-check.json", testCheckpoint());
    write("m01-l1.json", testLesson());
    write("x01-reading.json", testPaper("x01-reading"));
    expect(build()).toMatchObject({ status: 0, stderr: "" });
    const first = bundle();
    expect(JSON.parse(first)).toEqual({
      course: JSON.parse(readFileSync("content/course/course.json", "utf8")),
      lessons: { "m01-check": testCheckpoint(), "m01-l1": testLesson() },
      papers: { "x01-reading": testPaper("x01-reading") },
    });
    expect(Object.keys(JSON.parse(first).lessons["m01-l1"])).toEqual(["id", "minutes", "phrases", "steps"]);

    write("m01-l1.json", Object.fromEntries(Object.entries(testLesson()).reverse()));
    build();
    expect(bundle()).toBe(first);
  });

  test("--check passes on a fresh bundle and fails on a missing or stale one, without writing it", () => {
    expect(build("--check").status).toBe(1);
    build();
    expect(build("--check").status).toBe(0);
    const old = bundle();
    write("m01-l1.json", testLesson());
    expect(build("--check")).toMatchObject({ status: 1, stderr: "bundle.json is out of date. Run: npm run course:build\n" });
    expect(bundle()).toBe(old);
  });

  test("works without a lessons folder, which git doesn't keep when empty", () => {
    rmSync(join(dir, "lessons"), { recursive: true });
    expect(build().status).toBe(0);
    expect(JSON.parse(bundle()).lessons).toEqual({});
  });

  test("writes nothing when a lesson is broken", () => {
    build();
    const old = bundle();
    write("m01-l1.json", { ...testLesson(), minutes: 5 });
    const { status, stderr } = build();
    expect(status).toBe(1);
    expect(stderr).toContain("lessons/m01-l1.json: minutes:");
    expect(bundle()).toBe(old);
  });
});

describe("outline", () => {
  const path = () => join(dir, "outline.md");
  const outline = (...args: string[]) => run("outline", ...args, "--course", dir, "--to", path());

  test("names every module and lesson with its goal, and --check fails once the course has changed", () => {
    expect(outline("--check").status).toBe(1);
    expect(outline()).toMatchObject({ status: 0, stderr: "" });
    const text = readFileSync(path(), "utf8");
    const course = JSON.parse(readFileSync(join(dir, "course.json"), "utf8"));
    for (const [i, { title, lessons }] of course.modules.entries()) {
      expect(text).toContain(`\n## ${i + 1}. ${title}\n`);
      for (const { title, goal } of lessons) expect(text.split("\n").some((line) => line.includes(`. **${title}`) && line.endsWith(`** ${goal}`)), title).toBe(true);
    }
    expect(outline("--check").status).toBe(0);

    course.modules[0].lessons[0].goal = "You can do something else.";
    writeFileSync(join(dir, "course.json"), JSON.stringify(course));
    expect(outline("--check")).toMatchObject({ status: 1, stderr: "docs/course/outline.md is out of date. Run: npm run course:outline\n" });
    expect(readFileSync(path(), "utf8")).toBe(text);
  });

  test("a broken outline is named, and nothing is written", () => {
    writeFileSync(join(dir, "course.json"), "{");
    const { status, stderr } = outline();
    expect(status).toBe(1);
    expect(stderr).toContain("course.json: (root): not valid JSON");
    expect(existsSync(path())).toBe(false);
  });
});
