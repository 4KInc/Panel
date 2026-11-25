/**
 * Panel holdout test: new photos, never seen while the round-5 code checks were written.
 *
 * Fixed pipeline, no knobs (no tuning on these photos):
 * 1. T1 fast map: gemini-3.8-flash, thinking LOW, native box_2d, ~5 example tasks, 1536 px.
 * 2. T1 recipes call: text-only, default thinking, writes the example tasks from the fast map's
 *    control list (replaces the fast map's ~5, as in round 4).
 * 3. T2 round 5: ids renamed in code (canonicalizeMap), on-device answer (Path A and B), then the
 *    fixed code checks (postCheck). Scored on the answer after checks.
 *
 * Inputs (photos/holdout/, git-ignored as a whole: panel labels can carry brand names):
 * - *.jpg  the photos
 * - goals.json            [{ file, goal, expected: [labels in press order] }]
 * - panel-controls.json   { file: { required: [...], alsoOk: [...] } } for right/invented controls
 * - rotate.json           optional { file: degrees clockwise }
 */
import { cloudJson, cloudJsonText } from "./cloud";
import {
  canonicalizeMap,
  fromBox2d,
  idsFor,
  normalizeBoxes,
  postCheck,
  recipesPrompt,
  recipesSchema,
  scoreSteps,
  scoreT1,
  t1Box2dWithRecipes,
  T2_SYSTEM,
  t2Prompt,
  t2Schema,
  type Checklist,
  type PanelMap,
  type StepsScore,
  type T1Score,
} from "./flipped";
import { prepareImage, runTextA, runTextB, type PreparedImage } from "./paths";
import { median, type PanelExpected } from "./score";

const first = <T>(g: Record<string, unknown>): T | undefined =>
  Object.values(g)[0] as T | undefined;
const photos = import.meta.glob("../photos/holdout/*.{jpg,jpeg,png,JPG,JPEG,PNG}", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;
const goals = (
  first<PanelExpected[]>(
    import.meta.glob("../photos/holdout/goals.json", { eager: true, import: "default" }),
  ) ?? []
).filter((g) => g.file && g.goal && g.expected?.length);
const checklists =
  first<Record<string, Checklist>>(
    import.meta.glob("../photos/holdout/panel-controls.json", { eager: true, import: "default" }),
  ) ?? {};
const rotations =
  first<Record<string, number>>(
    import.meta.glob("../photos/holdout/rotate.json", { eager: true, import: "default" }),
  ) ?? {};
const base = (p: string) => p.split("/").pop() ?? p;
const urlOf = (file: string) => Object.entries(photos).find(([p]) => base(p) === file)?.[1] ?? "";

export const FAST_MAP = { thinking: "LOW", px: 1536, tasks: 5 } as const;
/** Bar from the decision: T2 ≥ 4/6 (scaled to the number of goals), 0 invented ids. */
export const t2Bar = (n: number) => Math.ceil((4 / 6) * n);

interface PhotoRow {
  file: string;
  goal: PanelExpected;
  image?: PreparedImage;
  fast: PanelMap | null;
  full: PanelMap | null;
  fastMs: number | null;
  recipesMs: number | null;
  first: boolean;
  t1?: T1Score | null;
  t2: Partial<Record<"A" | "B" | "C", T2Answer>>;
  error?: string;
}
interface T2Answer {
  raw: StepsScore;
  checked: StepsScore;
  steps: string;
  checkedSteps: string;
  notes: string[];
  latencyMs: number;
  first: boolean;
  error?: string;
}

const rows: PhotoRow[] = goals.map((g) => ({
  file: g.file,
  goal: g,
  fast: null,
  full: null,
  fastMs: null,
  recipesMs: null,
  first: false,
  t2: {},
}));

// ---------- tiny DOM helpers ----------
const byId = (id: string) => document.getElementById(id) as HTMLElement;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, cls?: string) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
const sec = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : `${(n / 1000).toFixed(1)} s`;
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const status = (t: string) => (byId("status").textContent = t);
const parseJson = <T>(text: string): T =>
  JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")) as T;
const stepText = (steps: readonly { controlId: string; action: string }[]) =>
  steps.map((s) => `${s.action} ${s.controlId}`).join(" → ");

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

const RATINGS_KEY = "vision-spike.holdout-box-ratings";
function loadRatings(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(RATINGS_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}
const ratings = loadRatings();
function saveRating(file: string, v: string): void {
  ratings[file] = v;
  try {
    localStorage.setItem(RATINGS_KEY, JSON.stringify(ratings));
  } catch {
    /* ratings just won't persist */
  }
}

// ---------- runs ----------
async function runT1(): Promise<void> {
  let firstCall = true;
  for (const row of rows) {
    // Photos already mapped (saved in out/) are kept; only new photos are mapped.
    if (row.full) continue;
    status(`T1 fast map · ${row.file}…`);
    try {
      row.image = await prepareImage(urlOf(row.file), rotations[row.file] ?? 0, FAST_MAP.px);
      const req = t1Box2dWithRecipes(FAST_MAP.tasks);
      const r = await cloudJson(row.image, req.prompt, req.schema, FAST_MAP.thinking);
      row.fast = normalizeBoxes(fromBox2d(parseJson(r.text))).map;
      row.fastMs = r.latencyMs;
      row.first = firstCall;
      firstCall = false;
      render();
      status(`T1 recipes call · ${row.file}…`);
      const rr = await cloudJsonText(recipesPrompt(row.fast), recipesSchema(row.fast));
      const { recipes } = parseJson<{ recipes: PanelMap["recipes"] }>(rr.text);
      row.full = { ...row.fast, recipes: recipes ?? [] };
      row.recipesMs = rr.latencyMs;
      delete row.error;
    } catch (e) {
      row.error = msg(e);
    }
    await saveJson(`ho-t1-${row.file}`, {
      fast: row.fast,
      full: row.full,
      fastMs: row.fastMs,
      recipesMs: row.recipesMs,
      first: row.first,
      error: row.error,
    });
    render();
  }
  status("T1 done. Rate each photo's boxes below, then run T2.");
}

async function runT2(paths: readonly ("A" | "B" | "C")[] = ["A", "B"]): Promise<void> {
  const firstDone = new Set<string>();
  for (const row of rows) {
    if (!row.full) continue;
    const map = canonicalizeMap(row.full).map;
    for (const p of paths) {
      status(`T2 · Path ${p} · ${row.file}…`);
      const isFirst = !firstDone.has(p);
      try {
        // Path C (cloud baseline): same system text, prompt and schema, ONLY_IN_CLOUD.
        const r =
          p === "C"
            ? await cloudJsonText(`${T2_SYSTEM}\n\n${t2Prompt(map, row.goal.goal)}`, t2Schema(map))
            : await (p === "A" ? runTextA : runTextB)(
                T2_SYSTEM,
                t2Prompt(map, row.goal.goal),
                t2Schema(map),
              );
        const steps =
          parseJson<{ steps?: { controlId: string; action: string }[] }>(r.text).steps ?? [];
        const pc = postCheck(map, row.goal.goal, steps);
        row.t2[p] = {
          raw: scoreSteps(map, row.goal.expected, steps),
          checked: scoreSteps(map, row.goal.expected, pc.steps),
          steps: stepText(steps),
          checkedSteps: stepText(pc.steps),
          notes: pc.notes,
          latencyMs: r.latencyMs,
          first: isFirst,
        };
        firstDone.add(p);
      } catch (e) {
        const empty = scoreSteps(map, row.goal.expected, []);
        row.t2[p] = {
          raw: empty,
          checked: empty,
          steps: "",
          checkedSteps: "",
          notes: [],
          latencyMs: 0,
          first: isFirst,
          error: msg(e),
        };
      }
      render();
    }
    await saveJson(`ho-t2-${row.file}`, row.t2);
  }
  status("T2 done. Save the results.");
}

async function loadSaved(): Promise<void> {
  for (const row of rows) {
    const t1 = await loadJson<Omit<PhotoRow, "file" | "goal" | "t2">>(`ho-t1-${row.file}`);
    if (t1) Object.assign(row, t1);
    const t2 = await loadJson<PhotoRow["t2"]>(`ho-t2-${row.file}`);
    if (t2) row.t2 = t2;
  }
  render();
}

// ---------- scoring ----------
export interface HoldoutSummary {
  bars: [string, boolean][];
  lines: string[];
}
function summary(): HoldoutSummary {
  const n = rows.length;
  const mapped = rows.filter((r) => r.full);
  const scored = mapped.map((r) => ({
    r,
    s: checklists[r.file]
      ? scoreT1(r.full as PanelMap, checklists[r.file] as Checklist, r.goal.expected)
      : null,
  }));
  const right = scored.filter((x) => x.s?.rightControls).length;
  const noInvented = scored.filter((x) => x.s && x.s.invented.length === 0).length;
  const inventedLabels = scored.flatMap((x) =>
    (x.s?.invented ?? []).map((l) => `${x.r.file}: ${l}`),
  );
  const rated = rows.filter((r) => ratings[r.file]);
  const goodOk = rated.filter((r) => ratings[r.file] !== "bad").length;
  const notFirst = rows.filter((r) => !r.first);
  const fastMed = median(notFirst.flatMap((r) => (r.fastMs === null ? [] : [r.fastMs])));
  const fullMed = median(
    notFirst.flatMap((r) =>
      r.fastMs === null || r.recipesMs === null ? [] : [r.fastMs + r.recipesMs],
    ),
  );
  const bars: [string, boolean][] = [];
  const lines: string[] = [
    `Holdout: ${n} new photos, one goal each. Fixed pipeline, nothing tuned on these photos: fast map (thinking ${FAST_MAP.thinking}, box_2d, ~${FAST_MAP.tasks} tasks, ${FAST_MAP.px} px), then a text-only recipes call; T2 = round 5 (ids renamed in code + code checks).`,
    `T1: right controls ${right}/${n} · no invented controls ${noInvented}/${n}${inventedLabels.length ? ` (invented: ${inventedLabels.join("; ")})` : ""} · boxes rated good/ok ${goodOk}/${rated.length} rated (${rows.map((r) => `${r.file} ${ratings[r.file] ?? "unrated"}`).join(", ")}).`,
    `T1 latency (median excl. first call): highlights ready (fast map) ${sec(fastMed)} · full map with example tasks ${sec(fullMed)}. Errors: ${rows.filter((r) => r.error).length}.`,
  ];
  for (const p of ["A", "B", "C"] as const) {
    const ans = rows.map((r) => r.t2[p]).filter((a): a is T2Answer => Boolean(a));
    if (!ans.length) continue;
    const rightChecked = ans.filter((a) => a.checked.correct).length;
    const rightRaw = ans.filter((a) => a.raw.correct).length;
    const invented = ans.reduce((k, a) => k + a.checked.invalidIds.length, 0);
    const lat = median(ans.filter((a) => !a.first && !a.error).map((a) => a.latencyMs));
    bars.push([
      `Path ${p}: goals right after code checks ≥ ${t2Bar(n)}/${n}: ${rightChecked}/${n}`,
      rightChecked >= t2Bar(n),
    ]);
    bars.push([`Path ${p}: 0 invented ids: ${invented}`, invented === 0]);
    lines.push(
      `Path ${p}: before checks ${rightRaw}/${n}; checks changed ${ans.filter((a) => a.notes.length).length} answers; median ${sec(lat)}; errors ${ans.filter((a) => a.error).length}.`,
    );
  }
  return { bars, lines };
}

function markdown(): string {
  const { bars, lines } = summary();
  const pf = (ok: boolean) => (ok ? "PASS" : "FAIL");
  const out = [
    "## Panel holdout (new photos, no tuning)",
    "",
    ...bars.map(([t, ok]) => `- **${pf(ok)}** — ${t}`),
    ...lines.map((l) => `- ${l}`),
    "",
    "| Photo | Goal | T1 | A (after checks) | B (after checks) | C cloud (after checks) |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  for (const r of rows) {
    const cl = checklists[r.file];
    const s = r.full && cl ? scoreT1(r.full, cl, r.goal.expected) : null;
    const t1 = r.error
      ? `error: ${r.error}`
      : s
        ? `${s.rightControls ? "✓" : "✗"} recall ${Math.round(s.recall * 100)}%, invented ${s.invented.length}, box ${ratings[r.file] ?? "unrated"}, ${sec(r.fastMs)} + ${sec(r.recipesMs)}`
        : "—";
    const t2 = (a?: T2Answer) =>
      !a
        ? "—"
        : a.error
          ? `error: ${a.error}`
          : `${a.checked.correct ? "✓" : "✗"} ${a.checked.matched}/${a.checked.expected}${a.checked.invalidIds.length ? ` · invented ${a.checked.invalidIds.join(", ")}` : ""} · ${a.checkedSteps}`;
    out.push(
      `| ${r.file} | ${r.goal.goal} | ${t1} | ${t2(r.t2.A)} | ${t2(r.t2.B)} | ${t2(r.t2.C)} |`,
    );
  }
  return out.join("\n") + "\n";
}

// ---------- render ----------
function boxCanvas(row: PhotoRow): HTMLCanvasElement | null {
  const map = row.full ?? row.fast;
  if (!map) return null;
  const canvas = el("canvas");
  canvas.setAttribute("aria-label", `Control boxes for ${row.file}`);
  const draw = (img: HTMLImageElement, w: number, h: number) => {
    canvas.width = 520;
    canvas.height = Math.round((h * 520) / w);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const goalIds = new Set(row.goal.expected.flatMap((e) => idsFor(map, e)));
    for (const c of map.controls) {
      const hit = goalIds.has(c.id);
      ctx.strokeStyle = hit ? "#ff2d55" : "#00c2ff";
      ctx.lineWidth = hit ? 3 : 1.5;
      const { x, y, w: bw, h: bh } = c.box;
      ctx.strokeRect(x * canvas.width, y * canvas.height, bw * canvas.width, bh * canvas.height);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.font = "11px system-ui";
      ctx.fillText(c.label.slice(0, 18), x * canvas.width + 2, y * canvas.height + 11);
    }
  };
  const show = (im: PreparedImage) => {
    const img = new Image();
    img.src = im.url;
    void img.decode().then(() => draw(img, im.width, im.height));
  };
  if (row.image) show(row.image);
  else
    void prepareImage(urlOf(row.file), rotations[row.file] ?? 0, FAST_MAP.px).then((im) => {
      row.image = im;
      show(im);
    });
  return canvas;
}

function render(): void {
  const list = byId("rows");
  list.replaceChildren();
  for (const row of rows) {
    const card = el("section", undefined, "card");
    card.append(el("h3", `${row.file} — “${row.goal.goal}”`));
    card.append(el("p", `Expected: ${row.goal.expected.join(" → ")}`, "muted"));
    if (!checklists[row.file])
      card.append(el("p", "No checklist in panel-controls.json yet.", "fail"));
    const cv = boxCanvas(row);
    if (cv) card.append(cv);
    const pick = el("select");
    pick.setAttribute("aria-label", `Box rating for ${row.file}`);
    for (const v of ["", "good", "ok", "bad"]) {
      const o = el("option", v || "rate boxes…");
      o.value = v;
      o.selected = (ratings[row.file] ?? "") === v;
      pick.append(o);
    }
    pick.onchange = () => {
      saveRating(row.file, pick.value);
      renderSummary();
    };
    card.append(pick);
    const s =
      row.full && checklists[row.file]
        ? scoreT1(row.full, checklists[row.file] as Checklist, row.goal.expected)
        : null;
    card.append(
      el(
        "p",
        row.error
          ? `T1 error: ${row.error}`
          : s
            ? `T1: ${s.rightControls ? "right controls" : "NOT right"} (recall ${Math.round(s.recall * 100)}%${s.missing.length ? `, missing ${s.missing.join(", ")}` : ""}${s.missingGoalControls.length ? `, goal controls missing ${s.missingGoalControls.join(", ")}` : ""}) · invented: ${s.invented.join(", ") || "none"} · fast map ${sec(row.fastMs)}, recipes call ${sec(row.recipesMs)}${row.first ? " (first call)" : ""}`
            : row.fast
              ? `Fast map ready in ${sec(row.fastMs)}; recipes call running…`
              : "T1 not run.",
      ),
    );
    for (const p of ["A", "B", "C"] as const) {
      const a = row.t2[p];
      if (!a) continue;
      card.append(
        el(
          "p",
          a.error
            ? `Path ${p}: error ${a.error}`
            : `Path ${p}: ${a.checked.correct ? "✓" : "✗"} ${a.checked.matched}/${a.checked.expected}${a.checked.invalidIds.length ? ` · INVENTED ${a.checked.invalidIds.join(", ")}` : ""} · ${sec(a.latencyMs)} · ${a.checkedSteps}${a.notes.length ? ` (checks: ${a.notes.join("; ")}; before: ${a.steps})` : ""}`,
          a.checked.correct ? "pass" : "fail",
        ),
      );
    }
    list.append(card);
  }
  renderSummary();
}

function renderSummary(): void {
  const { bars, lines } = summary();
  byId("summary").replaceChildren(
    ...bars.map(([t, ok]) => el("li", `${ok ? "PASS" : "FAIL"} — ${t}`, ok ? "pass" : "fail")),
    ...lines.map((l) => el("li", l)),
  );
}

async function saveResults(): Promise<void> {
  const r = await fetch("/__save-results", {
    method: "POST",
    body: JSON.stringify({ holdout: markdown() }),
  });
  status(r.ok ? "Saved results-holdout.md and RESULTS.md." : `Save failed: ${r.status}`);
}

function boot(): void {
  if (!goals.length) {
    status(
      "No holdout goals yet: copy the photos and goals.json from ~/Documents/pixel-photos-4/ into photos/holdout/.",
    );
    return;
  }
  const missing = goals.filter((g) => !urlOf(g.file)).map((g) => g.file);
  status(
    missing.length
      ? `Missing photos: ${missing.join(", ")}`
      : `${goals.length} holdout photos ready.`,
  );
  byId("run-t1").onclick = () => void runT1();
  byId("run-t2").onclick = () => void runT2();
  byId("run-t2c").onclick = () => void runT2(["C"]);
  byId("save").onclick = () => void saveResults();
  void loadSaved();
}
boot();
