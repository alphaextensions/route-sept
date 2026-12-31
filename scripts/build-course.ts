// Bundles the outline and the written lessons into content/course/bundle.json, which the server imports:
// on Vercel it can't read the lesson files. Run it after changing a lesson, and commit the result.
//   node scripts/build-course.ts            writes the bundle
//   node scripts/build-course.ts --check    writes nothing; fails when the bundle is out of date
//   node scripts/build-course.ts --course <folder>   another course folder (tests)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { courseFolder, readCourse } from "./read-course.ts";

const { values } = parseArgs({ options: { check: { type: "boolean" }, course: { type: "string", default: courseFolder } } });

const { course, lessons, problems } = readCourse(values.course);
if (problems.length) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}

/** Sorts the keys of every object, so the bundle changes only when the content does. */
const sortKeys = (_key: string, value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
    : value;
const bundle = JSON.stringify({ course, lessons }, sortKeys, 2) + "\n";
const path = join(values.course, "bundle.json");

if (!values.check) {
  writeFileSync(path, bundle);
  console.log(`Course bundled: ${Object.keys(lessons).length} lessons.`);
} else if (!existsSync(path) || readFileSync(path, "utf8") !== bundle) {
  console.error("bundle.json is out of date. Run: npm run course:build");
  process.exit(1);
} else {
  console.log("Course bundle is up to date.");
}
