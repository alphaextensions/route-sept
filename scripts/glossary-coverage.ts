// How much of our French texts the glossary explains: node scripts/glossary-coverage.ts [files…]
// Without files: the listening test and every mock paper in listening and reading. Run by plain Node, so imports are relative.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { glossaryFile } from "../content/glossary/schema.ts";
import { lookupOf, piecesOf } from "../lib/glossary.ts";

const root = resolve(import.meta.dirname, "..");
const lessons = "content/course/lessons";
/** The share of each file's words that must have a meaning. */
export const ENOUGH = 98;

export const defaultFiles = () => [
  "content/tcf-canada.json",
  ...readdirSync(join(root, lessons)).filter((name) => /^x\d+-(?:listening|reading)\.json$/.test(name)).sort().map((name) => `${lessons}/${name}`),
];

type Question = { type?: string; script?: { text: string }[]; text?: string; question: string; options: string[] };

/** What a learner sees of the listening and reading questions once they are marked. */
function textsOf(file: string): string[] {
  const { steps, listening } = JSON.parse(readFileSync(resolve(root, file), "utf8")) as { steps?: Question[]; listening?: Question[] };
  return (listening ?? steps ?? [])
    .filter(({ type }) => !type || type === "listen" || type === "read")
    .flatMap(({ script = [], text, question, options }) => [...script.map((line) => line.text), ...(text ? [text] : []), question, ...options]);
}

const lookup = lookupOf(glossaryFile.parse(JSON.parse(readFileSync(join(root, "content/glossary/fr-en.json"), "utf8"))));

/**
 * The distinct words of a text and those without a meaning. A word counts as a name, and is left out, when it always has a
 * capital and at least once not because a sentence starts there.
 */
export function coverageOf(texts: string[]): { words: number; missing: string[] } {
  const seen = new Map<string, { small: boolean; inside: boolean }>();
  for (const text of texts) {
    let before = "";
    for (const { text: piece, key } of piecesOf(text, (word) => lookup.has(word))) {
      // One letter: an elision ("l'"), a "t" between hyphens, or an initial.
      if (key && key.replace("'", "").length > 1) {
        const word = seen.get(key) ?? { small: false, inside: false };
        if (piece[0] === piece[0].toLowerCase()) word.small = true;
        else if (/[^\s«»"“(–—-]/.test(before.slice(-1)) && !/[.!?…:\n]$/.test(before)) word.inside = true;
        seen.set(key, word);
      }
      before = (before + piece).replace(/[^\S\n]+$/, "").replace(/[«"“(–—-]+[^\S\n]*$/, "").slice(-3);
    }
  }
  const words = [...seen].filter(([, { small, inside }]) => small || !inside).map(([word]) => word);
  return { words: words.length, missing: words.filter((word) => !lookup.has(word)).sort((a, b) => a.localeCompare(b, "fr")) };
}

export const percent = ({ words, missing }: ReturnType<typeof coverageOf>) => (words ? Math.floor((1 - missing.length / words) * 1000) / 10 : 100);
export const fileCoverage = (file: string) => coverageOf(textsOf(file));

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const files = process.argv.slice(2).length ? process.argv.slice(2).map((file) => resolve(file)) : defaultFiles();
  const absent = files.filter((file) => !existsSync(resolve(root, file)));
  if (absent.length) {
    console.error(`No such file: ${absent.join(", ")}`);
    process.exit(1);
  }
  for (const file of files) {
    const coverage = fileCoverage(file);
    console.log(`${percent(coverage)}%  ${file}  (${coverage.words} words, ${coverage.missing.length} without a meaning)`);
    if (coverage.missing.length) console.log(`  ${coverage.missing.join(" ")}`);
    if (percent(coverage) < ENOUGH) process.exitCode = 1;
  }
}
