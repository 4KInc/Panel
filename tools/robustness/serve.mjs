// Robustness harness: local file server for the browser runner (runner.ts).
//
//   node tools/robustness/serve.mjs [folder ...]
//
// Folders default to every ~/Documents/pixel-photos* folder. Each needs a goals.json (see README);
// a folder whose goals.json says "skip" is listed as skipped. Serves the photos and goals to
// the local dev servers (http://localhost:517x) only, and writes what the runner sends to tools/robustness/out/ (git-ignored:
// maps and answers are transcribed from real photos).
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "out");
mkdirSync(join(out, "maps"), { recursive: true });

const docs = join(homedir(), "Documents");
const folders = process.argv.slice(2).length
  ? process.argv.slice(2).map((f) => resolve(f))
  : readdirSync(docs)
      .filter((f) => f.startsWith("pixel-photos"))
      .map((f) => join(docs, f))
      .sort();

function manifest() {
  const photos = [];
  const skipped = [];
  for (const dir of folders) {
    const folder = basename(dir);
    const gp = join(dir, "goals.json");
    if (!existsSync(gp)) {
      skipped.push({ folder, why: "no goals.json" });
      continue;
    }
    const g = JSON.parse(readFileSync(gp, "utf8"));
    if (g.skip) {
      skipped.push({ folder, why: g.skip });
      continue;
    }
    for (const p of g.photos ?? []) {
      photos.push({
        key: `${folder}/${p.file}`,
        folder,
        file: p.file,
        name: p.name,
        unit: p.unit ?? p.name,
        appliance: p.appliance,
        language: p.language ?? g.language ?? "unknown",
        continent: p.continent ?? g.continent ?? "unknown",
        goals: p.goals,
      });
    }
  }
  return { photos, skipped };
}

const safe = (key) => key.replace(/[^A-Za-z0-9._-]+/g, "__");
const stamp = () => join(out, `run-${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`);
// One file per run: a new one each time the runner says "start".
let runFile = stamp();

createServer((req, res) => {
  const origin = req.headers.origin ?? "";
  if (/^http:\/\/localhost:517\d$/.test(origin))
    res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  const url = new URL(req.url ?? "/", "http://x");
  const key = url.searchParams.get("key") ?? "";
  if (req.method === "GET" && url.pathname === "/manifest") {
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify(manifest()));
  }
  if (req.method === "GET" && url.pathname === "/photo") {
    const p = manifest().photos.find((x) => x.key === key);
    const dir = p && folders.find((d) => basename(d) === p.folder);
    if (!p || !dir) return res.writeHead(404).end();
    return res.end(readFileSync(join(dir, p.file)));
  }
  if (req.method === "GET" && url.pathname === "/map") {
    const f = join(out, "maps", `${safe(key)}.json`);
    if (!existsSync(f)) return res.writeHead(404).end();
    res.setHeader("Content-Type", "application/json");
    return res.end(readFileSync(f));
  }
  if (req.method === "POST" && (url.pathname === "/map" || url.pathname === "/log")) {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (url.pathname === "/map") writeFileSync(join(out, "maps", `${safe(key)}.json`), body);
      else {
        if (body.includes('"type":"start"')) runFile = stamp();
        appendFileSync(runFile, body.trim() + "\n");
      }
      res.end("ok");
    });
    return;
  }
  res.writeHead(404).end();
}).listen(8766, "127.0.0.1", () => {
  const m = manifest();
  console.log(
    `robustness: ${m.photos.length} photos, ${m.skipped.length} folders skipped → ${runFile}`,
  );
});
