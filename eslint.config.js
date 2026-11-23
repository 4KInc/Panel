// @ts-check
import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/coverage/**",
      "apps/android/**",
      "eval/results/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    // Node scripts (seed generator, eval tooling) may use Node globals and print progress.
    files: ["**/*.mjs", "eval/**/*.ts"],
    languageOptions: {
      globals: { console: "readonly", process: "readonly" },
    },
    rules: { "no-console": "off" },
  },
  {
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "no-console": ["error", { allow: ["warn", "error"] }],
    },
  },
);
