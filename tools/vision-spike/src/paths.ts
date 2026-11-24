/**
 * Path A — Chrome Prompt API (LanguageModel) directly, image + JSON response constraint.
 * Path B — Firebase AI Logic, ONLY_ON_DEVICE, image as an inlineData part (jpeg/png only on device).
 * Path C — Firebase AI Logic, ONLY_IN_CLOUD (opt-in; sends the photo to Google's cloud).
 *
 * ⚠️ Path B is only constructed when window.LanguageModel exists: with firebase 13.4.0 an
 * ONLY_ON_DEVICE model built without the Prompt API silently calls the cloud.
 */
import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  type AI,
  type GenerativeModel,
} from "firebase/ai";
import { initializeApp } from "firebase/app";
import { CustomProvider, initializeAppCheck } from "firebase/app-check";
import { firebaseConfig } from "../../../apps/web/src/firebase/config";
import { SYSTEM_PROMPT } from "./schemas";

export type PathId = "A" | "B" | "C";

export interface PreparedImage {
  /** Object URL of the re-encoded, upright JPEG actually sent to the model (boxes are drawn on this). */
  readonly url: string;
  readonly blob: Blob;
  readonly base64: string;
  readonly width: number;
  readonly height: number;
  readonly rotated: number;
}

export interface CallResult {
  readonly path: PathId;
  readonly text: string;
  readonly latencyMs: number;
  /** Where it actually ran, per the SDK (B/C) or by construction (A). */
  readonly ranOn: string;
}

const TEXT = { type: "text" as const, languages: ["en"] };
export const IMAGE_CREATE_OPTIONS = {
  expectedInputs: [TEXT, { type: "image" as const }],
  expectedOutputs: [TEXT],
};

/**
 * Decode → apply EXIF orientation → optional manual rotation → downscale to ≤ maxSide → JPEG.
 * Drawing through a canvas keeps only the still frame, so a Pixel motion photo's embedded video
 * never reaches the model.
 */
export async function prepareImage(
  src: string,
  rotateDeg = 0,
  maxSide = 1024,
): Promise<PreparedImage> {
  const original = await (await fetch(src)).blob();
  const bmp = await createImageBitmap(original, { imageOrientation: "from-image" });
  const rot = (((rotateDeg % 360) + 360) % 360) as number;
  const swap = rot === 90 || rot === 270;
  const srcW = swap ? bmp.height : bmp.width;
  const srcH = swap ? bmp.width : bmp.height;
  const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
  const width = Math.round(srcW * scale);
  const height = Math.round(srcH * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2d context");
  ctx.translate(width / 2, height / 2);
  ctx.rotate((rot * Math.PI) / 180);
  const dw = bmp.width * scale;
  const dh = bmp.height * scale;
  ctx.drawImage(bmp, -dw / 2, -dh / 2, dw, dh);
  bmp.close();
  const blob = await new Promise<Blob>((ok, fail) =>
    canvas.toBlob((b) => (b ? ok(b) : fail(new Error("encode failed"))), "image/jpeg", 0.9),
  );
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return { url: URL.createObjectURL(blob), blob, base64: btoa(bin), width, height, rotated: rot };
}

// ---------- Path A: Prompt API directly ----------

interface LMSession {
  prompt(input: unknown, options?: unknown): Promise<string>;
  destroy(): void;
}
interface LMStatic {
  availability(options?: unknown): Promise<string>;
  create(options?: unknown): Promise<LMSession>;
}

export function promptApi(): LMStatic | undefined {
  return (window as unknown as { LanguageModel?: LMStatic }).LanguageModel;
}

export async function imageAvailability(): Promise<string> {
  const lm = promptApi();
  if (!lm) return "no Prompt API in this browser";
  try {
    return await lm.availability(IMAGE_CREATE_OPTIONS);
  } catch (e) {
    return `error: ${(e as Error).message}`;
  }
}

/** Must be called from a click if the model still needs downloading. */
export async function downloadImageModel(onProgress: (p: number) => void): Promise<void> {
  const lm = promptApi();
  if (!lm) throw new Error("No Prompt API");
  const s = await lm.create({
    ...IMAGE_CREATE_OPTIONS,
    monitor: (m: EventTarget) =>
      m.addEventListener("downloadprogress", (e) =>
        onProgress((e as Event & { loaded: number }).loaded),
      ),
  });
  s.destroy();
}

export async function runPathA(
  image: PreparedImage,
  prompt: string,
  schema: object,
): Promise<CallResult> {
  const lm = promptApi();
  if (!lm) throw new Error("No Prompt API in this browser");
  const t0 = performance.now();
  const session = await lm.create({
    ...IMAGE_CREATE_OPTIONS,
    initialPrompts: [{ role: "system", content: SYSTEM_PROMPT }],
  });
  try {
    const text = await session.prompt(
      [
        {
          role: "user",
          content: [
            { type: "text", value: prompt },
            { type: "image", value: image.blob },
          ],
        },
      ],
      { responseConstraint: schema },
    );
    return { path: "A", text, latencyMs: Math.round(performance.now() - t0), ranOn: "on_device" };
  } finally {
    session.destroy();
  }
}

// ---------- Paths B and C: Firebase AI Logic ----------

let ai: AI | null = null;
export let appCheckStatus = "not started";

export function firebaseAi(): AI {
  if (ai) return ai;
  const app = initializeApp(firebaseConfig, "vision-spike");
  const token = import.meta.env["VITE_APPCHECK_DEBUG_TOKEN"] as string | undefined;
  if (token) {
    (globalThis as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string }).FIREBASE_APPCHECK_DEBUG_TOKEN =
      token;
    initializeAppCheck(app, {
      provider: new CustomProvider({ getToken: () => Promise.reject(new Error("debug mode")) }),
      isTokenAutoRefreshEnabled: false,
    });
    appCheckStatus = "debug token loaded";
  } else {
    appCheckStatus = "no VITE_APPCHECK_DEBUG_TOKEN in apps/web/.env.local";
  }
  ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });
  return ai;
}

export function cloudAvailable(): boolean {
  return Boolean(import.meta.env["VITE_APPCHECK_DEBUG_TOKEN"]);
}

const deviceModels = new Map<object, GenerativeModel>();

export async function runPathB(
  image: PreparedImage,
  prompt: string,
  schema: object,
): Promise<CallResult> {
  if (!promptApi())
    throw new Error("Skipped: no Prompt API (would otherwise fall back to the cloud)");
  let model = deviceModels.get(schema);
  if (!model) {
    model = getGenerativeModel(firebaseAi(), {
      mode: InferenceMode.ONLY_ON_DEVICE,
      onDeviceParams: {
        createOptions: {
          ...IMAGE_CREATE_OPTIONS,
          initialPrompts: [{ role: "system", content: [{ type: "text", value: SYSTEM_PROMPT }] }],
        },
        promptOptions: { responseConstraint: schema },
      },
    });
    deviceModels.set(schema, model);
  }
  const t0 = performance.now();
  const r = await model.generateContent([
    { type: "text", text: prompt },
    { type: "inlineData", inlineData: { mimeType: "image/jpeg", data: image.base64 } },
  ]);
  const ranOn = r.response.inferenceSource ?? "unknown";
  if (ranOn !== "on_device") throw new Error(`Path B ran "${ranOn}", expected on_device`);
  return {
    path: "B",
    text: r.response.text(),
    latencyMs: Math.round(performance.now() - t0),
    ranOn,
  };
}

const CLOUD_MODEL = "gemini-3.8-flash";
let cloudModel: GenerativeModel | null = null;

export async function runPathC(
  image: PreparedImage,
  prompt: string,
  schema: object,
): Promise<CallResult> {
  if (!cloudAvailable()) throw new Error("Skipped: App Check debug token not configured");
  cloudModel ??= getGenerativeModel(firebaseAi(), {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: CLOUD_MODEL,
      generationConfig: { responseMimeType: "application/json" },
    },
  });
  const t0 = performance.now();
  const r = await cloudModel.generateContent([
    {
      type: "text",
      text: `${prompt}\n\nReply with JSON matching this JSON Schema:\n${JSON.stringify(schema)}`,
    },
    { type: "inlineData", inlineData: { mimeType: "image/jpeg", data: image.base64 } },
  ]);
  return {
    path: "C",
    text: r.response.text(),
    latencyMs: Math.round(performance.now() - t0),
    ranOn: r.response.inferenceSource ?? "unknown",
  };
}

// ---------- Text-only on-device calls (T2: reasoning over a stored map, no image) ----------

const TEXT_ONLY = { expectedInputs: [TEXT], expectedOutputs: [TEXT] };

export async function runTextA(
  system: string,
  prompt: string,
  schema: object,
): Promise<CallResult> {
  const lm = promptApi();
  if (!lm) throw new Error("No Prompt API in this browser");
  const t0 = performance.now();
  const session = await lm.create({
    ...TEXT_ONLY,
    initialPrompts: [{ role: "system", content: system }],
  });
  try {
    const text = await session.prompt(prompt, { responseConstraint: schema });
    return { path: "A", text, latencyMs: Math.round(performance.now() - t0), ranOn: "on_device" };
  } finally {
    session.destroy();
  }
}

export async function runTextB(
  system: string,
  prompt: string,
  schema: object,
): Promise<CallResult> {
  if (!promptApi())
    throw new Error("Skipped: no Prompt API (would otherwise fall back to the cloud)");
  // One model per schema: the id enum differs per appliance map.
  const model = getGenerativeModel(firebaseAi(), {
    mode: InferenceMode.ONLY_ON_DEVICE,
    onDeviceParams: {
      createOptions: {
        ...TEXT_ONLY,
        initialPrompts: [{ role: "system", content: [{ type: "text", value: system }] }],
      },
      promptOptions: { responseConstraint: schema },
    },
  });
  const t0 = performance.now();
  const r = await model.generateContent(prompt);
  const ranOn = r.response.inferenceSource ?? "unknown";
  if (ranOn !== "on_device") throw new Error(`Path B ran "${ranOn}", expected on_device`);
  return {
    path: "B",
    text: r.response.text(),
    latencyMs: Math.round(performance.now() - t0),
    ranOn,
  };
}
