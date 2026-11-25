/**
 * Demo prep (5d): the whole app pipeline on the spike photos, in the running dev app (Chrome with
 * on-device AI). Not part of the app bundle. Photos and answer keys are read from the git-ignored
 * spike folders through the dev server; nothing here names a brand.
 *
 * In the page: `const m = await import("/eval/run-photos.ts");
 * m.start({ photos: "/@fs/<absolute repo path>/tools/vision-spike/photos" });` then poll
 * `window.__eval`. Results also go to localStorage "panel.eval" so a reload doesn't lose them.
 */
import { askPanel, type AskEnv, type AskResult } from "../src/ask/pipeline";
import { createAskCall } from "../src/ask/services";
import { bootstrapFirebase } from "../src/firebase/app";
import { createRemoteSettings } from "../src/ai/remote";
import { learnPanel, learnRecipes } from "../src/teach/learn";
import { preparePhoto } from "../src/teach/photo";
import { createTeachServices } from "../src/teach/services";
import type { PanelMap } from "@panel/core";
// The spike's scorer, unchanged.
import { scorePanel } from "../../../tools/vision-spike/src/score";

const SETS = [
  { set: "dev", dir: "panel" },
  { set: "holdout", dir: "holdout" },
] as const;

interface Goal {
  file: string;
  goal: string;
  expected: string[];
}

export interface AskRow {
  where: "device" | "cloud";
  run: number;
  ok: boolean;
  loose: boolean;
  ms: number;
  path: string;
  ranOn: string;
  steps: string;
  problem?: string;
  /** document.visibilityState when the ask started and ended (on-device AI may slow when hidden). */
  vis?: string;
}
export interface PhotoRow {
  set: string;
  file: string;
  goal: string;
  mapMs?: number;
  recipesMs?: number;
  controls?: number;
  recipes?: number;
  recipesError?: string;
  /** When each recipe part landed (ms after recipe writing started) and the count so far (5f). */
  parts?: string[];
  asks: AskRow[];
  error?: string;
}

const state: { rows: PhotoRow[]; done: boolean; at: string } = { rows: [], done: false, at: "" };
(window as unknown as { __eval: typeof state }).__eval = state;
const save = () => {
  try {
    localStorage.setItem("panel.eval", JSON.stringify(state));
  } catch {
    /* full or blocked: the window copy is enough */
  }
};

/** "[power icon]" → "power", so an icon button can match the key's "Power" (5e). */
export function iconName(label: string): string {
  const m = /^\[(.+?)(?:\s+icon)?\]$/i.exec(label.trim());
  return m?.[1] ? m[1] : label;
}

function toOutput(map: PanelMap, r: AskResult) {
  const label = (id: string) => iconName(map.controls.find((c) => c.id === id)?.label ?? id);
  return {
    controls: [],
    steps: r.answer.steps.map((s, i) => ({
      order: i + 1,
      controlLabel: s.action === "turn_to" && s.until ? s.until : label(s.controlId),
      action: `${s.action}${s.until ? ` ${s.until}` : ""}`,
    })),
    top3PerStep: [],
    confidence: 1,
  };
}

async function ask(map: PanelMap, g: Goal, env: AskEnv, where: AskRow["where"], run: number) {
  const t = performance.now();
  const v0 = document.visibilityState;
  const vis = () => `${v0[0]}${document.visibilityState[0]}`;
  try {
    const r = await askPanel(map, g.goal, env);
    const s = scorePanel(g, toOutput(map, r));
    const label = (id: string) => map.controls.find((c) => c.id === id)?.label ?? id;
    return {
      where,
      run,
      ok: s.strict,
      loose: s.loose,
      ms: r.latencyMs,
      path: r.path,
      ranOn: r.ranOn,
      steps: r.answer.steps
        .map(
          (x) =>
            `${x.action} ${label(x.controlId)}${x.until ? ` (${x.until})` : ""}${x.times && x.times > 1 ? ` ×${x.times}` : ""}`,
        )
        .join(" → "),
      vis: vis(),
    } satisfies AskRow;
  } catch (e) {
    return {
      where,
      run,
      ok: false,
      loose: false,
      ms: Math.round(performance.now() - t),
      path: "problem",
      ranOn: "-",
      steps: "",
      problem: String((e as Error)?.message ?? e),
      vis: vis(),
    } satisfies AskRow;
  }
}

export async function start(opts: {
  photos: string;
  only?: string[];
  sets?: ("dev" | "holdout")[];
  deviceRuns?: number;
}) {
  const SPIKE = opts.photos;
  state.rows = [];
  state.done = false;
  state.at = new Date().toISOString();
  const fb = bootstrapFirebase();
  const services = createTeachServices(fb);
  const remote = createRemoteSettings(fb.app);
  const base = {
    online: () => navigator.onLine,
    cloudEnabled: () => remote.cloudEnabled(),
    ruleToggles: () => remote.ruleToggles(),
  };
  // Same env as the app: device first, the cloud fallback only after a stall.
  const device: AskEnv = {
    ...base,
    call: createAskCall(fb),
    cloudCall: createAskCall(fb, "askFallback"),
    deviceReady: () => true,
  };
  // Cloud answers on purpose (the fallback route), for the device-vs-cloud comparison.
  const cloud: AskEnv = {
    ...base,
    call: createAskCall(fb, "askFallback"),
    deviceReady: () => true,
  };
  for (const { set, dir } of SETS) {
    if (opts.sets && !opts.sets.includes(set)) continue;
    const goals = (await (await fetch(`${SPIKE}/${dir}/goals.json`)).json()) as Goal[];
    for (const g of goals) {
      if (opts.only && !opts.only.includes(g.file)) continue;
      const row: PhotoRow = { set, file: g.file, goal: g.goal, asks: [] };
      state.rows.push(row);
      try {
        const blob = await (await fetch(`${SPIKE}/${dir}/${g.file}`)).blob();
        const photo = await preparePhoto(blob);
        let t = performance.now();
        const ctl = new AbortController();
        const map0 = await learnPanel(services, photo, { signal: ctl.signal });
        row.mapMs = Math.round(performance.now() - t);
        row.controls = map0.controls.length;
        t = performance.now();
        // No usual tasks: the recipes don't know the goal (no tuning to the answer key). If they
        // fail (60 s per attempt, one retry), ask on the map without recipes, as the app does.
        let map = map0;
        try {
          const t0 = t;
          row.parts = [];
          map = await learnRecipes(services, map0, [], {
            onPart: (m) =>
              row.parts?.push(`${Math.round(performance.now() - t0)}ms:${m.recipes.length}`),
          });
          row.recipes = map.recipes.length;
        } catch (e) {
          row.recipesError = String((e as Error)?.message ?? e);
        }
        row.recipesMs = Math.round(performance.now() - t);
        for (let run = 1; run <= (opts.deviceRuns ?? 2); run++)
          row.asks.push(await ask(map, g, device, "device", run));
        row.asks.push(await ask(map, g, cloud, "cloud", 1));
      } catch (e) {
        row.error = String((e as Error)?.message ?? e);
      }
      save();
    }
  }
  state.done = true;
  save();
  return state;
}
