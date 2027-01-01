// Runs the smoke set of the browser tests (e2e/smoke.list), alone or together with every test of some areas.
// Usage: npm run test:e2e:smoke
//        npm run test:e2e:area -- <area>... [options of playwright test]
// An area is the name of a spec file, or its first part: "start" also runs start-writing.spec.ts.
// With --print it shows the list of tests and runs nothing.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const [mode, ...args] = process.argv.slice(2);
const firstOption = args.findIndex((arg) => arg.startsWith("-"));
const areas = firstOption < 0 ? args : args.slice(0, firstOption);
const options = firstOption < 0 ? [] : args.slice(firstOption);

const specs = readdirSync("e2e").filter((name) => name.endsWith(".spec.ts"));
const names = specs.map((name) => name.replace(".spec.ts", ""));
if (mode === "smoke" ? areas.length : mode !== "area" || !areas.length) {
  fail(`Usage: npm run test:e2e:smoke, or npm run test:e2e:area -- <area>...\nAreas: ${names.join(", ")}`);
}

const smoke = readFileSync("e2e/smoke.list", "utf8").split("\n").filter((line) => line.trim() && !line.startsWith("#"));
// Playwright says nothing of a line that fits no test, so a renamed test would drop out of the set unseen.
for (const line of smoke) {
  const [file, ...titles] = line.split("›").map((part) => part.trim());
  const source = specs.includes(file) ? readFileSync(join("e2e", file), "utf8") : "";
  if (!titles.length || !titles.every((title) => source.includes(`("${title}"`))) {
    fail(`e2e/smoke.list names a test that doesn't exist (renamed?): ${line}`);
  }
}

const chosen = areas.flatMap((area) => {
  const found = names.filter((name) => name === area || name.startsWith(`${area}-`));
  if (!found.length) fail(`No area "${area}". Areas: ${names.join(", ")}`);
  return found.map((name) => `${name}.spec.ts`);
});
const list = [...new Set([...chosen, ...smoke])].join("\n") + "\n";

if (options.includes("--print")) {
  process.stdout.write(list);
} else {
  const folder = mkdtempSync(join(tmpdir(), "e2e-tests-"));
  writeFileSync(join(folder, "tests.list"), list);
  const cli = "node_modules/@playwright/test/cli.js";
  const result = spawnSync(process.execPath, [cli, "test", "--test-list", join(folder, "tests.list"), ...options], { stdio: "inherit" });
  rmSync(folder, { recursive: true });
  process.exitCode = result.status ?? 1;
}
