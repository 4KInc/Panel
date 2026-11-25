import preact from "@preact/preset-vite";
import { defineConfig } from "vitest/config";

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
