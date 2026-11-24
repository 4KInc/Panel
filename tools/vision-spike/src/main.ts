/** Vision spike page. Model output is rendered with textContent only (never as HTML). */
import {
  appCheckStatus,
  cloudAvailable,
  downloadImageModel,
  imageAvailability,
  prepareImage,
  promptApi,
  runPathA,
  runPathB,
  runPathC,
  type CallResult,
  type PathId,
  type PreparedImage,
} from "./paths";
import { bootFlipped, flippedSections } from "./flippedUi";
import { PANEL_SCHEMA, SINK_SCHEMA, panelPrompt, sinkPrompt } from "./schemas";
import {
  controlMatch,
  median,
  scorePanel,
  scoreSink,
  type PanelExpected,
  type PanelOutput,
  type SinkExpected,
  type SinkOutput,
  type SinkScore,
} from "./score";

type Idea = "panel" | "sink";

const panelPhotos = import.meta.glob("../photos/panel/*.{jpg,jpeg,png,JPG,JPEG,PNG}", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;
const sinkPhotos = import.meta.glob("../photos/sink/*.{jpg,jpeg,png,JPG,JPEG,PNG}", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;
const panelGoals = Object.values(
  import.meta.glob("../photos/panel/goals.json", { eager: true, import: "default" }),
)[0] as PanelExpected[] | undefined;
const panelChecklist = (Object.values(
  import.meta.glob("../photos/panel/panel-controls.json", { eager: true, import: "default" }),
)[0] ?? {}) as Record<string, { required?: string[]; alsoOk?: string[] }>;
const panelInventory: Record<string, string[]> = Object.fromEntries(
  Object.entries(panelChecklist)
    .filter(([k]) => !k.startsWith("_"))
    .map(([k, v]) => [k, [...(v.required ?? []), ...(v.alsoOk ?? [])]]),
);
const panelRotate = (Object.values(
  import.meta.glob("../photos/panel/rotate.json", { eager: true, import: "default" }),
)[0] ?? {}) as Record<string, number>;
const sinkExpected = Object.values(
  import.meta.glob("../photos/sink/expected.json", { eager: true, import: "default" }),
)[0] as SinkExpected[] | undefined;

const basename = (p: string) => p.split("/").pop() ?? p;

interface Row {
  idea: Idea;
  file: string;
  path: PathId;
  warmup: boolean;
  latencyMs: number | null;
  pass: boolean | null;
  loose: boolean | null;
  hallucinations: string[];
  stepsReturned: number | null;
  ranOn: string;
  detail: string;
  maxSide?: number;
  sink?: SinkScore;
  error?: string;
  output?: PanelOutput | SinkOutput;
  image?: PreparedImage;
}

const rows: Row[] = [];
const firstCallDone = new Set<PathId>();

// ---------- tiny DOM helpers (textContent only) ----------
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, cls?: string) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
const $ = (id: string) => document.getElementById(id) as HTMLElement;

function log(msg: string): void {
  const li = el("li", msg);
  $("log").prepend(li);
}

// ---------- run ----------
function selectedPaths(): PathId[] {
  return (["A", "B", "C"] as const).filter((p) => ($(`path${p}`) as HTMLInputElement).checked);
}

async function runOne(idea: Idea, file: string, url: string, path: PathId): Promise<Row> {
  const panelExp = panelGoals?.find((g) => g.file === file);
  const sinkExp = sinkExpected?.find((g) => g.file === file);
  const prompt =
    idea === "panel" ? panelPrompt(panelExp?.goal ?? "use this appliance") : sinkPrompt();
  const schema = idea === "panel" ? PANEL_SCHEMA : SINK_SCHEMA;
  const warmup = !firstCallDone.has(path);
  firstCallDone.add(path);
  const row: Row = {
    idea,
    file,
    path,
    warmup,
    latencyMs: null,
    pass: null,
    loose: null,
    hallucinations: [],
    stepsReturned: null,
    ranOn: "—",
    detail: "",
  };
  // Labels have small print: try 1536 px first for sink, fall back to 1024 px if the call fails.
  const sizes = idea === "sink" ? [1536, 1024] : [1024];
  let result: CallResult | null = null;
  for (const maxSide of sizes) {
    try {
      row.image = await prepareImage(url, idea === "panel" ? (panelRotate[file] ?? 0) : 0, maxSide);
    } catch (e) {
      row.error = `could not decode photo: ${(e as Error).message}`;
      return row;
    }
    row.maxSide = maxSide;
    try {
      result =
        path === "A"
          ? await runPathA(row.image, prompt, schema)
          : path === "B"
            ? await runPathB(row.image, prompt, schema)
            : await runPathC(row.image, prompt, schema);
      delete row.error;
      row.detail = "";
      break;
    } catch (e) {
      row.error = `${(e as Error).message} (at ${maxSide} px)`;
      row.detail = "call failed";
    }
  }
  if (!result || !row.image) {
    if (row.warmup) firstCallDone.delete(path);
    return row;
  }
  const image = row.image;
  row.latencyMs = result.latencyMs;
  row.ranOn = result.ranOn;
  let parsed: unknown;
  try {
    parsed = JSON.parse(result.text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    row.error = "invalid JSON";
    row.detail = result.text.slice(0, 200);
    return row;
  }
  if (idea === "panel") {
    const out = parsed as PanelOutput;
    row.output = out;
    row.stepsReturned = out.steps?.length ?? 0;
    if (panelExp) {
      const sc = scorePanel(panelExp, out, panelInventory[file] ?? []);
      row.pass = sc.strict;
      row.loose = sc.loose;
      row.hallucinations = [...sc.hallucinations];
      const steps = [...(out.steps ?? [])].sort((a, b) => a.order - b.order);
      row.detail = `strict ${sc.stepHits.map((h) => (h ? "✓" : "✗")).join("")} | expected ${panelExp.expected.join(" → ")} | model ${steps.map((st) => st.controlLabel).join(" → ")} | top3 ${(out.top3PerStep ?? []).map((t) => `[${t.join(", ")}]`).join(" ")}${image.rotated ? ` | rotated ${image.rotated}°` : ""}`;
    } else {
      row.detail = "no entry in goals.json";
    }
  } else {
    const out = parsed as SinkOutput;
    row.output = out;
    if (sinkExp) {
      const sc = scoreSink(sinkExp, out);
      row.sink = sc;
      row.pass = sc.pass;
      const ing = sc.ingTotal ? `${sc.ingFound}/${sc.ingTotal}` : "n/a";
      row.detail = `${image.width}×${image.height} px | type ${sc.typeOk ? "✓" : "✗"} (${out.productType}; top3 ${(out.top3ProductTypes ?? []).join(", ")}) | signal ${sc.signalWordOk ? "✓" : "✗"} ${out.signalWord} (expected ${sinkExp.signalWord}) | mix ${sc.mixTotal ? `${sc.mixFound}/${sc.mixTotal}` : "n/a"}${sc.missingMix.length ? ` missing "${sc.missingMix.join('", "')}"` : ""} (got ${JSON.stringify(out.mixWarnings ?? [])}) | active ingredients ${ing} (got ${JSON.stringify(out.activeIngredients ?? [])})`;
    } else {
      row.detail = "no entry in expected.json";
    }
  }
  return row;
}

async function runIdea(idea: Idea): Promise<void> {
  const photos = idea === "panel" ? panelPhotos : sinkPhotos;
  const entries = Object.entries(photos);
  if (entries.length === 0) {
    log(`No ${idea} photos found in tools/vision-spike/photos/${idea}/`);
    return;
  }
  for (const path of selectedPaths()) {
    for (const [p, url] of entries) {
      const file = basename(p);
      log(`${idea} · path ${path} · ${file}…`);
      const row = await runOne(idea, file, url, path);
      rows.push(row);
      render();
    }
  }
}

// ---------- render ----------
function drawBoxes(row: Row): HTMLCanvasElement | null {
  if (row.idea !== "panel" || !row.image || !row.output) return null;
  const expected = panelGoals?.find((g) => g.file === row.file)?.expected ?? [];
  const img = new Image();
  img.src = row.image.url;
  const canvas = document.createElement("canvas");
  const scale = 320 / row.image.width;
  canvas.width = 320;
  canvas.height = Math.round(row.image.height * scale);
  canvas.setAttribute("aria-label", `Predicted control positions for ${row.file}`);
  void img.decode().then(() => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const stepLabels = new Set((row.output as PanelOutput).steps?.map((s) => s.controlLabel));
    for (const c of (row.output as PanelOutput).controls ?? []) {
      const r = c.approxRegion;
      if (!r) continue;
      const inSteps = stepLabels.has(c.label) || expected.some((e) => controlMatch(e, c.label));
      ctx.strokeStyle = inSteps ? "#ff2d55" : "#00c2ff";
      ctx.lineWidth = inSteps ? 3 : 1.5;
      ctx.strokeRect(
        r.x * canvas.width,
        r.y * canvas.height,
        r.w * canvas.width,
        r.h * canvas.height,
      );
      ctx.fillStyle = ctx.strokeStyle;
      ctx.font = "11px system-ui";
      ctx.fillText(c.label.slice(0, 18), r.x * canvas.width + 2, r.y * canvas.height + 11);
    }
  });
  return canvas;
}

interface Summary {
  idea: Idea;
  path: PathId;
  pass: number;
  loose: number;
  scored: number;
  total: number;
  hallucinations: number;
  medianMs: number | null;
  warmupMs: number | null;
  errors: number;
  signalOk: number;
  mixFound: number;
  mixTotal: number;
  ingFound: number;
  ingTotal: number;
}

function summary(): Summary[] {
  const out: Summary[] = [];
  for (const idea of ["panel", "sink"] as const) {
    for (const path of ["A", "B", "C"] as const) {
      const rs = rows.filter((r) => r.idea === idea && r.path === path);
      if (rs.length === 0) continue;
      const lat = rs
        .filter((r) => !r.warmup && r.latencyMs !== null)
        .map((r) => r.latencyMs as number);
      out.push({
        idea,
        path,
        pass: rs.filter((r) => r.pass === true).length,
        loose: rs.filter((r) => r.loose === true).length,
        scored: rs.filter((r) => r.pass !== null).length,
        total: rs.length,
        hallucinations: rs.reduce((n, r) => n + r.hallucinations.length, 0),
        medianMs: median(lat),
        warmupMs: rs.find((r) => r.warmup)?.latencyMs ?? null,
        errors: rs.filter((r) => r.error).length,
        signalOk: rs.filter((r) => r.sink?.signalWordOk).length,
        mixFound: rs.reduce((n, r) => n + (r.sink?.mixFound ?? 0), 0),
        mixTotal: rs.reduce((n, r) => n + (r.sink?.mixTotal ?? 0), 0),
        ingFound: rs.reduce((n, r) => n + (r.sink?.ingFound ?? 0), 0),
        ingTotal: rs.reduce((n, r) => n + (r.sink?.ingTotal ?? 0), 0),
      });
    }
  }
  return out;
}

const pct = (a: number, b: number) => (b ? `${a}/${b} (${Math.round((100 * a) / b)}%)` : "n/a");
function summaryText(s: Summary): string {
  return s.idea === "panel"
    ? `strict ${s.pass}/${s.scored}, loose ${s.loose}/${s.scored} (${s.total} run, ${s.errors} errors, ${s.hallucinations} hallucinated steps)`
    : `pass ${s.pass}/${s.scored} (${s.total} run, ${s.errors} errors) · signal word ${pct(s.signalOk, s.scored)} · mix-warning recall ${pct(s.mixFound, s.mixTotal)} · active-ingredient recall ${pct(s.ingFound, s.ingTotal)}`;
}

const yn = (v: boolean | null) => (v === null ? "—" : v ? "PASS" : "fail");
const cls = (v: boolean | null) => (v === null ? "" : v ? "pass" : "fail");

function render(): void {
  const tbody = $("rows");
  tbody.replaceChildren();
  for (const r of rows) {
    const tr = el("tr");
    tr.append(
      el("td", r.idea),
      el("td", r.file),
      el("td", `${r.path} · ${r.ranOn}`),
      el("td", r.error ? "error" : yn(r.pass), r.error ? "fail" : cls(r.pass)),
      el("td", r.error ? "—" : yn(r.loose), cls(r.loose)),
      el(
        "td",
        r.hallucinations.length
          ? `${r.hallucinations.length}: ${r.hallucinations.join(", ")}`
          : "0",
      ),
      el("td", r.stepsReturned === null ? "—" : String(r.stepsReturned)),
      el("td", r.latencyMs === null ? "—" : `${r.latencyMs} ms${r.warmup ? " (first call)" : ""}`),
      el("td", r.error ? `${r.error}${r.detail ? " — " + r.detail : ""}` : r.detail),
    );
    const boxes = el("td");
    const c = drawBoxes(r);
    if (c) boxes.append(c);
    tr.append(boxes);
    tbody.append(tr);
  }
  const sum = $("summary");
  sum.replaceChildren();
  for (const s of summary()) {
    sum.append(
      el(
        "li",
        `${s.idea} · path ${s.path}: ${summaryText(s)} · median ${s.medianMs === null ? "—" : `${Math.round(s.medianMs)} ms`} excl. first call · first call ${s.warmupMs ?? "—"} ms`,
      ),
    );
  }
}

function section(idea: Idea): string | null {
  const rs = rows.filter((r) => r.idea === idea);
  if (rs.length === 0) return null;
  const sums = summary().filter((x) => x.idea === idea);
  const lat = (x: Summary) =>
    `median ${x.medianMs === null ? "—" : Math.round(x.medianMs) + " ms"} (excl. first) · first call ${x.warmupMs ?? "—"} ms`;
  return [
    `## ${idea === "panel" ? "Panel" : "Under the Sink"}`,
    "",
    `Run ${new Date().toISOString()} · ${navigator.userAgent}`,
    "",
    ...sums.map((x) => `- **Path ${x.path}:** ${summaryText(x)} · ${lat(x)}`),
    "",
    "| File | Path · ran on | Result | Latency | Detail |",
    "|---|---|---|---|---|",
    ...rs.map(
      (r) =>
        `| ${r.file} | ${r.path} · ${r.ranOn} | ${r.error ? "error" : yn(r.pass)}${idea === "panel" ? ` / loose ${yn(r.loose)} / halluc. ${r.hallucinations.length}` : ""} | ${r.latencyMs ?? "—"}${r.warmup ? " (first)" : ""} | ${((r.error ? r.error + " " : "") + r.detail).replace(/\|/g, "/")} |`,
    ),
    "",
    "<details><summary>Raw outputs</summary>",
    "",
    ...rs.map(
      (r) => `- ${r.file} / ${r.path}: \`${JSON.stringify(r.output ?? null).replace(/`/g, "'")}\``,
    ),
    "",
    "</details>",
    "",
  ].join("\n");
}

// ---------- boot ----------
async function boot(): Promise<void> {
  $("counts").textContent =
    `Found ${Object.keys(panelPhotos).length} panel photos (goals.json ${panelGoals ? "✓" : "missing"}), ${Object.keys(sinkPhotos).length} sink photos (expected.json ${sinkExpected ? "✓" : "missing"}).`;
  const avail = await imageAvailability();
  $("avail").textContent = `Prompt API (text + image) availability: ${avail}`;
  ($("pathA") as HTMLInputElement).disabled = !promptApi();
  ($("pathB") as HTMLInputElement).disabled = !promptApi();
  const c = $("pathC") as HTMLInputElement;
  c.disabled = !cloudAvailable();
  $("cloudNote").textContent = cloudAvailable()
    ? "Path C sends each photo to Google's cloud via Firebase AI Logic."
    : "Path C disabled: no VITE_APPCHECK_DEBUG_TOKEN in apps/web/.env.local.";
  if (avail === "downloadable" || avail === "downloading") $("download").hidden = false;
}

$("download").addEventListener("click", () => {
  void downloadImageModel((p) => ($("avail").textContent = `Downloading… ${Math.round(p * 100)}%`))
    .then(boot)
    .catch((e: Error) => log(`Download failed: ${e.message}`));
});
$("runPanel").addEventListener("click", () => void runIdea("panel").then(() => log("Panel done.")));
$("runSink").addEventListener("click", () => void runIdea("sink").then(() => log("Sink done.")));
$("runAll").addEventListener("click", () => {
  const ideaOn = (i: Idea) => ($(`idea-${i}`) as HTMLInputElement).checked;
  void (ideaOn("panel") ? runIdea("panel") : Promise.resolve())
    .then(() => (ideaOn("sink") ? runIdea("sink") : undefined))
    .then(() => log("All done."));
});
function saveAll(): void {
  const body = JSON.stringify({
    panel: section("panel"),
    sink: section("sink"),
    ...flippedSections(),
  });
  void fetch("/__save-results", { method: "POST", body }).then((r) =>
    log(
      r.ok ? `Saved tools/vision-spike/RESULTS.md (App Check: ${appCheckStatus})` : "Save failed",
    ),
  );
}
$("save").addEventListener("click", saveAll);
$("save-all").addEventListener("click", saveAll);

// Tabs
for (const tab of document.querySelectorAll<HTMLButtonElement>("nav.tabs [data-tab]")) {
  tab.addEventListener("click", () => {
    for (const t of document.querySelectorAll<HTMLButtonElement>("nav.tabs [data-tab]")) {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      $(`tab-${t.dataset["tab"] ?? ""}`).hidden = !on;
    }
  });
}

void boot();
void bootFlipped();
