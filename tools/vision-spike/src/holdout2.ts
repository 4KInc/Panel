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
  applyCorrections,
  applyRules,
  canonicalize2,
  cleanRecipes,
  composePrompt,
  composeSchema,
  confirmQuestions,
  expandRecipe,
  fromRawMap2,
  MATCH_SYSTEM,
  matchPrompt,
  matchSchema,
  recipesPrompt2,
  recipesSchema2,
  SAFETY_LINE,
  stepWords,
  T1V2_PROMPT,
  T1V2_SCHEMA,
  validateCompose,
  validateFill,
  type Corrections,
  type Fill,
  type Map2,
  type Recipe,
  type Step2,
} from "./panel2";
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
interface Answer {
  path: Path;
  mode: "recipe" | "fallback" | "none";
  recipeId: string | null;
  fill: Fill | null;
  missing: string[];
  rawSteps: Step2[];
  steps: Step2[];
  words: string[];
  fired: string[];
  reasks: number;
  latencyMs: number;
  first: boolean;
  error?: string;
}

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

const files = [...new Set(goals.map((g) => g.file))];

// ---------- 1. T1 v2 ----------
async function runMaps(): Promise<void> {
  let firstCall = true;
  for (const file of files) {
    if (await loadJson(`ho2-t1-${file}`)) continue; // keep maps already made
    status(`T1 v2 · ${file}…`);
    try {
      const image = await prepareImage(urlOf(file), 0, 1536);
      const r = await cloudJson(image, T1V2_PROMPT, T1V2_SCHEMA, "LOW");
      const map = fromRawMap2(parseJson(r.text));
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
    const t1 = await loadJson<{ map: Map2; fastMs: number }>(`ho2-t1-${file}`);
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
    const t1 = await loadJson<{ map: Map2; fastMs: number; first: boolean }>(`ho2-t1-${file}`);
    if (!t1) continue;
    status(`Recipes · ${file}…`);
    const corrected = applyCorrections(t1.map, corrections[file]);
    try {
      const r = await cloudJsonText(recipesPrompt2(corrected), recipesSchema2(corrected));
      const recipes = cleanRecipes(
        corrected,
        parseJson<{ recipes: Recipe[] }>(r.text).recipes ?? [],
      );
      const map = canonicalize2({ ...corrected, recipes });
      await saveJson(`ho2-map-${file}`, {
        map,
        fastMs: t1.fastMs,
        recipesMs: r.latencyMs,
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
async function ask(
  path: Path,
  system: string,
  prompt: string,
  schema: object,
): Promise<{ text: string; ms: number }> {
  if (path === "C") {
    const r = await cloudJsonText(`${system}\n\n${prompt}`, schema);
    return { text: r.text, ms: r.latencyMs };
  }
  const r = await (path === "A" ? runTextA : runTextB)(system, prompt, schema);
  return { text: r.text, ms: r.latencyMs };
}

/** Call, validate in code, re-ask once with the error. */
async function askValid<T>(
  path: Path,
  system: string,
  prompt: string,
  schema: object,
  validate: (o: unknown) => string | null,
): Promise<{ value: T | null; ms: number; reasks: number; error?: string }> {
  let ms = 0;
  let last = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const p =
      attempt === 0
        ? prompt
        : `${prompt}\n\nYour previous answer was rejected: ${last}. Answer again, following the format exactly.`;
    const r = await ask(path, system, p, schema);
    ms += r.ms;
    let parsed: unknown;
    try {
      parsed = parseJson(r.text);
    } catch {
      last = "not valid JSON";
      continue;
    }
    const err = validate(parsed);
    if (!err) return { value: parsed as T, ms, reasks: attempt };
    last = err;
  }
  return { value: null, ms, reasks: 1, error: last };
}

const COMPOSE_SYSTEM =
  "You help a person use an appliance. You list the exact controls to press, in order. Answer with JSON only.";

async function answer(path: Path, map: Map2, goal: string, isFirst: boolean): Promise<Answer> {
  const a: Answer = {
    path,
    mode: "none",
    recipeId: null,
    fill: null,
    missing: [],
    rawSteps: [],
    steps: [],
    words: [],
    fired: [],
    reasks: 0,
    latencyMs: 0,
    first: isFirst,
  };
  const m = await askValid<Fill>(
    path,
    MATCH_SYSTEM,
    matchPrompt(map, goal),
    matchSchema(map),
    (o) => validateFill(map, o),
  );
  a.latencyMs += m.ms;
  a.reasks += m.reasks;
  a.fill = m.value;
  const recipe =
    m.value && m.value.recipeId !== "none"
      ? map.recipes.find((r) => r.id === m.value?.recipeId)
      : undefined;
  if (recipe && m.value) {
    const e = expandRecipe(map, recipe, m.value, goal);
    a.recipeId = recipe.id;
    a.missing = e.missing;
    if (e.missing.length === 0 && e.steps.length) {
      a.mode = "recipe";
      a.rawSteps = e.steps;
    }
  }
  if (a.mode === "none") {
    const c = await askValid<{
      steps: { controlId: string; action: Step2["action"]; times?: number }[];
    }>(path, COMPOSE_SYSTEM, composePrompt(map, goal), composeSchema(map), (o) =>
      validateCompose(map, o),
    );
    a.latencyMs += c.ms;
    a.reasks += c.reasks;
    if (c.value) {
      a.mode = "fallback";
      a.rawSteps = c.value.steps.map((s) => ({
        controlId: s.controlId,
        action: s.action,
        ...(s.times && s.times > 1 ? { times: s.times } : {}),
      }));
    } else a.error = c.error ?? "no valid answer";
  }
  const r = applyRules(map, goal, a.rawSteps);
  a.steps = r.steps;
  a.fired = r.fired;
  a.words = [
    ...r.steps.map((s) => stepWords(map, s)),
    ...(a.mode === "fallback" ? ["Suggested steps — check the display."] : []),
    SAFETY_LINE,
  ];
  return a;
}

async function runT2(paths: readonly Path[]): Promise<void> {
  const firstDone = new Set<Path>();
  for (const g of goals) {
    const saved = await loadJson<{ map: Map2 }>(`ho2-map-${g.file}`);
    if (!saved) continue;
    const prev = (await loadJson<Partial<Record<Path, Answer>>>(`ho2-t2-${g.file}`)) ?? {};
    for (const p of paths) {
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
      await saveJson(`ho2-t2-${g.file}`, prev);
    }
  }
  status("T2 v2 done.");
  await renderAnswers();
}

async function renderAnswers(): Promise<void> {
  const lines: string[] = [];
  const lat: Record<Path, number[]> = { A: [], B: [], C: [] };
  for (const g of goals) {
    const a = await loadJson<Partial<Record<Path, Answer>>>(`ho2-t2-${g.file}`);
    lines.push(`## ${g.file} — "${g.goal}"`, `   expected: ${g.strict}`);
    for (const p of ["A", "B", "C"] as const) {
      const x = a?.[p];
      if (!x) continue;
      if (!x.first && !x.error) lat[p].push(x.latencyMs);
      lines.push(
        `   ${p}: ${x.error ? `ERROR ${x.error} · ` : ""}${x.mode}${x.recipeId ? ` (${x.recipeId} ${JSON.stringify(x.fill)})` : ""}${x.missing.length ? ` missing ${x.missing.join(",")}` : ""} · ${sec(x.latencyMs)} · re-asks ${x.reasks}`,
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
status(
  `${goals.length} goals, ${files.length} photos, corrections for ${Object.keys(corrections).length} photos.`,
);
void renderQuestions();
void renderAnswers();
