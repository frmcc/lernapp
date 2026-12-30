import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Local directories that are not part of the app:
    "scratchpad-review/**",
    "uploads/**",
    ".claude/**",
    // Retired code kept as text, never built (legacy/v1/README.md).
    "legacy/**",
  ]),
  {
    // An Obsidian plugin is CommonJS by Obsidian's contract: it loads main.js as it is, and
    // `require("obsidian")` is its one import (docs/concepts-obsidian.md).
    files: ["public/obsidian/**/*.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
]);

export default eslintConfig;
