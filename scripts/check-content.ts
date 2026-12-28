// Run by plain Node, so imports are relative paths with extensions.
import { readFileSync } from "node:fs";
import { examContent } from "../content/schema.ts";

const file = process.argv[2] ?? new URL("../content/tcf-canada.json", import.meta.url);
const result = examContent.safeParse(JSON.parse(readFileSync(file, "utf8")));

if (!result.success) {
  for (const issue of result.error.issues) {
    console.error(`${issue.path.join(".") || "(root)"}: ${issue.message}`);
  }
  process.exit(1);
}
console.log(`Content OK: ${result.data.listening.length} listening, ${result.data.reading.length} reading.`);
