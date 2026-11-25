import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

const SECTIONS = [
  "panel",
  "sink",
  "t1",
  "t2",
  "t3",
  "t1speed",
  "t3r2a",
  "t3r2b",
  "holdout",
] as const;

/** Dev-only: POST /__save-json?name=… writes out/<name>.json (T1 maps, T3 transcriptions). */
function saveJson(): Plugin {
  return {
    name: "save-json",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__save-json", (req, res) => {
        const name = new URL(req.url ?? "", "http://localhost").searchParams.get("name") ?? "";
        if (req.method !== "POST" || !/^[a-z0-9._-]+$/i.test(name)) {
          res.statusCode = 400;
          res.end();
          return;
        }
        let body = "";
        req.on("data", (chunk: Buffer) => {
          body += chunk.toString("utf8");
          if (body.length > 2_000_000) req.destroy();
        });
        req.on("end", () => {
          const dir = resolve(import.meta.dirname, "out");
          mkdirSync(dir, { recursive: true });
          writeFileSync(resolve(dir, `${name}.json`), body);
          res.end("saved");
        });
      });
    },
  };
}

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
          const parsed = JSON.parse(body) as Record<string, string | null | undefined>;
          for (const idea of SECTIONS) {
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
              "# Flipped hybrid (cloud vision once, on-device reasoning)",
              "",
              read("results-t1.md") || "## T1 — Panel map (cloud vision)\n\n_Not run yet._\n",
              read("results-t1speed.md"),
              read("results-t2.md") || "## T2 — Panel reasoning (on-device)\n\n_Not run yet._\n",
              read("results-holdout.md"),
              read("results-t3.md") ||
                "## T3 — Sink label transcription (cloud vision)\n\n_Not run yet._\n",
              read("results-t3r2a.md"),
              read("results-t3r2b.md"),
              read("results-notes.md"),
            ].join("\n"),
          );
          res.end("saved");
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [saveResults(), saveJson()],
  // Reuse the web app's git-ignored .env.local (VITE_APPCHECK_DEBUG_TOKEN) for optional Path C.
  envDir: resolve(import.meta.dirname, "../../apps/web"),
  server: { port: 5174, strictPort: true, host: "localhost" },
});
