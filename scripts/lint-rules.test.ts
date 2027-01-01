import { ESLint } from "eslint";
import { expect, test } from "vitest";

const eslint = new ESLint();
const RULE = "@typescript-eslint/no-restricted-imports";
async function refused(filePath: string, code: string): Promise<boolean> {
  const [{ messages }] = await eslint.lintText(code, { filePath });
  expect(messages.filter(({ fatal }) => fatal)).toEqual([]);
  return messages.some(({ ruleId }) => ruleId === RULE);
}

// The first call loads the whole configuration, which is slow on a busy machine.
test("the course's schema is imported for its types only, however its path is written", { timeout: 60_000 }, async () => {
  const beside = "content/course/sample.ts";
  const below = "content/course/lessons/sample.ts";
  const app = "components/course/sample.tsx";
  const ways = [
    [beside, "./schema"], [beside, "./schema.ts"], [below, "../schema"], [below, "../schema.ts"], [beside, "@/content/course/schema"],
    [app, "@/content/course/schema"], [app, "../../content/course/schema"],
  ];
  for (const [file, path] of ways) {
    expect(await refused(file, `import { lessonSchema } from "${path}";\nexport const x = lessonSchema;\n`), `${file} ${path}`).toBe(true);
    expect(await refused(file, `import type { LessonFile } from "${path}";\nexport type X = LessonFile;\n`), `${file} ${path}, type`).toBe(false);
  }
  // Tests don't reach the browser, and another file of that name is not this one.
  expect(await refused("content/course/sample.test.ts", 'import { lessonSchema } from "./schema";\nexport const x = lessonSchema;\n')).toBe(false);
  expect(await refused("lib/account/sample.ts", 'import { schema } from "./schema";\nexport const x = schema;\n')).toBe(false);
});
