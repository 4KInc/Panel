import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

/** Dev-only: POST /__save-results writes RESULTS.md next to this file. Localhost only. */
function saveResults(): Plugin {
  return {
    name: "save-results",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__save-results", (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end();
          return;
        }
        let body = "";
        req.on("data", (chunk: Buffer) => {
          body += chunk.toString("utf8");
          if (body.length > 2_000_000) req.destroy();
        });
        req.on("end", () => {
          // Body: { panel: string | null, sink: string | null }. Each section is kept in its own
          // file so a later run of one idea never wipes the other.
          const dir = import.meta.dirname;
          const parsed = JSON.parse(body) as { panel?: string | null; sink?: string | null };
          for (const idea of ["panel", "sink"] as const) {
            const md = parsed[idea];
            if (md) writeFileSync(resolve(dir, `results-${idea}.md`), md);
          }
          const read = (f: string) =>
            existsSync(resolve(dir, f)) ? readFileSync(resolve(dir, f), "utf8") : "";
          writeFileSync(
            resolve(dir, "RESULTS.md"),
            [
              "# Vision spike — results",
              "",
              "Paths: A = Chrome Prompt API directly · B = Firebase AI Logic ONLY_ON_DEVICE · C = Firebase AI Logic ONLY_IN_CLOUD.",
              "",
              read("results-panel-summary.md"),
              read("results-panel.md"),
              read("results-sink.md") || "## Under the Sink\n\n_Not run yet._\n",
            ].join("\n"),
          );
          res.end("saved");
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [saveResults()],
  // Reuse the web app's git-ignored .env.local (VITE_APPCHECK_DEBUG_TOKEN) for optional Path C.
  envDir: resolve(import.meta.dirname, "../../apps/web"),
  server: { port: 5174, strictPort: true, host: "localhost" },
});
