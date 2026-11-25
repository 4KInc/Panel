/**
 * ALL Firebase AI Logic model construction lives here (README links to this file).
 *
 * Three models, one per AI step of the routing table (packages/core/src/routing.ts):
 *   deviceModel      step 1  ONLY_ON_DEVICE   full message → red flags (redflags.schema.json constraint)
 *   cloudCheckModel  step 4  ONLY_IN_CLOUD    Indicators only → grounded check (Google Search)
 *   wordingModel     step 5  PREFER_IN_CLOUD  signals only → plain-language wording
 *
 * Phase 1 calls ONLY deviceModel. The two cloud models are constructed so the wiring compiles and
 * is reviewable, but nothing calls them until Phase 2 (where every call passes the privacy gate and
 * the cloud_checks_enabled guard).
 *
 * ⚠️ SDK behaviour the docs don't mention (firebase 13.4.0 / @firebase/ai 3.1.0): getGenerativeModel
 * only attaches its on-device adapter if `window.LanguageModel` exists at construction time. Without
 * the adapter, generateContent goes to the CLOUD even in ONLY_ON_DEVICE mode. So deviceModel is only
 * constructed when the Prompt API is present, and runRedFlagsOnDevice re-checks before every call.
 * test/noCloud.test.ts pins both the SDK behaviour and this guard.
 *
 * API names verified against the installed SDK (firebase 13.4.0 / @firebase/ai 3.1.0) and the docs
 * linked in ARCHITECTURE.md: getGenerativeModel(ai, { mode, onDeviceParams, inCloudParams }),
 * InferenceMode.*, onDeviceParams.createOptions.initialPrompts, onDeviceParams.promptOptions
 * .responseConstraint, response.inferenceSource ("on_device" | "in_cloud").
 */
import { getGenerativeModel, InferenceMode, type AI, type GenerativeModel } from "firebase/ai";
import {
  renderRedFlagsPrompt,
  routeFor,
  type InferenceModeName,
  type StepId,
} from "@second-look/core";
import redflagsSchema from "../../../../shared/schemas/redflags.schema.json";
import { DEVICE_LANGUAGE_OPTIONS } from "./deviceOptions";
import { recordedCall, type RecordedResult } from "./record";

/** Chrome doesn't expose the on-device model's name; this label is what the eval and badge record. */
export const ON_DEVICE_MODEL_LABEL = "gemini-nano (Chrome built-in)";

/** Defaults until Remote Config (cloud_check_model / wording_model) is wired in Phase 2. */
export const DEFAULT_CLOUD_MODELS = {
  cloudCheck: "gemini-3.8-flash",
  wording: "gemini-3.5-flash-lite",
} as const;

const SDK_MODE: Readonly<Record<InferenceModeName, InferenceMode>> = {
  ONLY_ON_DEVICE: InferenceMode.ONLY_ON_DEVICE,
  PREFER_ON_DEVICE: InferenceMode.PREFER_ON_DEVICE,
  ONLY_IN_CLOUD: InferenceMode.ONLY_IN_CLOUD,
  PREFER_IN_CLOUD: InferenceMode.PREFER_IN_CLOUD,
};

/** The routing table is the source of truth for each step's mode. */
export function modeFor(step: StepId): InferenceModeName {
  const mode = routeFor(step).mode;
  if (mode === null) throw new Error(`Step ${step} does not call a model.`);
  return mode;
}

const META_KEYS = new Set(["$schema", "$id", "$comment", "title", "description"]);

/** Strip JSON-Schema metadata keywords so only the structural constraint reaches the model. */
export function toResponseConstraint(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toResponseConstraint);
  if (schema && typeof schema === "object") {
    return Object.fromEntries(
      Object.entries(schema)
        .filter(([k]) => !META_KEYS.has(k))
        .map(([k, v]) => [k, toResponseConstraint(v)]),
    );
  }
  return schema;
}

export const RED_FLAGS_CONSTRAINT = toResponseConstraint(redflagsSchema) as object;

/** Thrown instead of ever letting a step-1 (full message) call reach the cloud. */
export class OnDeviceUnavailableError extends Error {
  constructor() {
    super("The on-device model is not available, so the message was not checked by AI.");
    this.name = "OnDeviceUnavailableError";
  }
}

/** Same lookup the SDK uses when deciding whether to attach its on-device adapter. */
export function promptApiPresent(): boolean {
  const w = (typeof window === "undefined" ? globalThis : window) as { LanguageModel?: unknown };
  return Boolean(w.LanguageModel);
}

export interface HybridModels {
  /** null when the browser has no Prompt API — never constructed without the on-device adapter. */
  readonly deviceModel: GenerativeModel | null;
  readonly cloudCheckModel: GenerativeModel;
  readonly wordingModel: GenerativeModel;
  readonly patternHints: readonly string[];
}

export interface CreateModelsOptions {
  /** Current scam-pattern hints (Remote Config in Phase 2). */
  readonly patternHints?: readonly string[];
  readonly cloudModels?: { readonly cloudCheck: string; readonly wording: string };
}

export function createModels(ai: AI, options: CreateModelsOptions = {}): HybridModels {
  const patternHints = options.patternHints ?? [];
  const cloudModels = options.cloudModels ?? DEFAULT_CLOUD_MODELS;
  // The system prompt doesn't depend on the message, so it is fixed per model instance.
  const { system } = renderRedFlagsPrompt("", patternHints);

  const deviceModel = promptApiPresent()
    ? getGenerativeModel(ai, {
        mode: SDK_MODE[modeFor("redFlags")],
        onDeviceParams: {
          createOptions: {
            ...DEVICE_LANGUAGE_OPTIONS,
            initialPrompts: [{ role: "system", content: [{ type: "text", value: system }] }],
          },
          promptOptions: { responseConstraint: RED_FLAGS_CONSTRAINT },
        },
      })
    : null;

  // Phase 2: called only with a prompt built by buildCloudCheckRequest(Indicators).
  const cloudCheckModel = getGenerativeModel(ai, {
    mode: SDK_MODE[modeFor("indicatorCheck")],
    inCloudParams: { model: cloudModels.cloudCheck, tools: [{ googleSearch: {} }] },
  });

  // Phase 2: wording from signals only; falls back to the device model when offline.
  const wordingModel = getGenerativeModel(ai, {
    mode: SDK_MODE[modeFor("wording")],
    inCloudParams: { model: cloudModels.wording },
    onDeviceParams: { createOptions: { ...DEVICE_LANGUAGE_OPTIONS } },
  });

  return { deviceModel, cloudCheckModel, wordingModel, patternHints };
}

/**
 * Step 1: one on-device red-flag call for one chunk of the message.
 * Refuses (OnDeviceUnavailableError) unless the model was built with the on-device adapter and the
 * Prompt API is still present. With the adapter, ONLY_ON_DEVICE throws rather than using the cloud.
 */
export async function runRedFlagsOnDevice(
  models: HybridModels,
  chunk: string,
): Promise<RecordedResult<string>> {
  const deviceModel = models.deviceModel;
  if (!deviceModel || !promptApiPresent()) throw new OnDeviceUnavailableError();
  const { user } = renderRedFlagsPrompt(chunk, models.patternHints);
  return recordedCall(
    { step: "redFlags", mode: modeFor("redFlags"), modelName: ON_DEVICE_MODEL_LABEL },
    async () => {
      const result = await deviceModel.generateContent(user);
      return { value: result.response.text(), inferenceSource: result.response.inferenceSource };
    },
  );
}
