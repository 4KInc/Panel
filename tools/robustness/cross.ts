// Cross-appliance probe, browser side: every bundled sample asked other samples' demo goals, on
// device (Chrome's built-in model), through the app's own Ask pipeline. Results in window.__cross.
//   (await import("/@fs/<tree>/tools/robustness/cross.ts")).run(pairs)
import { DeviceAi } from "../../apps/web/src/ai/availability";
import { askPanel } from "../../apps/web/src/ask/pipeline";
import { createAskCall } from "../../apps/web/src/ask/services";
import { bootstrapFirebase } from "../../apps/web/src/firebase/app";
import { loadSamples } from "../../apps/web/src/store/samples";

interface Row {
  panel: string;
  goal: string;
  ok: boolean;
  ranOn?: string;
  mode?: string;
  noAnswer?: string | null;
  steps?: number;
  words?: string[];
  fired?: string[];
  ms?: number;
  err?: string;
}
export async function run(pairs: [string, string][]) {
  const out = { done: 0, total: pairs.length, rows: [] as Row[], finished: false, device: "" };
  (globalThis as { __cross?: unknown }).__cross = out;
  const fb = bootstrapFirebase();
  const deviceAi = new DeviceAi();
  await deviceAi.refresh();
  if (deviceAi.isReady) await deviceAi.warmUp();
  out.device = deviceAi.current.kind;
  const env = {
    call: createAskCall(fb),
    cloudCall: createAskCall(fb, "askFallback"),
    deviceReady: () => deviceAi.isReady,
    deviceLoading: () => deviceAi.isLoading,
    online: () => navigator.onLine,
    cloudEnabled: () => false, // on device only: the model's own answers
    ruleToggles: async () => ({}),
  };
  const panels = await loadSamples();
  for (const [name, goal] of pairs) {
    const p = panels.find((x) => x.name === name);
    const t0 = performance.now();
    try {
      if (!p) throw new Error("no sample " + name);
      const r = await askPanel(p.map, goal, env as never);
      const a = r.answer as {
        mode: string;
        noAnswer?: string | null;
        steps: unknown[];
        words: string[];
        fired: string[];
      };
      out.rows.push({
        panel: name,
        goal,
        ok: true,
        ranOn: r.ranOn,
        mode: a.mode,
        noAnswer: a.noAnswer ?? null,
        steps: a.steps.length,
        words: a.words,
        fired: a.fired,
        ms: Math.round(performance.now() - t0),
      });
    } catch (e) {
      out.rows.push({
        panel: name,
        goal,
        ok: false,
        err: String(e),
        ms: Math.round(performance.now() - t0),
      });
    }
    out.done++;
  }
  out.finished = true;
  return out;
}
