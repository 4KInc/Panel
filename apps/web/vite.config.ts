import preact from "@preact/preset-vite";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { defineConfig } from "vitest/config";

// @firebase/ai lists its "node" export before "browser", so vitest would load the Node build, which
// has no on-device adapter. Point tests at the browser build Chrome actually runs.
const require = createRequire(import.meta.url);
const firebaseAiBrowser = join(
  dirname(
    require.resolve("@firebase/ai/package.json", {
      paths: [dirname(require.resolve("firebase/package.json"))],
    }),
  ),
  "dist/esm/index.esm.js",
);

export default defineConfig({
  plugins: [preact()],
  resolve: { conditions: ["browser", "module", "import", "default"] },
  server: { port: 5173, strictPort: true },
  test: {
    environment: "happy-dom",
    // Load Firebase's BROWSER build in tests (the Node build has no on-device adapter at all),
    // so the no-cloud tests exercise the same code Chrome runs.
    server: { deps: { inline: [/firebase/, /@firebase\//] } },
    include: ["test/**/*.test.{ts,tsx}"],
    alias: [{ find: /^@firebase\/ai$/, replacement: firebaseAiBrowser }],
    setupFiles: ["test/setup.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/main.tsx", "src/vite-env.d.ts", "src/firebase/config.ts"],
      reporter: ["text", "json-summary"],
      thresholds: { lines: 85, functions: 80, branches: 75, statements: 85 },
    },
  },
});
