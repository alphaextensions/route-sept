import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const courseBundle = {
  group: ["**/bundle.json"],
  message: "Only lib/course/content.ts reads the bundle: it holds the premium lessons.",
};
const courseSchema = {
  group: ["**/course/schema", "**/course/schema.ts"],
  allowTypeImports: true,
  message: "It brings Zod to the browser. Import types with `import type`, and isMarked from content/course/steps.",
};

/** The same file, as those beside it and below it write it. */
const nearCourseSchema = { ...courseSchema, group: ["./schema", "./schema.ts", "../schema", "../schema.ts"] };
const noImports = (...patterns) => ({ "@typescript-eslint/no-restricted-imports": ["error", { patterns }] });

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{ts,tsx}"],
    ignores: ["lib/course/content.ts", "scripts/**"],
    rules: noImports(courseBundle, courseSchema),
  },
  {
    files: ["content/course/**/*.{ts,tsx}"],
    ignores: ["**/*.test.ts"],
    rules: noImports(courseBundle, courseSchema, nearCourseSchema),
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Starter material kept for reference, not part of the app.
    "reference/**",
  ]),
]);

export default eslintConfig;
