// Robustness harness, browser side. Runs in a tab of the web dev server (so it uses the real Scan
// and Ask code, the browser's on-device model and the real cloud fallback), driven by serve.mjs:
//
//   const r = await import("/@fs/<repo>/tools/robustness/runner.ts");
//   r.run({ reps: 3 });                 // every photo: Scan (Quick check skipped), each goal 3×
//   r.run({ reuseMaps: true });         // Ask only, on the maps saved by an earlier run
//   window.__rob                        // progress
//
// Imports only apps/web modules (relative paths), never bare packages: this file sits outside the
// web app, so Vite resolves bare imports from here and would not find them.
import { DeviceAi } from "../../apps/web/src/ai/availability";
import { createRemoteSettings } from "../../apps/web/src/ai/remote";
import { askPanel } from "../../apps/web/src/ask/pipeline";
import { createAskCall } from "../../apps/web/src/ask/services";
import { bootstrapFirebase } from "../../apps/web/src/firebase/app";
import { learnPanel, learnRecipes } from "../../apps/web/src/teach/learn";
import * as photoMod from "../../apps/web/src/teach/photo";
import { createTeachServices } from "../../apps/web/src/teach/services";

type PanelMap = Awaited<ReturnType<typeof learnPanel>>;
// Older builds (the baseline) have no photo check and no rotation: optional here.
const { preparePhoto } = photoMod;
const checkPhoto =
  (photoMod as { checkPhoto?: (b: Blob) => Promise<unknown> }).checkPhoto ?? (async () => null);

interface Goal {
  goal: string;
}
interface Photo {
  key: string;
  name: string;
  goals: Goal[];
}

interface Progress {
  started: string;
  photos: number;
  done: number;
  asks: number;
  current: string;
  finished: boolean;
  errors: string[];
}

const SERVER = "http://127.0.0.1:8766";

export async function run(
  opts: { reps?: number; reuseMaps?: boolean; only?: string; server?: string } = {},
): Promise<Progress> {
  const server = opts.server ?? SERVER;
  const reps = opts.reps ?? 3;
  const post = (body: unknown) =>
    fetch(`${server}/log`, { method: "POST", body: JSON.stringify(body) }).catch(() => undefined);
  const { photos } = (await (await fetch(`${server}/manifest`)).json()) as { photos: Photo[] };
  const list = photos.filter((p) => !opts.only || p.key.includes(opts.only));
  const progress: Progress = {
    started: new Date().toISOString(),
    photos: list.length,
    done: 0,
    asks: 0,
    current: "",
    finished: false,
    errors: [],
  };
  (globalThis as { __rob?: Progress }).__rob = progress;

  const fb = bootstrapFirebase();
  const services = createTeachServices(fb);
  const remote = createRemoteSettings(fb.app);
  const deviceAi = new DeviceAi();
  await deviceAi.refresh();
  if (deviceAi.isReady) await deviceAi.warmUp();
  const env = {
    call: createAskCall(fb),
    cloudCall: createAskCall(fb, "askFallback"),
    deviceReady: () => deviceAi.isReady,
    deviceLoading: () => deviceAi.isLoading,
    online: () => navigator.onLine,
    cloudEnabled: () => remote.cloudEnabled(),
    ruleToggles: () => remote.ruleToggles(),
  };
  void post({
    type: "start",
    at: progress.started,
    reps,
    reuseMaps: Boolean(opts.reuseMaps),
    device: deviceAi.current.kind,
    photos: list.map((p) => p.key),
  });

  for (const p of list) {
    progress.current = p.key;
    let map: PanelMap | null = null;
    if (opts.reuseMaps) {
      const r = await fetch(`${server}/map?key=${encodeURIComponent(p.key)}`);
      if (r.ok) map = (await r.json()) as PanelMap;
    }
    if (!map) {
      const t0 = performance.now();
      try {
        const blob = await (await fetch(`${server}/photo?key=${encodeURIComponent(p.key)}`)).blob();
        const prepared = await preparePhoto(blob);
        const quality = await checkPhoto(prepared.blob);
        let rotated = 0;
        const scanned = await learnPanel(services, prepared, {
          signal: new AbortController().signal,
          onRotated: (up) => (rotated = up.width === prepared.width ? 180 : 90),
        });
        const mapMs = Math.round(performance.now() - t0);
        // The person's own tasks: none (the harness never feeds it the goals it will be asked).
        map = await learnRecipes(services, scanned, []).catch(() => scanned);
        await fetch(`${server}/map?key=${encodeURIComponent(p.key)}`, {
          method: "POST",
          body: JSON.stringify(map),
        });
        void post({
          type: "scan",
          key: p.key,
          ok: true,
          mapMs,
          totalMs: Math.round(performance.now() - t0),
          controls: map.controls.length,
          recipes: map.recipes.length,
          quality,
          rotated,
        });
      } catch (e) {
        progress.errors.push(`${p.key}: ${String(e)}`);
        void post({
          type: "scan",
          key: p.key,
          ok: false,
          error: String((e as Error)?.message ?? e),
          totalMs: Math.round(performance.now() - t0),
        });
        progress.done++;
        continue;
      }
    }
    for (const g of p.goals) {
      for (let rep = 1; rep <= reps; rep++) {
        const t0 = performance.now();
        try {
          const r = await askPanel(map, g.goal, env);
          const a = r.answer;
          void post({
            type: "ask",
            key: p.key,
            goal: g.goal,
            rep,
            ok: true,
            path: r.path,
            ranOn: r.ranOn,
            ms: Math.round(r.latencyMs),
            mode: a.mode,
            noAnswer: a.noAnswer ?? null,
            missingFunction: a.missingFunction ?? null,
            // The rules that fired (e.g. "safety floor: …"), to count where the floor changed an answer.
            fired: (a as { fired?: string[] }).fired ?? [],
            questions: (a.questions ?? []).map((q) => ({
              text: (q as { text?: string }).text,
              choices: (q as { choices?: unknown }).choices,
            })),
            steps: a.words.slice(0, a.steps.length),
            words: a.words,
          });
        } catch (e) {
          void post({
            type: "ask",
            key: p.key,
            goal: g.goal,
            rep,
            ok: false,
            error: String((e as Error)?.message ?? e),
            ms: Math.round(performance.now() - t0),
          });
        }
        progress.asks++;
      }
    }
    progress.done++;
  }
  progress.finished = true;
  void post({ type: "end", at: new Date().toISOString() });
  return progress;
}
