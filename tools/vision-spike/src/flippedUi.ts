/**
 * Tabs T1–T3 for the flipped hybrid design. Model output is rendered with textContent only.
 * The one exception is Google's grounding Search Suggestions (renderedContent), which the
 * grounding terms require us to display; it goes into a shadow root as the SDK docs recommend.
 */
import { CLOUD_MODEL, cloudGrounded, cloudJson, cloudSmokeTest, type CloudResult } from "./cloud";
import {
  bestRecipe,
  idsFor,
  mixCheck,
  RECIPE_MATCH_BAR,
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
const panelFiles = Object.keys(panelPhotos).map(base).sort();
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
  grounding?: { text: string; latencyMs: number; meta: CloudResult["grounding"]; error?: string };
}
interface T2Row {
  file: string;
  goal: string;
  recipeGoal: string | null;
  similarity: number;
  recipeScore: StepsScore | null;
  model: Partial<
    Record<
      "A" | "B",
      {
        score: StepsScore | null;
        latencyMs: number | null;
        first: boolean;
        steps: string;
        error?: string;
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
}

const t1 = new Map<string, T1Row>();
const t2: T2Row[] = [];
const t3 = new Map<string, T3Row>();
const ratings = load<Record<string, string>>("t1-box-ratings", {});
const confirmations = load<Record<string, string>>("t3-confirmations", {});

// ======================= T1 =======================
async function runT1(): Promise<void> {
  let firstCall = true;
  for (const file of panelFiles) {
    status("t1", `T1 · ${file}…`);
    const row: T1Row = { file, latencyMs: null, first: firstCall, map: null };
    try {
      row.image = await prepareImage(urlOf(panelPhotos, file), rotations[file] ?? 0, 1536);
      const r = await cloudJson(row.image, T1_PROMPT, T1_SCHEMA);
      row.latencyMs = r.latencyMs;
      row.map = parseJson<PanelMap>(r.text);
      await saveJson(`t1-${file}`, row.map);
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
  for (const file of panelFiles) {
    const row = t1.get(file);
    const goal = goals.find((g) => g.file === file)?.goal;
    if (!row?.map || !goal) continue;
    status("t1", `Grounding · ${file}…`);
    try {
      const r = await cloudGrounded(groundingPrompt(row.map, goal));
      row.grounding = { text: r.text, latencyMs: r.latencyMs, meta: r.grounding };
    } catch (e) {
      row.grounding = { text: "", latencyMs: 0, meta: undefined, error: msg(e) };
    }
    renderT1();
  }
  status("t1", "Grounding done.");
}

function manualFound(g: NonNullable<T1Row["grounding"]>): boolean {
  return /^\s*MANUAL FOUND/i.test(g.text) && (g.meta?.groundingChunks?.length ?? 0) > 0;
}

function t1Score(row: T1Row): T1Score | null {
  const cl = checklists[row.file];
  const exp = goals.find((g) => g.file === row.file)?.expected ?? [];
  return row.map && cl ? scoreT1(row.map, cl, exp) : null;
}

function coverage(row: T1Row): { text: string; covered: boolean } {
  const g = goals.find((x) => x.file === row.file);
  if (!row.map || !g) return { text: "—", covered: false };
  const best = bestRecipe(row.map, g.goal);
  if (!best) return { text: "no recipes", covered: false };
  const s = scoreSteps(row.map, g.expected, best.recipe.steps);
  const covered = best.similarity >= RECIPE_MATCH_BAR && s.correct;
  return {
    covered,
    text: `${covered ? "✓" : "✗"} "${best.recipe.goal}" (similarity ${best.similarity.toFixed(2)}, steps ${s.matched}/${s.expected}${s.unmappable.length ? `, map lacks ${s.unmappable.join(", ")}` : ""})`,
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
    const exp = goals.find((g) => g.file === row.file)?.expected ?? [];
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
  const td = el("td");
  const g = row.grounding;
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
      `${manualFound(g) ? "Manual found" : "No manual found"} · ${ms(g.latencyMs)}`,
      manualFound(g) ? "pass" : "fail",
    ),
  );
  td.append(el("div", g.text.slice(0, 400), "small"));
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
    `Grounding (Google Search): manual found for ${found}/${grounded.length} photos tried.`,
  ];
  return { lines, bars };
}

function renderT1(): void {
  const tbody = byId("t1-rows");
  tbody.replaceChildren();
  for (const file of panelFiles) {
    const row = t1.get(file);
    const tr = el("tr");
    tr.append(el("td", file));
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

function renderT1Summary(): void {
  const { lines, bars } = t1Summary();
  const ul = byId("t1-summary");
  ul.replaceChildren(
    ...bars.map(([t, ok]) => el("li", `${pf(ok)} — ${t}`, ok ? "pass" : "fail")),
    ...lines.map((l) => el("li", l)),
  );
}

// ======================= T2 =======================
async function runT2(paths: ("A" | "B")[]): Promise<void> {
  t2.length = 0;
  const firstDone = new Set<string>();
  for (const g of goals) {
    const map = t1.get(g.file)?.map ?? null;
    const row: T2Row = {
      file: g.file,
      goal: g.goal,
      recipeGoal: null,
      similarity: 0,
      recipeScore: null,
      model: {},
    };
    t2.push(row);
    if (!map) {
      renderT2();
      continue;
    }
    const best = bestRecipe(map, g.goal);
    if (best) {
      row.recipeGoal = best.recipe.goal;
      row.similarity = best.similarity;
      row.recipeScore = scoreSteps(map, g.expected, best.recipe.steps);
    }
    for (const p of paths) {
      status("t2", `T2 · path ${p} · ${g.file}…`);
      const isFirst = !firstDone.has(p);
      try {
        const r = await (p === "A" ? runTextA : runTextB)(
          T2_SYSTEM,
          t2Prompt(map, g.goal),
          t2Schema(map),
        );
        const out = parseJson<{ steps: { controlId: string; action: string }[] }>(r.text);
        row.model[p] = {
          score: scoreSteps(map, g.expected, out.steps ?? []),
          latencyMs: r.latencyMs,
          first: isFirst,
          steps: (out.steps ?? []).map((s) => `${s.action} ${s.controlId}`).join(" → "),
        };
        firstDone.add(p);
      } catch (e) {
        row.model[p] = { score: null, latencyMs: null, first: isFirst, steps: "", error: msg(e) };
      }
      renderT2();
    }
  }
  status("t2", "T2 done.");
}

/** Final pipeline answer: a matching recipe if the cheap lookup is confident, otherwise the model. */
function finalCorrect(row: T2Row, p: "A" | "B"): boolean {
  if (row.recipeScore && row.similarity >= RECIPE_MATCH_BAR) return row.recipeScore.correct;
  return row.model[p]?.score?.correct ?? false;
}

function t2Summary(): { lines: string[]; bars: [string, boolean][] } {
  const bars: [string, boolean][] = [];
  const lines: string[] = [];
  const n = goals.length;
  const recipeHits = t2.filter((r) => r.similarity >= RECIPE_MATCH_BAR).length;
  lines.push(
    `Cheap recipe lookup (no model) was confident for ${recipeHits}/${t2.length} goals; correct for ${t2.filter((r) => r.similarity >= RECIPE_MATCH_BAR && r.recipeScore?.correct).length}.`,
  );
  const unmappable = t2.filter(
    (r) => (r.recipeScore?.unmappable.length ?? 0) > 0 || !t1.get(r.file)?.map,
  );
  if (unmappable.length)
    lines.push(
      `Goals impossible because the T1 map lacks a needed control: ${unmappable.map((r) => r.file).join(", ")}.`,
    );
  for (const p of ["A", "B"] as const) {
    const ran = t2.filter((r) => r.model[p]);
    if (!ran.length) continue;
    const right = t2.filter((r) => finalCorrect(r, p)).length;
    const modelRight = ran.filter((r) => r.model[p]?.score?.correct).length;
    const invalid = ran.reduce((k, r) => k + (r.model[p]?.score?.invalidIds.length ?? 0), 0);
    const lat = ran
      .filter((r) => !r.model[p]?.first && r.model[p]?.latencyMs != null)
      .map((r) => r.model[p]?.latencyMs as number);
    const med = median(lat);
    bars.push([`Path ${p}: goals right (recipe-or-model) ≥ 7/${n}: ${right}/${n}`, right >= 7]);
    bars.push([`Path ${p}: 0 invented ids: ${invalid}`, invalid === 0]);
    bars.push([
      `Path ${p}: latency < 5 s (median excl. first): ${ms(med)}`,
      med !== null && med < 5000,
    ]);
    lines.push(
      `Path ${p}: model alone right ${modelRight}/${ran.length}; first call ${ms(ran.find((r) => r.model[p]?.first)?.model[p]?.latencyMs)}; errors ${ran.filter((r) => r.model[p]?.error).length}.`,
    );
  }
  return { lines, bars };
}

function renderT2(): void {
  const tbody = byId("t2-rows");
  tbody.replaceChildren();
  for (const r of t2) {
    const tr = el("tr");
    tr.append(el("td", r.file), el("td", r.goal));
    tr.append(
      el(
        "td",
        r.recipeGoal
          ? `${r.recipeScore?.correct ? "✓" : "✗"} "${r.recipeGoal}" (sim ${r.similarity.toFixed(2)}${r.similarity >= RECIPE_MATCH_BAR ? ", used" : ", not confident"})`
          : t1.get(r.file)?.map
            ? "no recipes"
            : "no T1 map — run T1 first",
        r.similarity >= RECIPE_MATCH_BAR ? (r.recipeScore?.correct ? "pass" : "fail") : "",
      ),
    );
    for (const p of ["A", "B"] as const) {
      const m = r.model[p];
      tr.append(
        el(
          "td",
          !m
            ? "—"
            : m.error
              ? `error: ${m.error}`
              : `${m.score?.correct ? "✓" : "✗"} ${m.score?.matched}/${m.score?.expected}${m.score?.invalidIds.length ? ` · INVENTED ids ${m.score.invalidIds.join(", ")}` : ""}${m.score?.unmappable.length ? ` · map lacks ${m.score.unmappable.join(", ")}` : ""} · ${ms(m.latencyMs)}${m.first ? " (first)" : ""} · ${m.steps}`,
          m?.score?.correct ? "pass" : m ? "fail" : "",
        ),
      );
    }
    tbody.append(tr);
  }
  const { lines, bars } = t2Summary();
  byId("t2-summary").replaceChildren(
    ...bars.map(([t, ok]) => el("li", `${pf(ok)} — ${t}`, ok ? "pass" : "fail")),
    ...lines.map((l) => el("li", l)),
  );
}

// ======================= T3 =======================
async function runT3(): Promise<void> {
  let firstCall = true;
  for (const file of sinkFiles) {
    status("t3", `T3 · ${file}…`);
    const row: T3Row = { file, latencyMs: null, first: firstCall, t: null };
    try {
      const image = await prepareImage(urlOf(sinkPhotos, file), 0, 2048);
      const r = await cloudJson(image, T3_PROMPT, T3_SCHEMA);
      row.latencyMs = r.latencyMs;
      row.t = parseJson<Transcription>(r.text);
      await saveJson(`t3-${file}`, row.t);
      firstCall = false;
    } catch (e) {
      row.error = msg(e);
    }
    t3.set(file, row);
    renderT3();
  }
  status("t3", "T3 done. Mark each item printed / invented, then Save RESULTS.md.");
}

const confirmKey = (file: string, kind: string, text: string) => `${file}|${kind}|${text}`;

function t3Score(row: T3Row): T3Score | null {
  const exp = sinkExpected.find((e) => e.file === row.file);
  return exp && row.t ? scoreT3(exp, row.t) : null;
}

function products(): Product[] {
  const groups = new Map<string, Product>();
  for (const row of t3.values()) {
    if (!row.t) continue;
    const type = sinkExpected.find((e) => e.file === row.file)?.productType ?? row.t.productType;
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
  const lines = [
    `Model ${CLOUD_MODEL} (ONLY_IN_CLOUD), photos ≤2048 px.`,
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
  const out: Record<string, string | null> = { t1: null, t2: null, t3: null };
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
      ...panelFiles.map((f) => {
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
      "| Photo | Goal | Recipe lookup | Path A | Path B |",
      "|---|---|---|---|---|",
      ...t2.map((r) => {
        const m = (p: "A" | "B") => {
          const x = r.model[p];
          if (!x) return "—";
          if (x.error) return "error: " + cell(x.error);
          return `${x.score?.correct ? "✓" : "✗"} ${x.score?.matched}/${x.score?.expected}${x.score?.invalidIds.length ? " INVENTED " + x.score.invalidIds.join(", ") : ""} · ${ms(x.latencyMs)}${x.first ? " (first)" : ""} · ${cell(x.steps)}`;
        };
        return `| ${r.file} | ${r.goal} | ${r.recipeGoal ? `${r.recipeScore?.correct ? "✓" : "✗"} ${cell(r.recipeGoal)} (sim ${r.similarity.toFixed(2)})` : "—"} | ${m("A")} | ${m("B")} |`;
      }),
      "",
    ].join("\n");
  }
  if (t3.size) {
    const { lines, bars } = t3Summary();
    out["t3"] = [
      "## T3 — Sink label transcription (cloud vision) + deterministic mix check",
      "",
      stamp,
      "",
      ...barLines(bars),
      ...lines.map((l) => `- ${l}`),
      "",
      "| Photo | Latency | Type · signal | Recall | Transcribed items (your confirmation) |",
      "|---|---|---|---|---|",
      ...sinkFiles.map((f) => {
        const r = t3.get(f);
        if (!r) return `| ${f} | not run ||||`;
        const s = t3Score(r);
        const items = r.t
          ? transcribedItems(r.t)
              .map(
                (it) =>
                  `${it.kind}: "${it.text}" [${confirmations[confirmKey(f, it.kind, it.text)] || "unconfirmed"}]`,
              )
              .join("; ")
          : "";
        return `| ${f} | ${r.error ? "error: " + cell(r.error) : ms(r.latencyMs) + (r.first ? " (first)" : "")} | ${r.t ? cell(`${r.t.productType} · ${r.t.signalWord}`) : "—"} | ${s ? `warnings ${s.warningFound}/${s.warningTotal}, active ${s.ingFound}/${s.ingTotal}` : "—"} | ${cell(items)} |`;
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
  for (const id of ["t1-run", "t1-ground", "t3-run", "smoke"])
    (byId(id) as HTMLButtonElement).disabled = !cloudAvailable();
  (byId("t2-run") as HTMLButtonElement).disabled = !promptApi();

  // Reload any maps/transcriptions saved by an earlier run (so T2 and ratings work after a reload).
  for (const file of panelFiles) {
    const map = await loadJson<PanelMap>(`t1-${file}`);
    if (map) t1.set(file, { file, latencyMs: null, first: false, map });
  }
  for (const file of sinkFiles) {
    const t = await loadJson<Transcription>(`t3-${file}`);
    if (t) t3.set(file, { file, latencyMs: null, first: false, t });
  }
  renderT1();
  renderT3();
  if (t1.size) status("t1", `Loaded ${t1.size} saved maps from out/ (latency not re-measured).`);
  if (t3.size)
    status("t3", `Loaded ${t3.size} saved transcriptions from out/ (latency not re-measured).`);

  byId("smoke").addEventListener("click", () => {
    byId("smoke-out").textContent = "Checking…";
    cloudSmokeTest()
      .then((r) => (byId("smoke-out").textContent = `OK: ${r}`))
      .catch((e: unknown) => (byId("smoke-out").textContent = `Failed: ${msg(e)}`));
  });
  byId("t1-run").addEventListener("click", () => void runT1());
  byId("t1-ground").addEventListener("click", () => void runGrounding());
  byId("t2-run").addEventListener("click", () => {
    const paths = (["A", "B"] as const).filter(
      (p) => (byId(`t2-path${p}`) as HTMLInputElement).checked,
    );
    void runT2([...paths]);
  });
  byId("t3-run").addEventListener("click", () => void runT3());
}
