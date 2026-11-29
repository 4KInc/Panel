// @ts-check
import js from "@eslint/js";
import tseslint from "typescript-eslint";

/**
 * Panel uses no analytics or telemetry of any kind. These imports are banned everywhere;
 * apps/web/test/noAnalytics.test.ts also checks this rule fires and scans the sources/dependencies.
 */
export const BANNED_TELEMETRY_IMPORTS = {
  paths: [
    { name: "firebase/analytics", message: "No analytics: Panel collects no usage data." },
    { name: "@firebase/analytics", message: "No analytics: Panel collects no usage data." },
    { name: "firebase/performance", message: "No telemetry: Panel collects no usage data." },
    { name: "@firebase/performance", message: "No telemetry: Panel collects no usage data." },
  ],
  patterns: [
    {
      group: [
        "firebase/analytics/*",
        "@firebase/analytics*",
        "@firebase/performance*",
        "@vercel/analytics*",
        "@vercel/speed-insights*",
        "@sentry/*",
        "@datadog/*",
        "@amplitude/*",
        "@segment/*",
        "@newrelic/*",
        "posthog-js*",
        "mixpanel*",
        "react-ga*",
        "ga-4-react*",
        "logrocket*",
        "@fullstory/*",
        "@bugsnag/*",
        "hotjar*",
        "@hotjar/*",
      ],
      message: "No analytics or telemetry: Panel collects no usage data.",
    },
  ],
};

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/coverage/**",
      "apps/android/**",
      "firebase/public/**",
      "design/mockups/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    // Node scripts (seed generator, eval tooling) may use Node globals and print progress.
    files: ["**/*.mjs", "eval/**/*.ts"],
    languageOptions: {
      globals: { console: "readonly", process: "readonly", fetch: "readonly", URL: "readonly" },
    },
    rules: { "no-console": "off" },
  },
  {
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "no-console": ["error", { allow: ["warn", "error"] }],
      "no-restricted-imports": ["error", BANNED_TELEMETRY_IMPORTS],
      // Model and map text must never be rendered as HTML.
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: "Never render HTML from strings (model or map text could contain markup).",
        },
        {
          selector:
            "AssignmentExpression > MemberExpression[property.name=/^(innerHTML|outerHTML)$/]",
          message: "Never assign innerHTML/outerHTML.",
        },
        {
          selector: "CallExpression[callee.property.name='insertAdjacentHTML']",
          message: "Never insert HTML from strings.",
        },
      ],
    },
  },
);
