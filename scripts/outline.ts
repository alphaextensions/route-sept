// Writes docs/course/outline.md, a readable outline of the course, from content/course/course.json.
// Run it after changing course.json, and commit the result.
//   node scripts/outline.ts            writes the document
//   node scripts/outline.ts --check    writes nothing; fails when the document is out of date
//   --course <folder> --to <file>      other places (tests)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { PAPERS, paperSkills } from "../content/course/schema.ts";
import { courseFolder, readOutline } from "./read-course.ts";

const { values } = parseArgs({
  options: {
    check: { type: "boolean" },
    course: { type: "string", default: courseFolder },
    to: { type: "string", default: fileURLToPath(new URL("../docs/course/outline.md", import.meta.url)) },
  },
});

const { course, problems } = readOutline(values.course);
if (!course) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}

const skills = { exam: "The exam", listening: "Listening", reading: "Reading", grammar: "Grammar", writing: "Writing", speaking: "Speaking" };
const count = course.modules.reduce((sum, { lessons }) => sum + lessons.length, 0);
const text = [
  "<!-- Made by scripts/outline.ts from content/course/course.json. Don't edit it here: change that file, then run npm run course:outline. -->",
  `# ${course.title}`,
  `${course.modules.length} modules and ${count} lessons. Each module ends with a checkpoint of 12 questions on its lessons.${course.mocks.length ? ` Mock exams: ${course.mocks.length}.` : ""}`,
  ...course.modules.flatMap((module, i) => [
    `## ${i + 1}. ${module.title}`,
    `${skills[module.skill]} · ${module.level} · ${module.free ? "Free" : "Premium"}`,
    module.summary,
    module.lessons.map(({ title, goal }, j) => `${j + 1}. **${title}.** ${goal}`.replace(/([?!])\.\*\*/, "$1**")).join("\n"),
    ...course.mocks.filter(({ after }) => after === module.id).flatMap(({ title }) => [
      `## ${title}`,
      `All four papers with the exam's times · Premium`,
      paperSkills.map((skill) => `- **${skills[skill]}.** ${PAPERS[skill].steps} ${PAPERS[skill].steps > 3 ? "questions" : "tasks"}, ${PAPERS[skill].minutes} minutes`).join("\n"),
    ]),
  ]),
].join("\n\n") + "\n";

if (!values.check) {
  writeFileSync(values.to, text);
  console.log(`Outline written: ${course.modules.length} modules, ${count} lessons.`);
} else if (!existsSync(values.to) || readFileSync(values.to, "utf8") !== text) {
  console.error("docs/course/outline.md is out of date. Run: npm run course:outline");
  process.exit(1);
} else {
  console.log("Course outline is up to date.");
}
