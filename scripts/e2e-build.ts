// Builds the site for the browser tests, unless the build in .next was made from the same files and settings.
// playwright.config.ts runs it. To build anyway: E2E_REBUILD=1 npm run test:e2e. CI always builds.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

type Env = Record<string, string | undefined>;

/** Files that can't change what the site does. Every other file counts, so a new folder is never forgotten. */
const LEFT_OUT = [
  /^(e2e|reference|supabase|\.github|\.claude)\//,
  /^docs\/(?!course\/)/,
  /^(README|AGENTS)\.md$/,
  /^(playwright|eslint|vitest)\.config\.m?[jt]s$/,
  /\.test\.tsx?$/,
];
/** What the build and Next.js may read from the environment. */
const SETTINGS = /^(NEXT_|__NEXT|SUPABASE_|VERCEL|TURBO|BROWSERSLIST|SITE_URL$|NODE_ENV$|NODE_OPTIONS$)/;

type Inputs = Record<string, string>;

/** All that goes into the build, each with a hash of its content. */
export function readInputs(root: string, env: Env): Inputs {
  // Only the ignore rules of the repository: what a person ignores for themselves can still be imported.
  const listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-per-directory=.gitignore"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const files = new Set(listed.split("\0").filter((name) => name && !LEFT_OUT.some((pattern) => pattern.test(name))));
  // Git ignores these, and the build reads them. The second one says which packages are installed.
  for (const name of readdirSync(root)) if (name.startsWith(".env")) files.add(name);
  files.add("node_modules/.package-lock.json");

  const hash = (content: string | Buffer) => createHash("sha256").update(content).digest("hex");
  const inputs: Inputs = { "the version of Node": hash(`${process.version} ${process.platform} ${process.arch}`) };
  for (const name of Object.keys(env)) if (SETTINGS.test(name)) inputs[`the setting ${name}`] = hash(env[name] ?? "");
  for (const name of files) {
    const path = join(root, name);
    // Git still lists a file that was deleted and not committed.
    if (existsSync(path)) inputs[name] = hash(readFileSync(path));
  }
  return inputs;
}

/** What was changed, added or removed. */
const differences = (a: Inputs, b: Inputs) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((name) => a[name] !== b[name]);

const stampPath = (root: string) => join(root, ".next/e2e-build.json");

/** Which build is in .next. Every build has its own id and time, so one made by another command isn't taken for ours. */
function currentBuild(root: string): string | undefined {
  const path = join(root, ".next/BUILD_ID");
  return existsSync(path) ? `${readFileSync(path, "utf8")} ${statSync(path).mtimeMs}` : undefined;
}

/** Why the build in .next won't do. Nothing when it will. */
function reasonToBuild(root: string, env: Env, inputs: Inputs): string | undefined {
  if (env.CI) return "CI always builds";
  if (env.E2E_REBUILD) return "E2E_REBUILD is set";
  let stamp: { build: string; inputs: Inputs };
  try {
    stamp = JSON.parse(readFileSync(stampPath(root), "utf8"));
    if (!stamp.build || !stamp.inputs) throw new Error();
  } catch {
    return "there is no finished build for the browser tests";
  }
  if (stamp.build !== currentBuild(root)) return "another command made the last build";
  const changed = differences(stamp.inputs, inputs);
  if (changed.length) return `changed: ${changed.slice(0, 5).join(", ")}${changed.length > 5 ? ` and ${changed.length - 5} more` : ""}`;
}

/** Leaves an up-to-date build in .next. `build` makes one, is told why, and returns its exit code, which this passes on. */
export function prepare(root: string, env: Env, build: (reason: string) => number): { reused: boolean; status: number } {
  const before = readInputs(root, env);
  const reason = reasonToBuild(root, env, before);
  if (!reason) return { reused: true, status: 0 };

  rmSync(stampPath(root), { force: true });
  const status = build(reason);
  const made = currentBuild(root);
  if (status === 0 && made) {
    // A file that changed during the build may be in it or not, so such a build is used once and never again.
    const meanwhile = differences(before, readInputs(root, env));
    if (meanwhile.length) console.error(`Changed during the build, so the next run builds again: ${meanwhile.slice(0, 5).join(", ")}`);
    else writeFileSync(stampPath(root), JSON.stringify({ build: made, inputs: before }));
  }
  return { reused: false, status };
}

if (import.meta.main) {
  // On stderr, because Playwright hides what its server writes to stdout.
  const { reused, status } = prepare(process.cwd(), process.env, (reason) => {
    console.error(`Building the site for the browser tests (${reason}).`);
    return spawnSync("npm", ["run", "build"], { stdio: "inherit" }).status ?? 1;
  });
  if (reused) console.error("Nothing changed since the last build for the browser tests: using it again.");
  process.exit(status);
}
