// Robustness harness: score a run and write docs/ROBUSTNESS.md.
//
//   node tools/robustness/report.mjs [run.jsonl ...]     (default: the newest full run in out/)
//
// Scoring (honest by construction):
// - An ask passes only if its answer matches one of the goal's "accept" entries (goals.json).
// - A goal's pass rate is over all its runs; "lowest run" is the worst of run 1, run 2, run 3
//   across every goal, and the headline number is always that lowest run, never the average.
// - Any Scan that fails counts every ask for that photo as failed.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..");

// ---------- matching ----------
const norm = (s) => String(s).toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A word or phrase as a whole token in the step text ("1" never matches "10", "Start" matches "Start/Pause"). */
export function hasToken(text, tok) {
  const t = norm(tok);
  if (!t) return false;
  return new RegExp(`(^|[^\\p{L}\\p{N}])${esc(t)}($|[^\\p{L}\\p{N}])`, "u").test(norm(text));
}
/** "A|B" = either; "A & B" = both in the same step. */
export function entryMatches(entry, step) {
  return entry.split("|").some((alt) => alt.split(" & ").every((part) => hasToken(step, part)));
}
/** Does one answer pass one goal? */
export function passes(goal, ask) {
  if (!ask || !ask.ok) return false;
  for (const acc of goal.accept) {
    if (acc === "cant" && ask.noAnswer === "cant") return true;
    if (acc === "missing" && ask.noAnswer === "missing") return true;
    if (acc === "question" && (ask.questions?.length ?? 0) > 0) return true;
    if (Array.isArray(acc)) {
      const steps = ask.steps ?? [];
      if (steps.length === acc.length && acc.every((e, i) => entryMatches(e, steps[i])))
        return true;
    }
  }
  return false;
}

// ---------- stats ----------
const pct = (n, d) => (d ? Math.round((100 * n) / d) : 0);
const quantile = (xs, q) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)];
};
const secs = (ms) => (ms === null ? "–" : `${(ms / 1000).toFixed(1)} s`);

export function score(lines, manifest) {
  const scans = new Map();
  const asks = [];
  for (const l of lines) {
    if (l.type === "scan") scans.set(l.key, l);
    if (l.type === "ask") asks.push(l);
  }
  const rows = [];
  for (const p of manifest.photos) {
    for (const g of p.goals) {
      const mine = asks.filter((a) => a.key === p.key && a.goal === g.goal);
      for (const a of mine) rows.push({ p, g, a, pass: passes(g, a) });
    }
  }
  return { scans, rows };
}

function group(rows, keyOf) {
  const m = new Map();
  for (const r of rows)
    for (const k of [keyOf(r)].flat()) {
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(r);
    }
  return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
}

function line(name, rs) {
  const reps = [...new Set(rs.map((r) => r.a.rep))].sort();
  const byRep = reps.map((k) => {
    const x = rs.filter((r) => r.a.rep === k);
    return pct(x.filter((r) => r.pass).length, x.length);
  });
  const ms = rs.filter((r) => r.a.ok).map((r) => r.a.ms);
  const paths = {};
  for (const r of rs)
    paths[r.a.ok ? r.a.path : "error"] = (paths[r.a.ok ? r.a.path : "error"] ?? 0) + 1;
  const pathText = Object.entries(paths)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k} ${pct(v, rs.length)}%`)
    .join(", ");
  const goals = new Set(rs.map((r) => `${r.p.key}|${r.g.goal}`)).size;
  return `| ${name} | ${goals} | ${pct(rs.filter((r) => r.pass).length, rs.length)}% | **${Math.min(...byRep)}%** | ${secs(quantile(ms, 0.5))} | ${secs(quantile(ms, 0.95))} | ${pathText} |`;
}

const HEAD =
  "| | Goals | Pass rate | Lowest run | p50 | p95 | Answer path |\n|---|---:|---:|---:|---:|---:|---|";

export function render({ rows, scans }, manifest, meta) {
  const units = new Set(manifest.photos.map((p) => `${p.continent}|${p.unit}`));
  const langs = new Set(manifest.photos.map((p) => p.language).filter((l) => l !== "Icons only"));
  const conts = new Set(manifest.photos.map((p) => p.continent));
  const allMs = rows.filter((r) => r.a.ok).map((r) => r.a.ms);
  const reps = [...new Set(rows.map((r) => r.a.rep))].sort();
  const lowest = Math.min(
    ...reps.map((k) => {
      const x = rows.filter((r) => r.a.rep === k);
      return pct(x.filter((r) => r.pass).length, x.length);
    }),
  );
  const scanOk = manifest.photos.filter((p) => scans.get(p.key)?.ok).length;
  const okScans = manifest.photos.map((p) => scans.get(p.key)).filter((s) => s?.ok);
  const scanMs = okScans.map((s) => s.mapMs);
  const turned = okScans.filter((s) => s.rotated).length;
  const out = [];
  out.push("# Robustness");
  out.push("");
  out.push(
    `Tested on **${units.size} real appliances** (${manifest.photos.length} photos), **${langs.size} printed language${langs.size === 1 ? "" : "s"}** plus icon-only panels, **${conts.size} continent${conts.size === 1 ? "" : "s"}**. ` +
      `Every goal asked ${reps.length}× on the same saved map. **Lowest run: ${lowest}%** of answers correct` +
      ` (p50 ${secs(quantile(allMs, 0.5))}, p95 ${secs(quantile(allMs, 0.95))}).`,
  );
  out.push("");
  out.push(
    `Run: ${meta.when}. Web app (dev server, this commit's code) in desktop Chrome: on-device Gemini Nano first, the cloud answer only when on-device AI was missing or stalled (recorded as the answer path). ` +
      `Scan: the real Scan (cloud), Quick check skipped, no tasks typed by a person. ${scanOk}/${manifest.photos.length} Scans succeeded (map on screen: p50 ${secs(quantile(scanMs, 0.5))}, p95 ${secs(quantile(scanMs, 0.95))}; the how-tos are written after that, in the background)${turned ? `; ${turned} sideways photo${turned === 1 ? " was" : "s were"} turned upright` : ""}. ` +
      "Made with `tools/robustness` (see its README). Goals and expected answers were written before the run and are kept with the photos (git-ignored).",
  );
  out.push("");
  out.push(
    "How to read it: a goal passes only if the steps match an accepted answer exactly (same steps, same order) or, for goals the appliance can't do or that need a question, if it says so. **Lowest run** is the worst of the repeated runs; it is the number we quote, never the average.",
  );
  out.push("");
  const section = (title, keyOf) => {
    out.push(`## By ${title}`);
    out.push("");
    out.push(HEAD);
    for (const [k, rs] of group(rows, keyOf)) out.push(line(k, rs));
    out.push("");
  };
  out.push("## Overall");
  out.push("");
  out.push(HEAD);
  out.push(line("All goals", rows));
  out.push("");
  section("language", (r) => r.p.language);
  section("continent", (r) => r.p.continent);
  section("appliance type", (r) => r.p.appliance);
  section("control type", (r) => r.g.controls);
  if (meta.compare) out.push(...meta.compare, "");
  out.push("## Where it fails");
  out.push("");
  const fails = group(
    rows.filter((r) => !r.pass),
    (r) => `${r.p.name}: “${r.g.goal}”`,
  );
  if (!fails.length) out.push("Nothing failed in this run.");
  for (const [k, rs] of fails) {
    const total = rows.filter((r) => `${r.p.name}: “${r.g.goal}”` === k).length;
    const a = rs[0].a;
    const got = !a.ok
      ? `error: ${a.error}`
      : a.noAnswer
        ? `said “${(a.words ?? [])[0] ?? a.noAnswer}”`
        : (a.questions?.length ?? 0)
          ? "asked a question"
          : (a.steps ?? []).join(" → ") || "no steps";
    out.push(`- ${k} — failed ${rs.length}/${total}. Got: ${got}`);
  }
  const scanFails = manifest.photos.filter((p) => !scans.get(p.key)?.ok);
  for (const p of scanFails)
    out.push(`- Scan failed: ${p.name} (${scans.get(p.key)?.error ?? "not run"})`);
  out.push("");
  if (meta.skipped?.length) {
    out.push("Not counted: " + meta.skipped.map((s) => `${s.folder} (${s.why})`).join("; ") + ".");
    out.push("");
  }
  return out.join("\n");
}

// ---------- CLI ----------
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const outDir = join(here, "out");
  const files = process.argv.slice(2).length
    ? process.argv.slice(2)
    : [
        join(
          outDir,
          readdirSync(outDir)
            .filter((f) => f.startsWith("run-") && f.endsWith(".jsonl"))
            .sort()
            .filter((f) => readFileSync(join(outDir, f), "utf8").includes('"type":"end"'))
            .pop(),
        ),
      ];
  const lines = files.flatMap((f) =>
    readFileSync(f, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l)),
  );
  const manifest = await (await fetch("http://127.0.0.1:8766/manifest")).json();
  const start = lines.find((l) => l.type === "start");
  const keys = new Set(
    lines.filter((l) => l.type === "scan" || l.type === "ask").map((l) => l.key),
  );
  manifest.photos = manifest.photos.filter((p) => keys.has(p.key));
  const s = score(lines, manifest);
  // Before/after: BASELINE=<run.jsonl> scores an earlier run with the same answer keys, on the
  // photos both runs share (EXCLUDE=key,key drops photos that run can't be scored on).
  let compare;
  if (process.env.BASELINE) {
    const base = readFileSync(process.env.BASELINE, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
    const excluded = new Set((process.env.EXCLUDE ?? "").split(",").filter(Boolean));
    const baseKeys = new Set(base.filter((l) => l.type === "ask").map((l) => l.key));
    const shared = {
      ...manifest,
      photos: manifest.photos.filter((p) => baseKeys.has(p.key) && !excluded.has(p.key)),
    };
    const lowestOf = (rows) => {
      const reps = [...new Set(rows.map((r) => r.a.rep))];
      return reps.length
        ? Math.min(
            ...reps.map((k) => {
              const x = rows.filter((r) => r.a.rep === k);
              return pct(x.filter((r) => r.pass).length, x.length);
            }),
          )
        : 0;
    };
    const b = score(base, shared).rows;
    const a = score(lines, shared).rows;
    const types = [...new Set(a.flatMap((r) => r.g.controls))];
    const label = process.env.BASELINE_LABEL ?? "before";
    compare = [
      "## Before and after the fixes",
      "",
      `Same ${shared.photos.length} photos, same goals and answer keys, both runs scored by this script (lowest run). Before: ${label}.` +
        (excluded.size
          ? ` Not compared: ${excluded.size} photos the earlier run can't be scored on (see below).`
          : ""),
      "",
      "| | Before | After |\n|---|---:|---:|",
      `| All goals | **${lowestOf(b)}%** | **${lowestOf(a)}%** |`,
      ...types.map(
        (t) =>
          `| ${t} | ${lowestOf(b.filter((r) => r.g.controls.includes(t)))}% | ${lowestOf(a.filter((r) => r.g.controls.includes(t)))}% |`,
      ),
    ];
    if (process.env.COMPARE_NOTE) compare.push("", process.env.COMPARE_NOTE);
  }
  const md = render(s, manifest, {
    when: start?.at?.slice(0, 16).replace("T", " ") + " UTC",
    skipped: manifest.skipped,
    compare,
  });
  const dest = process.env.ROBUSTNESS_OUT ?? join(repo, "docs", "ROBUSTNESS.md");
  writeFileSync(dest, md + "\n");
  console.log(md);
}
