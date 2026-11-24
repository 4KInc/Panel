/**
 * Cloud vision for the flipped design (T1, T3): Firebase AI Logic ONLY_IN_CLOUD.
 * Model verified in https://firebase.google.com/docs/ai-logic/models on 2026-11-24:
 * gemini-3.8-flash, stable, no shutdown date. Structured output uses the SDK's
 * `responseJsonSchema` (plain JSON Schema; requires responseMimeType application/json).
 */
import { getGenerativeModel, InferenceMode, type GroundingMetadata } from "firebase/ai";
import { cloudAvailable, firebaseAi, type PreparedImage } from "./paths";

export const CLOUD_MODEL = "gemini-3.8-flash";

export interface CloudResult {
  readonly text: string;
  readonly latencyMs: number;
  readonly ranOn: string;
  readonly grounding?: GroundingMetadata | undefined;
}

function requireCloud(): void {
  if (!cloudAvailable()) {
    throw new Error(
      "Cloud not configured: add VITE_APPCHECK_DEBUG_TOKEN to apps/web/.env.local and restart the dev server",
    );
  }
}

export async function cloudJson(
  image: PreparedImage,
  prompt: string,
  schema: object,
): Promise<CloudResult> {
  requireCloud();
  const model = getGenerativeModel(firebaseAi(), {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: CLOUD_MODEL,
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: schema as Record<string, unknown>,
        temperature: 0,
      },
    },
  });
  const t0 = performance.now();
  const r = await model.generateContent([
    { type: "text", text: prompt },
    { type: "inlineData", inlineData: { mimeType: "image/jpeg", data: image.base64 } },
  ]);
  return {
    text: r.response.text(),
    latencyMs: Math.round(performance.now() - t0),
    ranOn: r.response.inferenceSource ?? "unknown",
  };
}

/** Grounded with Google Search. Free text (no JSON schema) — the docs don't confirm grounding + structured output. */
export async function cloudGrounded(prompt: string): Promise<CloudResult> {
  requireCloud();
  const model = getGenerativeModel(firebaseAi(), {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: { model: CLOUD_MODEL, tools: [{ googleSearch: {} }] },
  });
  const t0 = performance.now();
  const r = await model.generateContent(prompt);
  return {
    text: r.response.text(),
    latencyMs: Math.round(performance.now() - t0),
    ranOn: r.response.inferenceSource ?? "unknown",
    grounding: r.response.candidates?.[0]?.groundingMetadata,
  };
}

/** One tiny text-only call to confirm App Check + AI Logic work before a long run. */
export async function cloudSmokeTest(): Promise<string> {
  requireCloud();
  const model = getGenerativeModel(firebaseAi(), {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: { model: CLOUD_MODEL },
  });
  const t0 = performance.now();
  const r = await model.generateContent("Reply with the single word OK.");
  return `${r.response.text().trim()} from ${CLOUD_MODEL} in ${Math.round(performance.now() - t0)} ms`;
}
