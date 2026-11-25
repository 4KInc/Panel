/** The real Ask call: Firebase AI Logic, PREFER_ON_DEVICE, recorded and routing-checked. */
import { createAskModel, DEFAULT_MODELS } from "../ai/hybrid";
import { recordedCall } from "../ai/record";
import { modeFor } from "../ai/routing";
import type { FirebaseServices } from "../firebase/app";
import type { AskCall } from "./pipeline";

export function createAskCall(fb: FirebaseServices): AskCall {
  return async (system, prompt, schema, signal) => {
    const model = createAskModel(fb.ai, system, schema);
    const { value, record } = await recordedCall(
      { step: "ask", mode: modeFor("ask"), modelName: DEFAULT_MODELS.askCloud },
      async () => {
        const r = await model.generateContent(prompt, signal ? { signal } : undefined);
        return { value: r.response.text(), inferenceSource: r.response.inferenceSource };
      },
    );
    return { text: value, ranOn: record.ranOn, latencyMs: record.latencyMs };
  };
}
