// Checks the course outline and its lesson files. Run by plain Node, so imports are relative paths with extensions.
//   node scripts/check-course.ts            every lesson; lessons not written yet are listed
//   node scripts/check-course.ts --all      also fails when a lesson is missing
//   node scripts/check-course.ts m02 m03    only the files of these modules
//   node scripts/check-course.ts x01        only the papers of this mock exam
//   node scripts/check-course.ts m02 --lessons <folder>   read lesson files from another folder (drafts)
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { courseFolder, readCourse } from "./read-course.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { all: { type: "boolean" }, lessons: { type: "string" } },
});
if (values.lessons && !existsSync(values.lessons)) {
  console.error(`No such folder: ${values.lessons}`);
  process.exit(1);
}

const { lessons, papers, missing, problems } = readCourse(courseFolder, values.lessons, positionals);
for (const problem of problems) console.error(problem);
if (missing.length) console.log(`Not written yet (${missing.length}): ${missing.join(", ")}`);
if (problems.length || (values.all && missing.length)) process.exit(1);
console.log(`Course OK: ${Object.keys(lessons).length} lesson files and ${Object.keys(papers).length} mock exam papers checked.`);
