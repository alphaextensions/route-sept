import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": path("."),
      // Outside the Next.js server build, `server-only` throws on import.
      "server-only": path("./node_modules/server-only/empty.js"),
    },
  },
  test: { exclude: [...configDefaults.exclude, "reference/**", "e2e/**"] },
});
