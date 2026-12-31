// Checks the course outline and its lesson files. Run by plain Node, so imports are relative paths with extensions.
//   node scripts/check-course.ts            every lesson; lessons not written yet are listed
//   node scripts/check-course.ts --all      also fails when a lesson is missing
//   node scripts/check-course.ts m02        only the files of one module
//   node scripts/check-course.ts m02 --lessons <folder>   read lesson files from another folder (drafts)
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { courseFile, lessonFile } from "../content/course/schema.ts";

const dir = new URL("../content/course/", import.meta.url);
const args = process.argv.slice(2);
const all = args.includes("--all");
const at = args.indexOf("--lessons");
const lessons = at < 0 ? new URL("lessons/", dir) : pathToFileURL(resolve(args[at + 1]) + "/");
const only = args.find((arg, i) => !arg.startsWith("--") && i !== at + 1);
let failed = false;

function report(file: string, issues: { path: PropertyKey[]; message: string }[]) {
  failed = true;
  for (const issue of issues) console.error(`${file}: ${issue.path.join(".") || "(root)"}: ${issue.message}`);
}
function read(url: URL, file: string): unknown {
  try {
    return JSON.parse(readFileSync(url, "utf8"));
  } catch (error) {
    report(file, [{ path: [], message: `not valid JSON: ${(error as Error).message}` }]);
    return undefined;
  }
}

const course = courseFile.safeParse(read(new URL("course.json", dir), "course.json"));
if (!course.success) {
  report("course.json", course.error.issues);
  process.exit(1);
}

const expected = course.data.modules.flatMap((module) => [...module.lessons.map((lesson) => lesson.id), `${module.id}-check`]);
const missing: string[] = [];
let checked = 0;
for (const id of expected) {
  if (only && !id.startsWith(only)) continue;
  const file = `lessons/${id}.json`;
  if (!existsSync(new URL(`${id}.json`, lessons))) {
    missing.push(id);
    continue;
  }
  const raw = read(new URL(`${id}.json`, lessons), file);
  if (raw === undefined) continue;
  const lesson = lessonFile.safeParse(raw);
  if (!lesson.success) report(file, lesson.error.issues);
  else if (lesson.data.id !== id) report(file, [{ path: ["id"], message: `Expected "${id}"` }]);
  else checked++;
}
for (const name of readdirSync(lessons)) {
  if (name.endsWith(".json") && !expected.includes(name.slice(0, -5))) report(`lessons/${name}`, [{ path: [], message: "not in course.json" }]);
}

if (missing.length) console.log(`Not written yet (${missing.length}): ${missing.join(", ")}`);
if (all && missing.length) failed = true;
if (failed) process.exit(1);
console.log(`Course OK: ${checked} lesson files checked.`);
