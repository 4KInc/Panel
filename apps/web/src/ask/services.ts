/**
 * The real Ask call: Firebase AI Logic, PREFER_ON_DEVICE, recorded and routing-checked. With
 * step "askFallback" the same call is PREFER_IN_CLOUD, used only after an on-device call hung.
 */
import { createAskModel, DEFAULT_MODELS } from "../ai/hybrid";
import { recordedCall } from "../ai/record";
import { modeFor } from "../ai/routing";
import type { FirebaseServices } from "../firebase/app";
import type { AskCall } from "./pipeline";

export function createAskCall(fb: FirebaseServices, step: "ask" | "askFallback" = "ask"): AskCall {
  return async (system, prompt, schema, signal) => {
    // A new model (and on-device session) per call: a hung session is never reused.
    // The signal also stops a hung on-device prompt, so it doesn't hold the model for the next call.
    const model = createAskModel(
      fb.ai,
      system,
      schema,
      DEFAULT_MODELS.askCloud,
      modeFor(step),
      signal,
    );
    const { value, record } = await recordedCall(
      { step, mode: modeFor(step), modelName: DEFAULT_MODELS.askCloud },
      async () => {
        const r = await model.generateContent(prompt, signal ? { signal } : undefined);
        return { value: r.response.text(), inferenceSource: r.response.inferenceSource };
      },
    );
    // Dev server only (never in a build): every raw answer, for measuring flaky goals.
    if (import.meta.env.DEV) {
      const log = ((globalThis as { __panelAskLog?: unknown[] }).__panelAskLog ??= []);
      log.push({
        step,
        task: system.includes("saved task") ? "match" : "compose",
        text: value,
        ranOn: record.ranOn,
        ms: record.latencyMs,
      });
    }
    return { text: value, ranOn: record.ranOn, latencyMs: record.latencyMs };
  };
}
