/**
 * The routing table: what runs where, and why. Every model call records which path actually ran,
 * so the UI can badge each section and the eval can measure on-device share and latency.
 */

/** Mirrors Firebase AI Logic `InferenceMode` values (web: InferenceMode.*, Android: InferenceMode.*). */
export const INFERENCE_MODES = [
  "ONLY_ON_DEVICE",
  "PREFER_ON_DEVICE",
  "ONLY_IN_CLOUD",
  "PREFER_IN_CLOUD",
] as const;
export type InferenceModeName = (typeof INFERENCE_MODES)[number];

export type StepId =
  | "redFlags"
  | "regexBackstop"
  | "privacyGate"
  | "contactLookup"
  | "indicatorCheck"
  | "wording"
  | "outcome";

export interface RouteStep {
  readonly id: StepId;
  readonly label: string;
  readonly input: string;
  readonly runsWhere: string;
  readonly mode: InferenceModeName | null;
  readonly why: string;
  /** True if this step ever sends data off the device. */
  readonly sendsOffDevice: boolean;
}

export const ROUTING_TABLE: readonly RouteStep[] = [
  {
    id: "redFlags",
    label: "1. Red-flag checklist + indicator extraction",
    input: "Full message",
    runsWhere: "Device",
    mode: "ONLY_ON_DEVICE",
    why: "Message is private; must never leave the device",
    sendsOffDevice: false,
  },
  {
    id: "regexBackstop",
    label: "1b. Regex backstop",
    input: "Full message",
    runsWhere: "Device, plain code",
    mode: null,
    why: "Small models miss formats; code doesn't",
    sendsOffDevice: false,
  },
  {
    id: "privacyGate",
    label: "2. Privacy gate",
    input: "Step 1 output",
    runsWhere: "Device, plain code",
    mode: null,
    why: "Strips everything except allowed indicator fields",
    sendsOffDevice: false,
  },
  {
    id: "contactLookup",
    label: "3. Official contact lookup",
    input: "Claimed organisation (allow-listed key)",
    runsWhere: "Firestore read",
    mode: null,
    why: "Curated, never model-generated",
    sendsOffDevice: true,
  },
  {
    id: "indicatorCheck",
    label: "4. Indicator check",
    input: "Indicators only",
    runsWhere: "Cloud",
    mode: "ONLY_IN_CLOUD",
    why: "Needs fresh public information (Google Search grounding)",
    sendsOffDevice: true,
  },
  {
    id: "wording",
    label: "5. Plain-language verdict wording",
    input: "Flags + indicators + step 3/4 results (no message text)",
    runsWhere: "Cloud; device when offline",
    mode: "PREFER_IN_CLOUD",
    why: "Best wording online; still works offline",
    sendsOffDevice: true,
  },
  {
    id: "outcome",
    label: "6. Final outcome",
    input: "All of the above",
    runsWhere: "Device, plain code",
    mode: null,
    why: "Deterministic, testable; model never decides the outcome alone",
    sendsOffDevice: false,
  },
];

export function routeFor(step: StepId): RouteStep {
  const found = ROUTING_TABLE.find((s) => s.id === step);
  if (!found) throw new Error(`Unknown step: ${step}`);
  return found;
}

export type RanOn = "device" | "cloud";

export interface ModelCallRecord {
  readonly step: StepId;
  readonly mode: InferenceModeName;
  readonly ranOn: RanOn;
  readonly latencyMs: number;
  readonly modelName: string;
}

/**
 * Map the SDK's `response.inferenceSource` to our record. The docs write it as "ON_DEVICE" /
 * "IN_CLOUD"; the shipped JS SDK (firebase 13.4.0, @firebase/ai 3.1.0) uses "on_device" /
 * "in_cloud" — both are accepted. ONLY_* modes can't fall back, so they're trusted when it's missing.
 */
export function resolveRanOn(mode: InferenceModeName, inferenceSource: string | undefined): RanOn {
  const source = inferenceSource?.toUpperCase();
  if (source === "ON_DEVICE") return "device";
  if (source === "IN_CLOUD") return "cloud";
  if (mode === "ONLY_ON_DEVICE") return "device";
  if (mode === "ONLY_IN_CLOUD") return "cloud";
  throw new Error(`Cannot tell where a ${mode} call ran without inferenceSource.`);
}

/** A step-1 call must never have run in the cloud. Throws if it did (fail closed). */
export function assertRoutingInvariant(record: ModelCallRecord): void {
  const route = routeFor(record.step);
  if (!route.sendsOffDevice && record.ranOn === "cloud") {
    throw new Error(`Routing violation: step "${record.step}" ran in the cloud.`);
  }
}

export const BADGE_COPY: Readonly<Record<RanOn, string>> = {
  device: "Checked on this device",
  cloud: "Checked online — only these details were sent",
};

export function badgeFor(record: Pick<ModelCallRecord, "ranOn">): string {
  return BADGE_COPY[record.ranOn];
}
