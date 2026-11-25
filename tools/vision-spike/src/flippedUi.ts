/**
 * Tabs T1–T3 for the flipped hybrid design. Model output is rendered with textContent only.
 * The one exception is Google's grounding Search Suggestions (renderedContent), which the
 * grounding terms require us to display; it goes into a shadow root as the SDK docs recommend.
 */
import {
  CLOUD_MODEL,
  cloudGrounded,
  cloudJson,
  cloudJsonText,
  cloudSmokeTest,
  type CloudResult,
} from "./cloud";
import {
  bestRecipe,
  boxAgreement,
  fromBox2d,
  recipesPrompt,
  recipesSchema,
  t1Box2dWithRecipes,
  T1_PROMPT_BOX2D,
  T1_SCHEMA_BOX2D,
  normalizeBoxes,
  canonicalizeMap,
  postCheck,
  productKey,
  productRecall,
  t3Traps,
  T1_PROMPT_NO_RECIPES,
  T1_SCHEMA_NO_RECIPES,
  manualDigestPrompt,
  goalSimilarity,
  idsFor,
  mixCheck,
  scoreSteps,
  scoreT1,
  scoreT3,
  T1_PROMPT,
  T1_RECALL_BAR,
  T1_SCHEMA,
  T2_SYSTEM,
  t2Prompt,
  t2Schema,
  T3_PROMPT,
  T3_PROMPT_V2,
  T3_PROMPT_V2_SHORT,
  T3_SCHEMA,
  transcribedItems,
  type Checklist,
  type PanelMap,
  type Product,
  type StepsScore,
  type T1Score,
  type T3Expected,
  type T3Score,
  type Transcription,
} from "./flipped";
import {
  cloudAvailable,
  prepareImage,
  promptApi,
  runTextA,
  runTextB,
  type PreparedImage,
} from "./paths";
import { median, type PanelExpected } from "./score";

// ---------- inputs ----------
const glob = (g: Record<string, unknown>) => g as Record<string, string>;
const panelPhotos = glob(
  import.meta.glob("../photos/panel/*.{jpg,jpeg,png,JPG,JPEG,PNG}", {
    eager: true,
    query: "?url",
    import: "default",
  }),
);
const sinkPhotos = glob(
  import.meta.glob("../photos/sink/*.{jpg,jpeg,png,JPG,JPEG,PNG}", {
    eager: true,
    query: "?url",
    import: "default",
  }),
);
const first = <T>(g: Record<string, unknown>): T | undefined =>
  Object.values(g)[0] as T | undefined;
const goals =
  first<PanelExpected[]>(
    import.meta.glob("../photos/panel/goals.json", { eager: true, import: "default" }),
  ) ?? [];
const checklists = (first<Record<string, Checklist>>(
  import.meta.glob("../photos/panel/panel-controls.json", { eager: true, import: "default" }),
) ?? {}) as Record<string, Checklist>;
const rotations = (first<Record<string, number>>(
  import.meta.glob("../photos/panel/rotate.json", { eager: true, import: "default" }),
) ?? {}) as Record<string, number>;
const sinkExpected =
  first<T3Expected[]>(
    import.meta.glob("../photos/sink/expected.json", { eager: true, import: "default" }),
  ) ?? [];

const base = (p: string) => p.split("/").pop() ?? p;
const extras = (first<Record<string, string>>(
  import.meta.glob("../photos/panel/extras.json", { eager: true, import: "default" }),
) ?? {}) as Record<string, string>;
/** Every panel photo, including extras (brand test). */
const allPanelFiles = Object.keys(panelPhotos).map(base).sort();
/** Photos scored against the T1 bars: those with a goal in goals.json. */
const panelFiles = allPanelFiles.filter((f) => goals.some((g) => g.file === f));
const extraFiles = allPanelFiles.filter((f) => !panelFiles.includes(f) && extras[f]);
const baseOf = (f: string) => extras[f] ?? f;
const goalFor = (f: string) => goals.find((g) => g.file === baseOf(f));
const sinkFiles = Object.keys(sinkPhotos).map(base).sort();
const urlOf = (photos: Record<string, string>, file: string) =>
  Object.entries(photos).find(([p]) => base(p) === file)?.[1] ?? "";

// ---------- tiny helpers ----------
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
  cls?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
const byId = (id: string) => document.getElementById(id) as HTMLElement;
const ms = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : `${(n / 1000).toFixed(1)} s`;
const pf = (ok: boolean) => (ok ? "PASS" : "FAIL");
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(`vision-spike.${key}`);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function store(key: string, value: unknown): void {
  try {
    localStorage.setItem(`vision-spike.${key}`, JSON.stringify(value));
  } catch {
    /* storage blocked: ratings just won't persist */
  }
}
async function saveJson(name: string, data: unknown): Promise<void> {
  await fetch(`/__save-json?name=${encodeURIComponent(name)}`, {
    method: "POST",
    body: JSON.stringify(data, null, 2),
  });
}
async function loadJson<T>(name: string): Promise<T | null> {
  try {
    const r = await fetch(`/out/${name}.json?t=${Date.now()}`);
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}
function parseJson<T>(text: string): T {
  return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")) as T;
}

// ======================= state =======================
interface T1Row {
  file: string;
  latencyMs: number | null;
  first: boolean;
  map: PanelMap | null;
  error?: string;
  image?: PreparedImage;
  grounding?: Grounded;
}
interface Grounded {
  text: string;
  latencyMs: number;
  meta: CloudResult["grounding"];
  error?: string;
}
type T2Key = "A" | "A+manual" | "B" | "B+manual";
const T2_KEYS: readonly T2Key[] = ["A", "A+manual", "B", "B+manual"];
interface T2Row {
  file: string;
  goal: string;
  /** Where the manual digest came from: this photo, its wide sibling, or none. */
  manualFrom: string | null;
  model: Partial<
    Record<
      T2Key,
      {
        score: StepsScore | null;
        latencyMs: number | null;
        first: boolean;
        steps: string;
        error?: string;
        /** Round 5: the same answer after the fixed code checks. */
        checked?: { score: StepsScore; steps: string; notes: string[] };
      }
    >
  >;
}
interface T3Row {
  file: string;
  latencyMs: number | null;
  first: boolean;
  t: Transcription | null;
  error?: string;
  /** Round 2: the full prompt was blocked (RECITATION) and the short fallback answered. */
  fallback?: boolean;
}

/** T3 runs kept side by side: round 1 files are t3-<file>, round 2 runs t3-r2a-/t3-r2b-<file>. */
const T3_SETS = [
  { prefix: "", label: "Round 1 (full-label prompt)", prompt: T3_PROMPT, section: "t3" },
  {
    prefix: "r2a-",
    label: "Round 2, run A (safety-only prompt)",
    prompt: T3_PROMPT_V2,
    section: "t3r2a",
  },
  {
    prefix: "r2b-",
    label: "Round 2, run B (safety-only prompt)",
    prompt: T3_PROMPT_V2,
    section: "t3r2b",
  },
] as const;
type T3Set = (typeof T3_SETS)[number];
const t3Set = (): T3Set =>
  T3_SETS.find((x) => x.prefix === (byId("t3-set") as HTMLSelectElement).value) ?? T3_SETS[0];

const t1 = new Map<string, T1Row>();
const t2: T2Row[] = [];

// ---------- round 3: T1 speed variants (baseline maps in t1 stay untouched) ----------
interface SpeedVariant {
  id: string;
  label: string;
  px: number;
  recipes: boolean;
  thinking?: string;
  box2d?: boolean;
  /** With box2d: how many example tasks to ask for (0 = none). */
  recipeCount?: number;
  /** Round 4: built from another variant's maps plus a text-only recipes call (not run by runSpeed). */
  splitFrom?: string;
}
const SPEED_VARIANTS: readonly SpeedVariant[] = [
  { id: "low", label: "thinking LOW", px: 1536, recipes: true, thinking: "LOW" },
  { id: "low-norec", label: "thinking LOW, no recipes", px: 1536, recipes: false, thinking: "LOW" },
  {
    id: "low-norec-1024",
    label: "thinking LOW, no recipes, 1024 px",
    px: 1024,
    recipes: false,
    thinking: "LOW",
  },
  {
    id: "low-norec-box2d",
    label: "thinking LOW, no recipes, native box_2d",
    px: 1536,
    recipes: false,
    thinking: "LOW",
    box2d: true,
  },
  { id: "default-norec", label: "default thinking, no recipes", px: 1536, recipes: false },
  {
    id: "low-box2d-rec15",
    label: "thinking LOW, native box_2d, ~15 recipes",
    px: 1536,
    recipes: true,
    thinking: "LOW",
    box2d: true,
    recipeCount: 15,
  },
  {
    id: "low-box2d-rec5",
    label: "thinking LOW, native box_2d, ~5 recipes",
    px: 1536,
    recipes: true,
    thinking: "LOW",
    box2d: true,
    recipeCount: 5,
  },
  {
    id: "split",
    label:
      "round 4 split: fast map (LOW, box_2d, no recipes) + text-only recipes call (default thinking)",
    px: 1536,
    recipes: true,
    splitFrom: "low-norec-box2d",
  },
  // MINIMAL was tried: "Thinking level MINIMAL is not supported for this model" (400).
];
interface SpeedRow {
  map: PanelMap | null;
  latencyMs: number | null;
  first: boolean;
  /** Box values the model gave on a 0–1000 scale (fixed by normalizeBoxes). */
  rescaled?: number;
  /** Round 4: time to the fast map (highlights possible) and the recipes call; latencyMs = sum. */
  fastMs?: number;
  recipesMs?: number;
  outputTokens?: number | undefined;
  thoughtTokens?: number | undefined;
  error?: string;
}
/** Key: `${variantId}|${file}`. Saved as out/t1v-<variant>-<file>.json. */
const speed = new Map<string, SpeedRow>();
/** Goal-agnostic manual digests, fetched once per appliance (out/manual-<file>.json). */
const digests = new Map<string, Grounded>();
const t3 = new Map<string, T3Row>();
const ratings = load<Record<string, string>>("t1-box-ratings", {});
const confirmations = load<Record<string, string>>("t3-confirmations", {});

// ======================= T1 =======================
/** Latencies survive a page reload: out/latency.json maps "t1-<file>" → { ms, first }. */
let latencies: Record<string, { ms: number; first: boolean }> = {};
async function recordLatency(key: string, ms: number, first: boolean): Promise<void> {
  latencies[key] = { ms, first };
  await saveJson("latency", latencies);
}

async function runT1(onlyMissing = false): Promise<void> {
  let firstCall = true;
  for (const file of [...panelFiles, ...extraFiles]) {
    if (onlyMissing && t1.get(file)?.map) continue;
    status("t1", `T1 · ${file}…`);
    const row: T1Row = { file, latencyMs: null, first: firstCall, map: null };
    try {
      row.image = await prepareImage(urlOf(panelPhotos, file), rotations[file] ?? 0, 1536);
      const r = await cloudJson(row.image, T1_PROMPT, T1_SCHEMA);
      row.latencyMs = r.latencyMs;
      row.map = parseJson<PanelMap>(r.text);
      await saveJson(`t1-${file}`, row.map);
      await recordLatency(`t1-${file}`, r.latencyMs, firstCall);
      firstCall = false;
    } catch (e) {
      row.error = msg(e);
    }
    t1.set(file, row);
    renderT1();
  }
  status(
    "t1",
    "T1 done. Rate each photo's boxes, then (optionally) run grounding, then Save RESULTS.md.",
  );
}

function groundingPrompt(map: PanelMap, goal: string): string {
  const what = map.visibleModelText ? `${map.appliance} (${map.visibleModelText})` : map.appliance;
  return [
    `Find the official owner's manual for this appliance: ${what}.`,
    `Then give the manual's official steps to: ${goal}.`,
    'Begin your answer with "MANUAL FOUND: <manual title>" or "NO MANUAL FOUND".',
    "Only use steps from an official manual or the manufacturer's site.",
  ].join("\n");
}

async function runGrounding(): Promise<void> {
  for (const file of [...panelFiles, ...extraFiles]) {
    const row = t1.get(file);
    const goal = goalFor(file)?.goal;
    if (!row?.map || !goal) continue;
    status("t1", `Grounding · ${file}…`);
    try {
      const r = await cloudGrounded(groundingPrompt(row.map, goal));
      row.grounding = { text: r.text, latencyMs: r.latencyMs, meta: r.grounding };
      await saveJson(`ground-${file}`, row.grounding);
    } catch (e) {
      row.grounding = { text: "", latencyMs: 0, meta: undefined, error: msg(e) };
    }
    renderT1();
  }
  status("t1", "Grounding done.");
}

/** Once per appliance, goal-agnostic: the device answers every later goal offline from this. */
async function runDigests(): Promise<void> {
  for (const file of [...panelFiles, ...extraFiles]) {
    const map = t1.get(file)?.map;
    if (!map) continue;
    status("t2", `Manual digest · ${file}…`);
    let d: Grounded;
    try {
      const r = await cloudGrounded(manualDigestPrompt(map));
      d = { text: r.text, latencyMs: r.latencyMs, meta: r.grounding };
      await saveJson(`manual-${file}`, d);
    } catch (e) {
      d = { text: "", latencyMs: 0, meta: undefined, error: msg(e) };
    }
    digests.set(file, d);
    renderT2();
  }
  status("t2", "Manual digests done. Now run T2.");
}

/** The digest T2 may use for a scored photo: its own, else its wide (brand-visible) sibling's. */
function digestFor(file: string): { d: Grounded; from: string } | null {
  for (const f of [file, ...extraFiles.filter((w) => baseOf(w) === file)]) {
    const d = digests.get(f);
    if (d && !d.error && manualFound(d)) return { d, from: f };
  }
  return null;
}

function manualFound(g: Grounded): boolean {
  return /^[\s*#_]*MANUAL FOUND/i.test(g.text) && (g.meta?.groundingChunks?.length ?? 0) > 0;
}

function t1Score(row: T1Row): T1Score | null {
  const cl = checklists[baseOf(row.file)];
  const exp = goalFor(row.file)?.expected ?? [];
  return row.map && cl ? scoreT1(row.map, cl, exp) : null;
}

function coverage(row: T1Row): { text: string; covered: boolean } {
  const g = goalFor(row.file);
  if (!row.map || !g) return { text: "—", covered: false };
  if (!row.map.recipes.length) return { text: "no recipes", covered: false };
  const map = row.map;
  // "Covered as-is": some recipe on the same topic (shares a content word with your goal) whose
  // steps press your expected controls in order. Recipe names are shown so you can veto a match
  // that is the wrong setting (e.g. "Bake at 350" for "bake at 375").
  const hit = map.recipes
    .map((r) => ({
      r,
      sim: goalSimilarity(g.goal, r.goal),
      s: scoreSteps(map, g.expected, r.steps),
    }))
    .filter((x) => x.s.correct && x.sim > 0)
    .sort((a, b) => b.sim - a.sim)[0];
  if (hit)
    return {
      covered: true,
      text: `✓ "${hit.r.goal}" (steps ${hit.s.matched}/${hit.s.expected}, check it's the same setting)`,
    };
  const best = bestRecipe(map, g.goal);
  const s = best ? scoreSteps(map, g.expected, best.recipe.steps) : null;
  return {
    covered: false,
    text:
      best && s
        ? `✗ closest "${best.recipe.goal}" (steps ${s.matched}/${s.expected}${s.unmappable.length ? `, map lacks ${s.unmappable.join(", ")}` : ""})`
        : "✗",
  };
}

function boxCanvas(row: T1Row): HTMLCanvasElement | null {
  if (!row.map) return null;
  const canvas = el("canvas");
  const draw = (img: HTMLImageElement | ImageBitmap, w: number, h: number) => {
    canvas.width = 360;
    canvas.height = Math.round((h * 360) / w);
    const ctx = canvas.getContext("2d");
    if (!ctx || !row.map) return;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const exp = goalFor(row.file)?.expected ?? [];
    const goalIds = new Set(exp.flatMap((e) => idsFor(row.map as PanelMap, e)));
    for (const c of row.map.controls) {
      const hit = goalIds.has(c.id);
      ctx.strokeStyle = hit ? "#ff2d55" : "#00c2ff";
      ctx.lineWidth = hit ? 3 : 1.5;
      const { x, y, w, h } = c.box;
      ctx.strokeRect(x * canvas.width, y * canvas.height, w * canvas.width, h * canvas.height);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.font = "10px system-ui";
      ctx.fillText(c.label.slice(0, 16), x * canvas.width + 2, y * canvas.height + 10);
    }
  };
  canvas.setAttribute("aria-label", `T1 control boxes for ${row.file}`);
  if (row.image) {
    const img = new Image();
    img.src = row.image.url;
    void img.decode().then(() => draw(img, row.image?.width ?? 1, row.image?.height ?? 1));
  } else {
    // Map loaded from disk after a reload: re-prepare the same upright image.
    void prepareImage(urlOf(panelPhotos, row.file), rotations[row.file] ?? 0, 1536).then((im) => {
      row.image = im;
      const img = new Image();
      img.src = im.url;
      void img.decode().then(() => draw(img, im.width, im.height));
    });
  }
  return canvas;
}

function groundingCell(row: T1Row): HTMLElement {
  return groundedCell(row.grounding, 400);
}

/** Grounded answer + the Search Suggestions and sources the grounding terms require us to show. */
function groundedCell(g: Grounded | undefined, maxChars: number, note = ""): HTMLElement {
  const td = el("td");
  if (!g) {
    td.textContent = "—";
    return td;
  }
  if (g.error) {
    td.textContent = `error: ${g.error}`;
    return td;
  }
  td.append(
    el(
      "div",
      `${manualFound(g) ? "Manual found" : "No manual found"}${note} · ${ms(g.latencyMs)}`,
      manualFound(g) ? "pass" : "fail",
    ),
  );
  td.append(el("div", g.text.slice(0, maxChars), "small"));
  // Required by grounding: Google Search Suggestions, unmodified, in a shadow root (per SDK docs).
  const rendered = g.meta?.searchEntryPoint?.renderedContent;
  if (rendered) {
    const host = el("div");
    // eslint-disable-next-line no-restricted-syntax -- Google-provided Search Suggestions markup must be displayed as-is (grounding display requirement).
    host.attachShadow({ mode: "open" }).innerHTML = rendered;
    td.append(host);
  }
  // Required by grounding: sources.
  const chunks = g.meta?.groundingChunks ?? [];
  if (chunks.length) {
    const ul = el("ul", undefined, "small");
    for (const ch of chunks) {
      const li = el("li");
      const a = el("a", ch.web?.title ?? ch.web?.uri ?? "source");
      a.href = ch.web?.uri ?? "#";
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      li.append(a);
      ul.append(li);
    }
    td.append(el("div", "Sources:", "small"), ul);
  }
  return td;
}

function t1Summary(): { lines: string[]; bars: [string, boolean][] } {
  const rows = panelFiles.map((f) => t1.get(f)).filter((r): r is T1Row => Boolean(r));
  const scored = rows.map((r) => ({ r, s: t1Score(r) })).filter((x) => x.s);
  const right = scored.filter((x) => x.s?.rightControls).length;
  const noInvented = scored.filter((x) => x.s && x.s.invented.length === 0).length;
  const goodBoxes = panelFiles.filter((f) => ["good", "ok"].includes(ratings[f] ?? "")).length;
  const rated = panelFiles.filter((f) => ratings[f]).length;
  const lat = rows
    .filter((r) => !r.first && r.latencyMs !== null)
    .map((r) => r.latencyMs as number);
  const med = median(lat);
  const covered = rows.filter((r) => coverage(r).covered).length;
  const grounded = rows.filter((r) => r.grounding && !r.grounding.error);
  const found = grounded.filter((r) => r.grounding && manualFound(r.grounding)).length;
  const n = panelFiles.length;
  const bars: [string, boolean][] = [
    [
      `Right controls (recall ≥ ${T1_RECALL_BAR * 100}% and every goal control present) on ≥ 7/${n}: ${right}/${n}`,
      right >= 7,
    ],
    [`No invented controls on ≥ 7/${n}: ${noInvented}/${n}`, noInvented >= 7],
    [`Boxes rated good/ok on ≥ 7/${n}: ${goodBoxes}/${n} (${rated} rated)`, goodBoxes >= 7],
    [`Latency < 20 s (median excl. first call): ${ms(med)}`, med !== null && med < 20_000],
  ];
  const lines = [
    `Model ${CLOUD_MODEL} (ONLY_IN_CLOUD), photos ≤1536 px.`,
    `First call ${ms(rows.find((r) => r.first)?.latencyMs)} · max ${ms(lat.length ? Math.max(...lat) : null)}.`,
    `Your 9 goals covered by a generated recipe as-is: ${covered}/${n}.`,
    `Grounding (Google Search): manual found for ${found}/${grounded.length} scored photos tried.`,
    ...extraFiles.map((f) => {
      const g = t1.get(f)?.grounding;
      const b = t1.get(baseOf(f))?.grounding;
      const say = (x: typeof g) =>
        !x ? "not run" : x.error ? "error" : manualFound(x) ? "manual found" : "no manual";
      return `Brand test: ${f} (model text "${t1.get(f)?.map?.visibleModelText ?? "—"}") → ${say(g)}; close-up ${baseOf(f)} (model text "${t1.get(baseOf(f))?.map?.visibleModelText ?? "—"}") → ${say(b)}.`;
    }),
  ];
  return { lines, bars };
}

function renderT1(): void {
  const tbody = byId("t1-rows");
  tbody.replaceChildren();
  for (const file of [...panelFiles, ...extraFiles]) {
    const row = t1.get(file);
    const tr = el("tr");
    tr.append(
      el(
        "td",
        extras[file] ? `${file} (extra: brand test for ${extras[file]}, not in bars)` : file,
      ),
    );
    if (!row) {
      tr.append(el("td", "not run"));
      tbody.append(tr);
      continue;
    }
    const s = t1Score(row);
    tr.append(
      el(
        "td",
        row.error ? `error: ${row.error}` : `${ms(row.latencyMs)}${row.first ? " (first)" : ""}`,
        row.error ? "fail" : "",
      ),
      el(
        "td",
        row.map
          ? `${row.map.appliance}${row.map.visibleModelText ? ` · "${row.map.visibleModelText}"` : ""} · ${row.map.controls.length} controls · ${row.map.recipes.length} recipes`
          : "—",
      ),
      el(
        "td",
        s
          ? `${Math.round(s.recall * 100)}%${s.missing.length ? ` · missing: ${s.missing.join(", ")}` : ""}${s.missingGoalControls.length ? ` · GOAL CONTROLS MISSING: ${s.missingGoalControls.join(", ")}` : ""}`
          : "—",
        s ? (s.rightControls ? "pass" : "fail") : "",
      ),
      el(
        "td",
        s ? (s.invented.length ? `${s.invented.length}: ${s.invented.join(", ")}` : "0") : "—",
        s ? (s.invented.length ? "fail" : "pass") : "",
      ),
      el("td", s ? String(s.badRecipeRefs) : "—"),
      el("td", coverage(row).text, coverage(row).covered ? "pass" : "fail"),
    );
    const boxTd = el("td");
    const c = boxCanvas(row);
    if (c) boxTd.append(c);
    const sel = el("select");
    sel.setAttribute("aria-label", `Box quality for ${file}`);
    for (const v of ["", "good", "ok", "bad"]) {
      const o = el("option", v || "rate boxes…");
      o.value = v;
      sel.append(o);
    }
    sel.value = ratings[file] ?? "";
    sel.addEventListener("change", () => {
      ratings[file] = sel.value;
      store("t1-box-ratings", ratings);
      renderT1Summary();
    });
    boxTd.append(el("br"), sel);
    tr.append(boxTd, groundingCell(row));
    tbody.append(tr);
  }
  renderT1Summary();
}

function notRun(id: string): boolean {
  byId(id).replaceChildren(el("li", "Not run yet — results and pass/fail bars appear here."));
  return true;
}

function renderT1Summary(): void {
  if (t1.size === 0 && notRun("t1-summary")) return;
  const { lines, bars } = t1Summary();
  const ul = byId("t1-summary");
  ul.replaceChildren(
    ...bars.map(([t, ok]) => el("li", `${pf(ok)} — ${t}`, ok ? "pass" : "fail")),
    ...lines.map((l) => el("li", l)),
  );
}

// ======================= T1 speed (round 3) =======================
async function runSpeed(): Promise<void> {
  const chosen = SPEED_VARIANTS.filter(
    (v) => !v.splitFrom && (byId(`speed-${v.id}`) as HTMLInputElement).checked,
  );
  let firstCall = true;
  // Photo by photo, every variant back to back, so network conditions are shared fairly.
  for (const file of panelFiles) {
    for (const v of chosen) {
      status("speed", `Round 3 · ${v.label} · ${file}…`);
      const row: SpeedRow = { map: null, latencyMs: null, first: firstCall };
      try {
        const image = await prepareImage(urlOf(panelPhotos, file), rotations[file] ?? 0, v.px);
        const req =
          v.box2d && v.recipeCount
            ? t1Box2dWithRecipes(v.recipeCount)
            : v.box2d
              ? { prompt: T1_PROMPT_BOX2D, schema: T1_SCHEMA_BOX2D }
              : v.recipes
                ? { prompt: T1_PROMPT, schema: T1_SCHEMA }
                : { prompt: T1_PROMPT_NO_RECIPES, schema: T1_SCHEMA_NO_RECIPES };
        const r = await cloudJson(image, req.prompt, req.schema, v.thinking);
        const raw = v.box2d
          ? fromBox2d(parseJson<Parameters<typeof fromBox2d>[0]>(r.text))
          : parseJson<PanelMap>(r.text);
        const fixed = normalizeBoxes({ ...raw, recipes: raw.recipes ?? [] });
        row.map = fixed.map;
        row.rescaled = fixed.rescaled;
        row.latencyMs = r.latencyMs;
        row.outputTokens = r.outputTokens;
        row.thoughtTokens = r.thoughtTokens;
        await saveJson(`t1v-${v.id}-${file}`, { ...row });
        firstCall = false;
      } catch (e) {
        row.error = msg(e);
      }
      speed.set(`${v.id}|${file}`, row);
      renderSpeed();
    }
  }
  status("speed", "Round 3 done. Pick a variant in T2's map source and run T2 on its maps.");
}

/** Round 4: recipes written by a second, text-only call over each fast map. */
async function runSplit(): Promise<void> {
  const v = SPEED_VARIANTS.find((x) => x.splitFrom);
  if (!v?.splitFrom) return;
  let firstCall = true;
  for (const file of panelFiles) {
    const fast = speed.get(`${v.splitFrom}|${file}`);
    if (!fast?.map || fast.latencyMs === null) continue;
    status("speed", `Round 4 · recipes call · ${file}…`);
    const row: SpeedRow = { map: null, latencyMs: null, first: firstCall };
    try {
      const r = await cloudJsonText(recipesPrompt(fast.map), recipesSchema(fast.map));
      const { recipes } = parseJson<{ recipes: PanelMap["recipes"] }>(r.text);
      row.map = { ...fast.map, recipes: recipes ?? [] };
      row.fastMs = fast.latencyMs;
      row.recipesMs = r.latencyMs;
      row.latencyMs = fast.latencyMs + r.latencyMs;
      row.outputTokens = r.outputTokens;
      row.thoughtTokens = r.thoughtTokens;
      // The fast map's own first-call flag carries over (its warm-up is in fastMs).
      row.first = fast.first || firstCall;
      await saveJson(`t1v-${v.id}-${file}`, { ...row });
      firstCall = false;
    } catch (e) {
      row.error = msg(e);
    }
    speed.set(`${v.id}|${file}`, row);
    renderSpeed();
  }
  status("speed", "Round 4 done. Run T2 with maps from the split variant.");
}

interface SpeedStats {
  v: SpeedVariant;
  n: number;
  med: number | null;
  max: number | null;
  right: number;
  noInvented: number;
  boxMed: number | null;
  thoughtsMed: number | null;
  outMed: number | null;
  errors: number;
  rescaledPhotos: number;
  fastMed: number | null;
  recipesMed: number | null;
}

function speedStats(v: SpeedVariant): SpeedStats {
  const rows = panelFiles
    .map((f) => ({ f, r: speed.get(`${v.id}|${f}`) }))
    .filter((x): x is { f: string; r: SpeedRow } => Boolean(x.r));
  const ok = rows.filter((x) => x.r.map);
  const lat = ok.filter((x) => !x.r.first).map((x) => x.r.latencyMs as number);
  const scores = ok.map((x) => {
    const cl = checklists[x.f];
    return cl && x.r.map ? scoreT1(x.r.map, cl, goalFor(x.f)?.expected ?? []) : null;
  });
  const boxes = ok
    .map((x) => {
      const base = t1.get(x.f)?.map;
      return base && x.r.map ? boxAgreement(x.r.map, base) : null;
    })
    .filter((b): b is number => b !== null);
  const nums = (k: "thoughtTokens" | "outputTokens") =>
    ok.map((x) => x.r[k]).filter((t): t is number => typeof t === "number");
  return {
    v,
    n: rows.length,
    med: median(lat),
    max: lat.length ? Math.max(...lat) : null,
    right: scores.filter((sc) => sc?.rightControls).length,
    noInvented: scores.filter((sc) => sc && sc.invented.length === 0).length,
    boxMed: median(boxes),
    thoughtsMed: median(nums("thoughtTokens")),
    outMed: median(nums("outputTokens")),
    errors: rows.filter((x) => x.r.error).length,
    rescaledPhotos: ok.filter((x) => (x.r.rescaled ?? 0) > 0).length,
    fastMed: median(
      ok.filter((x) => !x.r.first && x.r.fastMs != null).map((x) => x.r.fastMs as number),
    ),
    recipesMed: median(ok.filter((x) => x.r.recipesMs != null).map((x) => x.r.recipesMs as number)),
  };
}

function speedLine(st: SpeedStats): string {
  const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 100)}%`);
  const split =
    st.recipesMed !== null
      ? ` [map with boxes ${ms(st.fastMed)} + recipes call ${ms(st.recipesMed)}, medians]`
      : "";
  return `${st.v.label}: median ${ms(st.med)}${split} (max ${ms(st.max)}) · right controls ${st.right}/${st.n} · no invented ${st.noInvented}/${st.n} · boxes same as rated baseline (median) ${pct(st.boxMed)}, given on a 0–1000 scale on ${st.rescaledPhotos}/${st.n} photos (rescaled) · tokens: thinking ${st.thoughtsMed ?? "—"}, output ${st.outMed ?? "—"} · errors ${st.errors}`;
}

function renderSpeed(): void {
  const ul = byId("speed-summary");
  const stats = SPEED_VARIANTS.map(speedStats).filter((st) => st.n);
  if (!stats.length) {
    ul.replaceChildren(el("li", "Not run yet."));
    return;
  }
  ul.replaceChildren(
    ...stats.map((st) => {
      const ok = st.med !== null && st.med < 20000 && st.right >= 7 && st.noInvented >= 7;
      return el("li", `${pf(ok)} — ${speedLine(st)}`, ok ? "pass" : "fail");
    }),
    el(
      "li",
      "PASS needs: median < 20 s, right controls ≥ 7/9, no invented ≥ 7/9. Boxes: compare with the baseline boxes that were rated good (8 good, 1 ok); spot-check the winner by eye.",
    ),
  );
}

/** T2 can run over the baseline maps or a round-3 variant's maps. */
function mapFor(file: string): PanelMap | null {
  const src = (byId("t2-maps") as HTMLSelectElement).value;
  const map =
    src === "baseline" ? (t1.get(file)?.map ?? null) : (speed.get(`${src}|${file}`)?.map ?? null);
  if (!map) return null;
  return (byId("t2-canon") as HTMLInputElement).checked ? canonicalizeMap(map).map : map;
}

const useChecks = () => (byId("t2-checks") as HTMLInputElement).checked;
const stepText = (steps: readonly { controlId: string; action: string }[]) =>
  steps.map((s) => `${s.action} ${s.controlId}`).join(" → ");

// ======================= T2 =======================
async function runT2(paths: ("A" | "B")[]): Promise<void> {
  t2.length = 0;
  const firstDone = new Set<string>();
  for (const g of goals) {
    const map = mapFor(g.file);
    const dig = (byId("t2-with-manual") as HTMLInputElement).checked ? digestFor(g.file) : null;
    const row: T2Row = { file: g.file, goal: g.goal, manualFrom: dig?.from ?? null, model: {} };
    t2.push(row);
    if (!map) {
      renderT2();
      continue;
    }
    for (const p of paths) {
      for (const withManual of [false, true]) {
        if (withManual && !dig) continue;
        const key: T2Key = withManual ? `${p}+manual` : p;
        status("t2", `T2 · ${key} · ${g.file}…`);
        const isFirst = !firstDone.has(p);
        try {
          const r = await (p === "A" ? runTextA : runTextB)(
            T2_SYSTEM,
            t2Prompt(map, g.goal, withManual ? dig?.d.text : undefined),
            t2Schema(map),
          );
          const out = parseJson<{ steps: { controlId: string; action: string }[] }>(r.text);
          const steps = out.steps ?? [];
          const pc = useChecks() ? postCheck(map, g.goal, steps) : null;
          row.model[key] = {
            score: scoreSteps(map, g.expected, steps),
            latencyMs: r.latencyMs,
            first: isFirst,
            steps: stepText(steps),
            ...(pc && {
              checked: {
                score: scoreSteps(map, g.expected, pc.steps),
                steps: stepText(pc.steps),
                notes: pc.notes,
              },
            }),
          };
          firstDone.add(p);
        } catch (e) {
          row.model[key] = {
            score: null,
            latencyMs: null,
            first: isFirst,
            steps: "",
            error: msg(e),
          };
        }
        renderT2();
      }
    }
  }
  status("t2", "T2 done.");
}

/** "+manual" falls back to the plain answer when no manual was found for that appliance. */
function answer(row: T2Row, key: T2Key): T2Row["model"][T2Key] {
  return (
    row.model[key] ?? (key.endsWith("+manual") ? row.model[key.slice(0, 1) as T2Key] : undefined)
  );
}

function t2Summary(): { lines: string[]; bars: [string, boolean][] } {
  const bars: [string, boolean][] = [];
  const lines: string[] = [];
  const n = goals.length;
  lines.push(
    "Round 2: no word-overlap shortcut (the model always answers); prompt requires a press for every named setting and spells out keypad digits.",
    `Round 5: ids ${(byId("t2-canon") as HTMLInputElement).checked ? "renamed in code (digit_N, power, start)" : "as the cloud gave them"}; code checks ${useChecks() ? "on (power first, no unasked timed controls, hold → press on lock buttons)" : "off"}.`,
    `Manual digest (fetched once per appliance, goal-agnostic) available for ${t2.filter((r) => r.manualFrom).length}/${t2.length} goals${
      t2.some((r) => r.manualFrom && r.manualFrom !== r.file)
        ? ` (via the wide shot for: ${t2
            .filter((r) => r.manualFrom && r.manualFrom !== r.file)
            .map((r) => r.file)
            .join(", ")})`
        : ""
    }. "+manual" uses the plain answer where none was found.`,
  );
  for (const key of T2_KEYS) {
    const ran = t2.filter((r) => answer(r, key));
    // "+manual" columns that only hold fallbacks (manual never run) would just repeat the plain bars.
    if (!ran.length || !t2.some((r) => r.model[key])) continue;
    const right = t2.filter((r) => answer(r, key)?.score?.correct).length;
    const invalid = ran.reduce((k, r) => k + (answer(r, key)?.score?.invalidIds.length ?? 0), 0);
    const lat = t2
      .map((r) => r.model[key])
      .filter((m) => m && !m.first && m.latencyMs != null)
      .map((m) => m?.latencyMs as number);
    const med = median(lat);
    bars.push([`${key}: goals right ≥ 7/${n}: ${right}/${n}`, right >= 7]);
    if (ran.some((r) => answer(r, key)?.checked)) {
      const rightChecked = t2.filter((r) => answer(r, key)?.checked?.score.correct).length;
      const changed = t2.filter((r) => answer(r, key)?.checked?.notes.length).length;
      bars.push([
        `${key} after code checks: goals right ≥ 7/${n}: ${rightChecked}/${n} (checks changed ${changed} answers)`,
        rightChecked >= 7,
      ]);
    }
    bars.push([`${key}: 0 invented ids: ${invalid}`, invalid === 0]);
    bars.push([
      `${key}: latency < 5 s (median excl. first): ${ms(med)}`,
      med !== null && med < 5000,
    ]);
    const firstCall = t2.map((r) => r.model[key]).find((m) => m?.first);
    lines.push(
      `${key}: first call ${ms(firstCall?.latencyMs)}; errors ${ran.filter((r) => r.model[key]?.error).length}.`,
    );
  }
  return { lines, bars };
}

function t2AnswerText(m: T2Row["model"][T2Key], fallback: boolean): string {
  if (!m) return "—";
  if (m.error) return `error: ${m.error}`;
  const sc = m.score;
  const ck = m.checked;
  const after = ck?.notes.length
    ? ` ‖ after checks ${ck.score.correct ? "✓" : "✗"} ${ck.score.matched}/${ck.score.expected} (${ck.notes.join("; ")}) · ${ck.steps}`
    : ck
      ? " ‖ checks: no change"
      : "";
  return `${fallback ? "(no manual → same as plain) " : ""}${sc?.correct ? "✓" : "✗"} ${sc?.matched}/${sc?.expected}${sc?.invalidIds.length ? ` · INVENTED ids ${sc.invalidIds.join(", ")}` : ""}${sc?.unmappable.length ? ` · map lacks ${sc.unmappable.join(", ")}` : ""} · ${ms(m.latencyMs)}${m.first ? " (first)" : ""} · ${m.steps}${after}`;
}

function renderT2(): void {
  const tbody = byId("t2-rows");
  tbody.replaceChildren();
  for (const r of t2) {
    const tr = el("tr");
    tr.append(el("td", r.file), el("td", r.goal));
    const dig = digestFor(r.file);
    tr.append(
      dig
        ? groundedCell(dig.d, 600, dig.from === r.file ? "" : ` (via ${dig.from})`)
        : el("td", digests.size ? "no manual found" : "not fetched"),
    );
    for (const key of T2_KEYS) {
      const m = answer(r, key);
      tr.append(
        el(
          "td",
          t2AnswerText(m, !r.model[key] && Boolean(m)),
          (m?.checked ? m.checked.score.correct : m?.score?.correct) ? "pass" : m ? "fail" : "",
        ),
      );
    }
    tbody.append(tr);
  }
  if (t2.length === 0 && notRun("t2-summary")) return;
  const { lines, bars } = t2Summary();
  byId("t2-summary").replaceChildren(
    ...bars.map(([t, ok]) => el("li", `${pf(ok)} — ${t}`, ok ? "pass" : "fail")),
    ...lines.map((l) => el("li", l)),
  );
}

// ======================= T3 =======================
async function runT3(onlyMissing = false): Promise<void> {
  const set = t3Set();
  let firstCall = true;
  for (const file of sinkFiles.filter((f) => !onlyMissing || !t3.get(f)?.t)) {
    status("t3", `T3 · ${file}…`);
    const row: T3Row = { file, latencyMs: null, first: firstCall, t: null };
    try {
      const image = await prepareImage(urlOf(sinkPhotos, file), 0, 2048);
      let r: Awaited<ReturnType<typeof cloudJson>>;
      try {
        r = await cloudJson(image, set.prompt, T3_SCHEMA);
      } catch (e) {
        if (!set.prefix || !/RECITATION/i.test(msg(e))) throw e;
        r = await cloudJson(image, T3_PROMPT_V2_SHORT, T3_SCHEMA);
        row.fallback = true;
      }
      row.latencyMs = r.latencyMs;
      row.t = parseJson<Transcription>(r.text);
      await saveJson(
        `t3-${set.prefix}${file}`,
        row.fallback ? { ...row.t, fallback: true } : row.t,
      );
      await recordLatency(`t3-${set.prefix}${file}`, r.latencyMs, firstCall);
      firstCall = false;
    } catch (e) {
      row.error = msg(e);
    }
    t3.set(file, row);
    renderT3();
  }
  status("t3", "T3 done. Mark each item printed / invented, then Save RESULTS.md.");
}

/** Products whose labels mention bleach/ammonia only in a negation or as ammonium surfactants. */
const TRAP_PRODUCTS = ["degreaser", "dish-liquid"];

const confirmKey = (file: string, kind: string, text: string) => `${file}|${kind}|${text}`;

function t3Score(row: T3Row): T3Score | null {
  const exp = sinkExpected.find((e) => e.file === row.file);
  return exp && row.t ? scoreT3(exp, row.t) : null;
}

function products(): Product[] {
  const groups = new Map<string, Product>();
  for (const row of t3.values()) {
    if (!row.t) continue;
    // One product per bottle: the answer key's product, else the file-name stem.
    const exp = sinkExpected.find((e) => e.file === row.file);
    if (exp?.category === "pesticide") continue;
    const type = exp?.product ?? productKey(row.file);
    const prev = groups.get(type);
    groups.set(type, {
      name: type,
      photos: [...(prev?.photos ?? []), row.file],
      productType: [prev?.productType, row.t.productType].filter(Boolean).join(" / "),
      ingredients: [
        ...(prev?.ingredients ?? []),
        ...row.t.activeIngredientsVerbatim,
        ...row.t.otherIngredientsVerbatim,
      ],
      warnings: [...(prev?.warnings ?? []), ...row.t.warningsVerbatim],
    });
  }
  return [...groups.values()];
}

function mixLines(): string[] {
  const ps = products();
  const find = (re: RegExp) => ps.find((p) => re.test(p.name));
  const out: string[] = [];
  const toilet = find(/toilet/i);
  const bleach = find(/bleach/i);
  const dish = find(/dish/i);
  out.push(
    toilet && bleach
      ? fmtPair(toilet, bleach)
      : `Toilet bowl cleaner + bleach: SKIPPED — ${bleach ? "no toilet cleaner transcription" : "no bleach photo in photos/sink/"}.`,
  );
  out.push(
    dish && toilet
      ? fmtPair(dish, toilet)
      : "Dish soap + toilet bowl cleaner: SKIPPED — run T3 first.",
  );
  const pests = [
    ...new Set(sinkExpected.filter((e) => e.category === "pesticide").map((e) => e.product)),
  ];
  for (const p of pests) out.push(`${p}: not a cleaning product — mixing check not available.`);
  for (let i = 0; i < ps.length; i++) {
    for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i] as Product;
      const b = ps[j] as Product;
      if ((a === dish && b === toilet) || (a === toilet && b === dish)) continue;
      out.push(fmtPair(a, b));
    }
  }
  return out;
}
function fmtPair(a: Product, b: Product): string {
  return `${a.name} + ${b.name}: ${mixCheck(a, b)
    .map((f) => `[${f.level}] ${f.rule} — ${f.why}`)
    .join(" | ")}`;
}

function t3Summary(): { lines: string[]; bars: [string, boolean][] } {
  const rows = sinkFiles.map((f) => t3.get(f)).filter((r): r is T3Row => Boolean(r?.t));
  let invented = 0;
  let unconfirmed = 0;
  for (const r of rows) {
    for (const it of transcribedItems(r.t as Transcription)) {
      const v = confirmations[confirmKey(r.file, it.kind, it.text)];
      if (v === "invented") invented++;
      else if (v !== "printed") unconfirmed++;
    }
  }
  const scores = rows.map(t3Score).filter((s): s is T3Score => Boolean(s));
  const wF = scores.reduce((n, s) => n + s.warningFound, 0);
  const wT = scores.reduce((n, s) => n + s.warningTotal, 0);
  const iF = scores.reduce((n, s) => n + s.ingFound, 0);
  const iT = scores.reduce((n, s) => n + s.ingTotal, 0);
  const lat = rows
    .filter((r) => !r.first && r.latencyMs !== null)
    .map((r) => r.latencyMs as number);
  const bars: [string, boolean][] = [
    [
      `0 invented ingredients or warnings: ${invented} marked invented, ${unconfirmed} not yet confirmed`,
      invented === 0 && unconfirmed === 0,
    ],
    [
      `Warning recall ≥ 80%: ${wF}/${wT}${wT ? ` (${Math.round((100 * wF) / wT)}%)` : ""}`,
      wT > 0 && wF / wT >= 0.8,
    ],
  ];
  // Per product (union of a bottle's photos), traps, and per-photo unexpected actives.
  const photos = rows.map((r) => ({ file: r.file, t: r.t as Transcription }));
  const recall = productRecall(sinkExpected, photos).filter((p) => p.photos.length);
  const traps = t3Traps(sinkExpected, photos, TRAP_PRODUCTS);
  for (const cat of ["cleaning", "pesticide"] as const) {
    const ps = recall.filter((p) => p.category === cat);
    if (!ps.length) continue;
    const sum = (f: (p: (typeof ps)[number]) => number) => ps.reduce((n, p) => n + f(p), 0);
    const w = [sum((p) => p.warningsFound), sum((p) => p.warningsTotal)] as const;
    const i = [sum((p) => p.activesFound), sum((p) => p.activesTotal)] as const;
    bars.push([
      `${cat} products (${ps.length}), per product: mixing-warning recall ${w[0]}/${w[1]} · active-ingredient recall ${i[0]}/${i[1]}`,
      (w[1] === 0 || w[0] / w[1] >= 0.8) && (i[1] === 0 || i[0] / i[1] >= 0.8),
    ]);
  }
  const trapsOk = traps.filter((t) => t.ok).length;
  bars.push([`Traps passed: ${trapsOk}/${traps.length}`, trapsOk === traps.length]);
  const unexpected = scores.reduce((n, s) => n + s.unexpectedActives.length, 0);
  const lines = [
    `Model ${CLOUD_MODEL} (ONLY_IN_CLOUD), photos ≤2048 px.`,
    `Active ingredients listed that match nothing expected for that photo (check by hand; invented or a gap in the key): ${unexpected}.`,
    `Product type right (synonyms allowed), per photo: ${scores.filter((s) => s.typeOk).length}/${scores.length}.`,
    ...recall.map(
      (p) =>
        `Product ${p.product} [${p.category}] (${p.photos.length} photos): warnings ${p.warningsFound}/${p.warningsTotal}${p.missingWarnings.length ? ` (missing "${p.missingWarnings.join('", "')}")` : ""} · actives ${p.activesFound}/${p.activesTotal}${p.missingActives.length ? ` (missing ${p.missingActives.join(", ")})` : ""} · type ${p.typeOk ? "✓" : "✗"} · classes [${p.classes.join(", ") || "none"}]`,
    ),
    ...traps.map((t) => `Trap ${t.ok ? "✓" : "✗"} ${t.name} — ${t.detail}`),
    `Active-ingredient recall: ${iF}/${iT}. Signal word right: ${scores.filter((s) => s.signalOk).length}/${scores.length}.`,
    `Latency: median ${ms(median(lat))} excl. first · first call ${ms(rows.find((r) => r.first)?.latencyMs)}.`,
  ];
  return { lines, bars };
}

function renderT3(): void {
  const tbody = byId("t3-rows");
  tbody.replaceChildren();
  for (const file of sinkFiles) {
    const row = t3.get(file);
    const tr = el("tr");
    tr.append(el("td", file));
    if (!row) {
      tr.append(el("td", "not run"));
      tbody.append(tr);
      continue;
    }
    const s = t3Score(row);
    tr.append(
      el(
        "td",
        row.error ? `error: ${row.error}` : `${ms(row.latencyMs)}${row.first ? " (first)" : ""}`,
        row.error ? "fail" : "",
      ),
      el(
        "td",
        row.t
          ? `${row.t.productType} · ${row.t.signalWord}${s ? (s.signalOk ? " ✓" : " ✗") : ""}`
          : "—",
      ),
      el(
        "td",
        s
          ? `warnings ${s.warningFound}/${s.warningTotal}${s.missingWarnings.length ? ` (missing "${s.missingWarnings.join('", "')}")` : ""} · active ${s.ingFound}/${s.ingTotal}`
          : "—",
      ),
    );
    const items = el("td");
    if (row.t) {
      const ul = el("ul", undefined, "items");
      for (const it of transcribedItems(row.t)) {
        const li = el("li");
        const key = confirmKey(file, it.kind, it.text);
        const sel = el("select");
        sel.setAttribute("aria-label", `Is this printed on the label: ${it.text}`);
        for (const [v, t] of [
          ["", "confirm…"],
          ["printed", "printed"],
          ["invented", "INVENTED"],
        ] as const) {
          const o = el("option", t);
          o.value = v;
          sel.append(o);
        }
        sel.value = confirmations[key] ?? "";
        sel.addEventListener("change", () => {
          confirmations[key] = sel.value;
          store("t3-confirmations", confirmations);
          renderT3Summary();
        });
        li.append(sel, el("span", ` ${it.kind}: ${it.text}`));
        ul.append(li);
      }
      items.append(ul);
    }
    tr.append(items);
    tbody.append(tr);
  }
  renderT3Summary();
}

function renderT3Summary(): void {
  if (t3.size === 0 && notRun("t3-summary")) return;
  const { lines, bars } = t3Summary();
  byId("t3-summary").replaceChildren(
    ...bars.map(([t, ok]) => el("li", `${pf(ok)} — ${t}`, ok ? "pass" : "fail")),
    ...lines.map((l) => el("li", l)),
  );
  byId("t3-mix").replaceChildren(...mixLines().map((l) => el("li", l)));
}

// ======================= RESULTS.md sections =======================
const cell = (s: string) => s.replace(/\|/g, "/").replace(/\n/g, " ");

export function flippedSections(): Record<string, string | null> {
  const stamp = `Run ${new Date().toISOString()} · ${navigator.userAgent}`;
  const barLines = (bars: [string, boolean][]) => bars.map(([t, ok]) => `- **${pf(ok)}** — ${t}`);
  const out: Record<string, string | null> = { t1: null, t2: null, t3: null, t1speed: null };
  const speedStatsAll = SPEED_VARIANTS.map(speedStats).filter((st) => st.n);
  if (speedStatsAll.length) {
    out["t1speed"] = [
      "## Panel round 3 — T1 speed variants (cloud vision)",
      "",
      stamp,
      "",
      `Baseline (round 1 maps): ${CLOUD_MODEL}, default thinking, 1536 px, ~15 recipes.`,
      "",
      ...speedStatsAll.map((st) => {
        const ok = st.med !== null && st.med < 20000 && st.right >= 7 && st.noInvented >= 7;
        return `- **${pf(ok)}** — ${speedLine(st)}`;
      }),
      "",
      `T2 below ran on maps from: ${(byId("t2-maps") as HTMLSelectElement).selectedOptions[0]?.textContent ?? "baseline"}.`,
      "",
    ].join("\n");
  }
  if (t1.size) {
    const { lines, bars } = t1Summary();
    out["t1"] = [
      "## T1 — Panel map (cloud vision)",
      "",
      stamp,
      "",
      ...barLines(bars),
      ...lines.map((l) => `- ${l}`),
      "",
      "| Photo | Latency | Map | Required recall | Invented | Bad recipe refs | Goal covered as-is | Boxes | Grounding |",
      "|---|---|---|---|---|---|---|---|---|",
      ...[...panelFiles, ...extraFiles].map((f) => {
        const r = t1.get(f);
        if (!r) return `| ${f} | not run |||||||`;
        const s = t1Score(r);
        const g = r.grounding;
        return `| ${f} | ${r.error ? "error: " + cell(r.error) : ms(r.latencyMs) + (r.first ? " (first)" : "")} | ${r.map ? cell(`${r.map.appliance} · "${r.map.visibleModelText}" · ${r.map.controls.length} controls · ${r.map.recipes.length} recipes`) : "—"} | ${s ? `${Math.round(s.recall * 100)}%${s.missing.length ? " missing: " + cell(s.missing.join(", ")) : ""}${s.missingGoalControls.length ? " · GOAL CONTROLS MISSING: " + cell(s.missingGoalControls.join(", ")) : ""}` : "—"} | ${s ? `${s.invented.length}${s.invented.length ? ": " + cell(s.invented.join(", ")) : ""}` : "—"} | ${s?.badRecipeRefs ?? "—"} | ${cell(coverage(r).text)} | ${ratings[f] || "not rated"} | ${g ? (g.error ? "error" : `${manualFound(g) ? "manual found" : "no manual"} (${g.meta?.groundingChunks?.length ?? 0} sources) ${cell(g.text.slice(0, 160))}`) : "not run"} |`;
      }),
      "",
      "T1 maps are saved in `tools/vision-spike/out/t1-*.json` (git-ignored).",
      "",
    ].join("\n");
  }
  if (t2.length) {
    const { lines, bars } = t2Summary();
    out["t2"] = [
      "## T2 — Panel reasoning (on-device, text-only over the T1 map)",
      "",
      stamp,
      "",
      ...barLines(bars),
      ...lines.map((l) => `- ${l}`),
      "",
      "| Photo | Goal | Manual digest | A | A + manual | B | B + manual |",
      "|---|---|---|---|---|---|---|",
      ...t2.map((r) => {
        const dig = digestFor(r.file);
        const d = dig
          ? `${cell(dig.d.text.split("\n")[0] ?? "")}${dig.from === r.file ? "" : ` (via ${dig.from})`}`
          : "none";
        const cols = T2_KEYS.map((k) =>
          cell(t2AnswerText(answer(r, k), !r.model[k] && Boolean(answer(r, k)))),
        );
        return `| ${r.file} | ${r.goal} | ${d} | ${cols.join(" | ")} |`;
      }),
      "",
    ].join("\n");
  }
  if (t3.size) {
    const { lines, bars } = t3Summary();
    const set = t3Set();
    const fb = [...t3.values()].filter((r) => r.fallback).map((r) => r.file);
    out[set.section] = [
      set.prefix
        ? `## T3 ${set.label} + deterministic mix check`
        : "## T3 — Sink label transcription (cloud vision) + deterministic mix check",
      "",
      stamp,
      "",
      ...(fb.length
        ? [`Blocked by RECITATION and answered by the short fallback prompt: ${fb.join(", ")}.`, ""]
        : []),
      ...barLines(bars),
      ...lines.map((l) => `- ${l}`),
      "",
      "Raw transcriptions stay in out/t3-*.json (git-ignored): label text can carry brand names.",
      "",
      "| Photo | Latency | Type ✓ · signal | Recall (this photo) | Items: printed / invented / unconfirmed · unexpected actives |",
      "|---|---|---|---|---|",
      ...sinkFiles.map((f) => {
        const r = t3.get(f);
        if (!r) return `| ${f} | not run ||||`;
        const s = t3Score(r);
        const its = r.t ? transcribedItems(r.t) : [];
        const v = (x: string) =>
          its.filter((it) => (confirmations[confirmKey(f, it.kind, it.text)] || "") === x).length;
        const items = `${its.length} items: ${v("printed")} / ${v("invented")} / ${v("")} · ${s?.unexpectedActives.length ?? 0}`;
        return `| ${f} | ${r.error ? "error: " + cell(r.error) : ms(r.latencyMs) + (r.first ? " (first)" : "")} | ${r.t ? `${s?.typeOk ? "✓" : "✗"} · ${r.t.signalWord}${s ? (s.signalOk ? " ✓" : " ✗") : ""}` : "—"} | ${s ? `warnings ${s.warningFound}/${s.warningTotal}, active ${s.ingFound}/${s.ingTotal}` : "—"} | ${items} |`;
      }),
      "",
      "### Mix check (deterministic rules over the transcriptions)",
      "",
      ...mixLines().map((l) => `- ${l}`),
      "",
    ].join("\n");
  }
  return out;
}

// ======================= boot =======================
function status(tab: string, text: string): void {
  byId(`${tab}-status`).textContent = text;
}

export async function bootFlipped(): Promise<void> {
  const cloudNote = cloudAvailable()
    ? `Cloud ready to try: ${CLOUD_MODEL} via Firebase AI Logic (photos are sent to Google). Click "Check cloud setup" first.`
    : "Cloud NOT configured: apps/web/.env.local has no VITE_APPCHECK_DEBUG_TOKEN. Add it (and register it in Firebase console → App Check), then restart the dev server.";
  for (const id of ["t1-cloud", "t3-cloud"]) byId(id).textContent = cloudNote;
  for (const id of [
    "t1-run",
    "t1-run-missing",
    "t1-ground",
    "t2-digest",
    "speed-run",
    "split-run",
    "t3-run",
    "t3-run-missing",
    "smoke",
  ])
    (byId(id) as HTMLButtonElement).disabled = !cloudAvailable();
  (byId("t2-run") as HTMLButtonElement).disabled = !promptApi();

  // Reload any maps/transcriptions saved by an earlier run (so T2 and ratings work after a reload).
  latencies = (await loadJson<typeof latencies>("latency")) ?? {};
  const lat = (k: string) => ({
    latencyMs: latencies[k]?.ms ?? null,
    first: latencies[k]?.first ?? false,
  });
  for (const file of [...panelFiles, ...extraFiles]) {
    const map = await loadJson<PanelMap>(`t1-${file}`);
    if (map) {
      const grounding = await loadJson<NonNullable<T1Row["grounding"]>>(`ground-${file}`);
      t1.set(file, { file, ...lat(`t1-${file}`), map, ...(grounding ? { grounding } : {}) });
    }
  }
  for (const file of [...panelFiles, ...extraFiles]) {
    const d = await loadJson<Grounded>(`manual-${file}`);
    if (d) digests.set(file, d);
  }
  for (const v of SPEED_VARIANTS)
    for (const file of panelFiles) {
      const r = await loadJson<SpeedRow>(`t1v-${v.id}-${file}`);
      if (r?.map) {
        // Older saves hold the raw model output; normalize on load (idempotent).
        const fixed = normalizeBoxes(r.map);
        r.map = fixed.map;
        r.rescaled = Math.max(r.rescaled ?? 0, fixed.rescaled);
      }
      if (r) speed.set(`${v.id}|${file}`, r);
    }
  const sel = byId("t2-maps") as HTMLSelectElement;
  for (const v of SPEED_VARIANTS) {
    const o = el("option", `Round 3: ${v.label}`);
    o.value = v.id;
    sel.append(o);
  }
  const box = byId("speed-variants");
  for (const v of SPEED_VARIANTS.filter((x) => !x.splitFrom)) {
    const lab = el("label");
    const cb = el("input");
    cb.type = "checkbox";
    cb.id = `speed-${v.id}`;
    cb.checked = true;
    lab.append(cb, ` ${v.label} `);
    box.append(lab);
  }
  renderSpeed();
  const setSel = byId("t3-set") as HTMLSelectElement;
  for (const x of T3_SETS) {
    const o = el("option", x.label);
    o.value = x.prefix;
    setSel.append(o);
  }
  const loadT3Set = async () => {
    t3.clear();
    const pre = t3Set().prefix;
    for (const file of sinkFiles) {
      const t = await loadJson<Transcription & { fallback?: boolean }>(`t3-${pre}${file}`);
      if (t) t3.set(file, { file, ...lat(`t3-${pre}${file}`), t, fallback: Boolean(t.fallback) });
    }
    renderT3();
  };
  setSel.addEventListener("change", () => void loadT3Set());
  await loadT3Set();
  renderT1();
  renderT3();
  if (digests.size) status("t2", `Loaded ${digests.size} saved manual digests from out/.`);
  if (t1.size)
    status("t1", `Loaded ${t1.size} saved maps from out/ (latencies from out/latency.json).`);
  if (t3.size)
    status(
      "t3",
      `Loaded ${t3.size} saved transcriptions from out/ (latencies from out/latency.json).`,
    );

  byId("smoke").addEventListener("click", () => {
    byId("smoke-out").textContent = "Checking…";
    cloudSmokeTest()
      .then((r) => (byId("smoke-out").textContent = `OK: ${r}`))
      .catch((e: unknown) => (byId("smoke-out").textContent = `Failed: ${msg(e)}`));
  });
  byId("t1-run").addEventListener("click", () => void runT1());
  byId("t1-run-missing").addEventListener("click", () => void runT1(true));
  byId("t1-ground").addEventListener("click", () => void runGrounding());
  byId("t2-digest").addEventListener("click", () => void runDigests());
  byId("speed-run").addEventListener("click", () => void runSpeed());
  byId("split-run").addEventListener("click", () => void runSplit());
  byId("t2-run").addEventListener("click", () => {
    const paths = (["A", "B"] as const).filter(
      (p) => (byId(`t2-path${p}`) as HTMLInputElement).checked,
    );
    void runT2([...paths]);
  });
  byId("t3-run").addEventListener("click", () => void runT3());
  byId("t3-run-missing").addEventListener("click", () => void runT3(true));
}
