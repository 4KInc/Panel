/**
 * ALL Firebase AI Logic model construction lives here (routing.ts is the table).
 *
 *   mapModel      Teach 1  ONLY_IN_CLOUD     photo → fast map (thinking LOW, box_2d)
 *   recipesModel  Teach 3  ONLY_IN_CLOUD     corrected map (text) → recipes
 *   askModel      Ask      PREFER_ON_DEVICE  goal + map → match-and-fill / compose; cloud only when
 *                                            on-device AI is missing, labelled "Answered online"
 * TODO(stretch, Fri–Sun): manualModel — grounded manual reference (ONLY_IN_CLOUD + Google Search).
 *
 * Every cloud call must pass the `cloud_checks_enabled` kill switch first (teach/learn.ts).
 *
 * ⚠️ SDK behaviour (firebase 13.4.0 / @firebase/ai 3.1.0): getGenerativeModel only attaches its
 * on-device adapter if `window.LanguageModel` exists at construction time. So the device half of
 * askModel is configured only when the Prompt API is present; without it askModel is cloud-only and
 * the answer is labelled "Answered online" from response.inferenceSource.
 */
import {
  getGenerativeModel,
  InferenceMode,
  type AI,
  type GenerativeModel,
  type ThinkingLevel,
} from "firebase/ai";
import { DEVICE_LANGUAGE_OPTIONS } from "./deviceOptions";
import { modeFor, type InferenceModeName } from "./routing";

/** Chrome doesn't expose the on-device model's name; this label is what call records show. */
export const ON_DEVICE_MODEL_LABEL = "gemini-nano (Chrome built-in)";

/** Defaults until Remote Config (map_model / recipes_model / ask_cloud_model) is wired. */
export const DEFAULT_MODELS = {
  map: "gemini-3.8-flash",
  recipes: "gemini-3.8-flash",
  askCloud: "gemini-3.8-flash",
} as const;

const SDK_MODE: Readonly<Record<InferenceModeName, InferenceMode>> = {
  ONLY_ON_DEVICE: InferenceMode.ONLY_ON_DEVICE,
  PREFER_ON_DEVICE: InferenceMode.PREFER_ON_DEVICE,
  ONLY_IN_CLOUD: InferenceMode.ONLY_IN_CLOUD,
  PREFER_IN_CLOUD: InferenceMode.PREFER_IN_CLOUD,
};

/** Same lookup the SDK uses when deciding whether to attach its on-device adapter. */
export function promptApiPresent(): boolean {
  const w = (typeof window === "undefined" ? globalThis : window) as { LanguageModel?: unknown };
  return Boolean(w.LanguageModel);
}

export interface HybridModels {
  readonly mapModel: GenerativeModel;
  readonly recipesModel: GenerativeModel;
  readonly askModel: GenerativeModel;
  /** False when the browser had no Prompt API at construction: every Ask goes online. */
  readonly askOnDevice: boolean;
}

export interface CreateModelsOptions {
  readonly models?: { readonly map: string; readonly recipes: string; readonly askCloud: string };
}

/** Teach 1: photo → map, structured JSON, thinking LOW. */
export function createMapModel(
  ai: AI,
  schema: object,
  model: string = DEFAULT_MODELS.map,
): GenerativeModel {
  return getGenerativeModel(ai, {
    mode: SDK_MODE[modeFor("map")],
    inCloudParams: {
      model,
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: schema as Record<string, unknown>,
        // Same photo → same map as far as the model allows: no sampling (no seed in this SDK).
        temperature: 0,
        topK: 1,
        thinkingConfig: { thinkingLevel: "LOW" as ThinkingLevel },
      },
    },
  });
}

/** Teach 3: corrected map (text) → recipes, structured JSON (schema depends on the map). */
export function createRecipesModel(
  ai: AI,
  schema: object,
  model: string = DEFAULT_MODELS.recipes,
): GenerativeModel {
  return getGenerativeModel(ai, {
    mode: SDK_MODE[modeFor("recipes")],
    inCloudParams: {
      model,
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: schema as Record<string, unknown>,
        temperature: 0,
      },
    },
  });
}

/**
 * Ask: PREFER_ON_DEVICE with the JSON schema on both sides (responseConstraint on the device,
 * responseJsonSchema in the cloud). The device half is attached only when the Prompt API exists.
 *
 * `signal` goes into the on-device create and prompt options: the SDK doesn't pass a request's
 * signal to Chrome's session, so without this an Ask that timed out kept the on-device model busy
 * and the next on-device calls queued behind it (the 5d stall clusters).
 */
export function createAskModel(
  ai: AI,
  system: string,
  schema: object,
  model: string = DEFAULT_MODELS.askCloud,
  mode: InferenceModeName = modeFor("ask"),
  signal?: AbortSignal,
): GenerativeModel {
  const stop = signal ? { signal } : {};
  return getGenerativeModel(ai, {
    mode: SDK_MODE[mode],
    inCloudParams: {
      model,
      systemInstruction: system,
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: schema as Record<string, unknown>,
        temperature: 0,
      },
    },
    ...(promptApiPresent()
      ? {
          onDeviceParams: {
            createOptions: {
              ...DEVICE_LANGUAGE_OPTIONS,
              initialPrompts: [
                { role: "system" as const, content: [{ type: "text" as const, value: system }] },
              ],
              ...stop,
            },
            promptOptions: { responseConstraint: schema as Record<string, unknown>, ...stop },
          },
        }
      : {}),
  });
}

export function createModels(ai: AI, options: CreateModelsOptions = {}): HybridModels {
  const m = options.models ?? DEFAULT_MODELS;
  const askOnDevice = promptApiPresent();
  const mapModel = getGenerativeModel(ai, {
    mode: SDK_MODE[modeFor("map")],
    inCloudParams: {
      model: m.map,
      generationConfig: { thinkingConfig: { thinkingLevel: "LOW" as ThinkingLevel } },
    },
  });
  const recipesModel = getGenerativeModel(ai, {
    mode: SDK_MODE[modeFor("recipes")],
    inCloudParams: { model: m.recipes },
  });
  const askModel = getGenerativeModel(ai, {
    mode: SDK_MODE[modeFor("ask")],
    inCloudParams: { model: m.askCloud },
    ...(askOnDevice ? { onDeviceParams: { createOptions: { ...DEVICE_LANGUAGE_OPTIONS } } } : {}),
  });
  return { mapModel, recipesModel, askModel, askOnDevice };
}
