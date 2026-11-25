/**
 * Panel v2 holdout runner. Fixed pipeline, no per-photo logic:
 * 1. T1 v2 fast map (cloud, photo): richer schema (panel2.ts), thinking LOW, 1536 px.
 * 2. Confirm questions (icon-only / merged / low confidence) → corrections from
 *    photos/holdout/corrections.json (the owner's answers), applied in code.
 * 3. Recipes call (cloud, text) over the corrected map: 10–15 parameterised recipes.
 * 4. T2 v2 per goal (goals2.json), Paths A, B (device) and C (cloud): match-and-fill with schema
 *    validation and one re-ask; compose-from-controls fallback (labelled), also validated;
 *    then the deterministic rules; then id validation.
 */
import { cloudJson, cloudJsonText } from "./cloud";
import {
  answerGoal,
  writeRecipes,
  applyCorrections,
  confirmQuestions,
  fromRawMap,
  MAP_PROMPT,
  MAP_SCHEMA,
  type Answer as CoreAnswer,
  type AskJson,
  type Corrections,
  type PanelMap,
} from "@panel/core";
import { prepareImage, runTextA, runTextB } from "./paths";
import { median } from "./score";

const first = <T>(g: Record<string, unknown>): T | undefined =>
  Object.values(g)[0] as T | undefined;
const photos = import.meta.glob("../photos/holdout/*.{jpg,jpeg,png,JPG,JPEG,PNG}", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;
interface Goal2 {
  file: string;
  goal: string;
  expected: string[];
  strict: string;
}
const goals: Goal2[] =
  first<Goal2[]>(
    import.meta.glob("../photos/holdout/goals2.json", { eager: true, import: "default" }),
  ) ?? [];
const corrections: Record<string, Corrections> =
  first<Record<string, Corrections>>(
    import.meta.glob("../photos/holdout/corrections.json", { eager: true, import: "default" }),
  ) ?? {};
const base = (p: string) => p.split("/").pop() ?? p;
const urlOf = (file: string) => Object.entries(photos).find(([p]) => base(p) === file)?.[1] ?? "";

type Path = "A" | "B" | "C";
type Answer = CoreAnswer & { path: Path; latencyMs: number; first: boolean };

const byId = (id: string) => document.getElementById(id) as HTMLElement;
const status = (t: string) => (byId("status").textContent = t);
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const sec = (n: number | null | undefined) => (n == null ? "—" : `${(n / 1000).toFixed(1)} s`);
const parseJson = <T>(t: string): T => JSON.parse(t.replace(/^```(?:json)?\s*|\s*```$/g, "")) as T;
async function saveJson(name: string, data: unknown): Promise<void> {
  await fetch(`/__save-json?name=${encodeURIComponent(name)}`, {
    method: "POST",
    body: JSON.stringify(data, null, 2),
  });
}
async function loadJson<T>(name: string): Promise<T | null> {
  try {
    const r = await fetch(`/out/${name}.json?t=${Date.now()}`);
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

/** ?only=<file> limits every step to one photo; ?force=1 re-maps it even if a map exists. */
const ONLY = new URLSearchParams(location.search).get("only");
const FORCE = new URLSearchParams(location.search).get("force") === "1";
const files = [...new Set(goals.map((g) => g.file))].filter((f) => !ONLY || f === ONLY);

// ---------- 1. T1 v2 ----------
async function runMaps(): Promise<void> {
  let firstCall = true;
  for (const file of files) {
    if (!FORCE && (await loadJson(`ho2-t1-${file}`))) continue; // keep maps already made
    status(`T1 v2 · ${file}…`);
    try {
      const image = await prepareImage(urlOf(file), 0, 1536);
      const r = await cloudJson(image, MAP_PROMPT, MAP_SCHEMA, "LOW");
      const map = fromRawMap(parseJson(r.text));
      await saveJson(`ho2-t1-${file}`, { map, fastMs: r.latencyMs, first: firstCall });
      firstCall = false;
    } catch (e) {
      await saveJson(`ho2-t1-error-${file}`, { error: msg(e) });
    }
  }
  status("T1 v2 done. Read the confirm questions below.");
  await renderQuestions();
}

async function renderQuestions(): Promise<void> {
  const out: string[] = [];
  for (const file of files) {
    const t1 = await loadJson<{ map: PanelMap; fastMs: number }>(`ho2-t1-${file}`);
    if (!t1) continue;
    const m = t1.map;
    out.push(
      `## ${file} (${sec(t1.fastMs)}) — ${m.appliance}; display ${m.display.currentValue ?? "—"} ${m.display.unit ?? ""}`,
      ...m.controls.map(
        (c) =>
          `  ${c.id} | ${c.label} | ${c.kind}/${c.group} | ${c.function} | ${c.pressMode}${c.holdSeconds ? ` ${c.holdSeconds}s` : ""} | hold: ${c.holdFunction ?? "-"} | options: ${c.options.join(", ") || "-"} | icon ${c.isIconOnly} | conf ${c.confidence} | merged ${c.mergedOrUncertain}`,
      ),
      "  QUESTIONS:",
      ...confirmQuestions(m).map((q) => `  - [${q.id}] ${q.question}`),
    );
  }
  byId("questions").textContent = out.join("\n");
}

// ---------- 3. corrections + recipes ----------
async function runRecipes(): Promise<void> {
  for (const file of files) {
    const t1 = await loadJson<{ map: PanelMap; fastMs: number; first: boolean }>(`ho2-t1-${file}`);
    if (!t1) continue;
    status(`Recipes · ${file}…`);
    const corrected = applyCorrections(t1.map, corrections[file]);
    try {
      // panel-core's Teach 3: validated, one re-ask, recipes that can't expand are dropped.
      let ms = 0;
      const r = await writeRecipes(corrected, async (system, prompt, schema) => {
        const x = await cloudJsonText(`${system}\n\n${prompt}`, schema);
        ms += x.latencyMs;
        return x.text;
      });
      await saveJson(`ho2-map-${file}`, {
        map: r.map,
        fastMs: t1.fastMs,
        recipesMs: ms,
        reasks: r.reasks,
        dropped: r.dropped,
        first: t1.first,
        corrected: Boolean(corrections[file]),
      });
    } catch (e) {
      await saveJson(`ho2-map-error-${file}`, { error: msg(e) });
    }
  }
  status("Recipes done. Run T2 v2.");
}

// ---------- 4. T2 v2 ----------
/** One timed model call for a path (A: Chrome Prompt API, B: Firebase on-device, C: cloud). */
function askFor(path: Path, spent: { ms: number }): AskJson {
  return async (system, prompt, schema) => {
    if (path === "C") {
      const r = await cloudJsonText(`${system}\n\n${prompt}`, schema);
      spent.ms += r.latencyMs;
      return r.text;
    }
    const r = await (path === "A" ? runTextA : runTextB)(system, prompt, schema);
    spent.ms += r.latencyMs;
    return r.text;
  };
}

/** The whole Ask pipeline is panel-core's answerGoal; the runner only times it. */
async function answer(path: Path, map: PanelMap, goal: string, isFirst: boolean): Promise<Answer> {
  const spent = { ms: 0 };
  const a = await answerGoal(map, goal, askFor(path, spent));
  return { ...a, path, latencyMs: spent.ms, first: isFirst };
}

/** ?set=1 runs the first goal set (goals.json) through the v2 pipeline; default is goals2.json. */
const SET = new URLSearchParams(location.search).get("set") === "1" ? 1 : 2;
const goals1: Goal2[] = (
  first<{ file: string; goal: string; expected: string[] }[]>(
    import.meta.glob("../photos/holdout/goals.json", { eager: true, import: "default" }),
  ) ?? []
).map((g) => ({ ...g, strict: g.expected.join(" → ") }));
const runGoals = SET === 1 ? goals1 : goals;
/** Panel-core runs write to new files so round 2's answers are kept. */
const ROUND = Number(new URLSearchParams(location.search).get("round") ?? "3");
const outName = (file: string) => `ho${ROUND}-s${SET}-t2-${file}`;

async function runT2(paths: readonly Path[]): Promise<void> {
  const firstDone = new Set<Path>();
  for (const g of runGoals.filter((x) => !ONLY || x.file === ONLY)) {
    const saved = await loadJson<{ map: PanelMap }>(`ho2-map-${g.file}`);
    if (!saved) continue;
    const prev = (await loadJson<Partial<Record<Path, Answer>>>(outName(g.file))) ?? {};
    for (const p of paths) {
      if (prev[p] && !prev[p]?.error) continue; // keep answers already made (re-run fills gaps)
      status(`T2 v2 · Path ${p} · ${g.file}…`);
      try {
        prev[p] = await answer(p, saved.map, g.goal, !firstDone.has(p));
      } catch (e) {
        prev[p] = {
          path: p,
          mode: "none",
          recipeId: null,
          fill: null,
          missing: [],
          mismatch: null,
          rawSteps: [],
          steps: [],
          words: [],
          fired: [],
          reasks: 0,
          latencyMs: 0,
          first: !firstDone.has(p),
          error: msg(e),
        };
      }
      firstDone.add(p);
      await saveJson(outName(g.file), prev);
    }
  }
  status("T2 v2 done.");
  await renderAnswers();
}

async function renderAnswers(): Promise<void> {
  const lines: string[] = [];
  const lat: Record<Path, number[]> = { A: [], B: [], C: [] };
  for (const g of runGoals) {
    const a = await loadJson<Partial<Record<Path, Answer>>>(outName(g.file));
    lines.push(`## ${g.file} — "${g.goal}"`, `   expected: ${g.strict}`);
    for (const p of ["A", "B", "C"] as const) {
      const x = a?.[p];
      if (!x) continue;
      if (!x.first && !x.error) lat[p].push(x.latencyMs);
      lines.push(
        `   ${p}: ${x.error ? `ERROR ${x.error} · ` : ""}${x.mode}${x.recipeId ? ` (${x.recipeId} ${JSON.stringify(x.fill)})` : ""}${x.missing.length ? ` missing ${x.missing.join(",")}` : ""}${x.mismatch ? ` mismatch: ${x.mismatch}` : ""} · ${sec(x.latencyMs)} · re-asks ${x.reasks}`,
        `      ${x.words.join(" / ")}`,
        `      rules: ${x.fired.join("; ") || "none"}`,
      );
    }
  }
  lines.unshift(
    `Median latency excl. first: A ${sec(median(lat.A))} · B ${sec(median(lat.B))} · C ${sec(median(lat.C))}`,
  );
  byId("answers").textContent = lines.join("\n");
}

byId("run-maps").onclick = () => void runMaps();
byId("run-recipes").onclick = () => void runRecipes();
byId("run-t2").onclick = () => void runT2(["A", "B", "C"]);
byId("run-t2-device").onclick = () => void runT2(["A", "B"]);
status(
  `Round ${ROUND}, goal set ${SET}: ${runGoals.length} goals, ${files.length} photos, corrections for ${Object.keys(corrections).length} photos.`,
);
void renderQuestions();
void renderAnswers();
