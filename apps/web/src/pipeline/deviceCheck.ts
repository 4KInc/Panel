/**
 * Step 1 + 1b + 2 on the device: the on-device red-flag call and the regex backstop run in parallel,
 * then the privacy gate merges them with the strict rules (org only if allow-listed; phones and
 * websites only if the regex found them).
 *
 * Phase 1 never calls the cloud. If the on-device model is unavailable, not set up, or fails (after
 * one re-ask), the result is regex-only and marked degraded.
 */
import {
  FLAG_KINDS,
  parseRedFlags,
  runPrivacyGate,
  scanMessage,
  type Channel,
  type GateResult,
  type ModelCallRecord,
  type RedFlags,
  type RegexScan,
  type RequestType,
  type RiskHint,
} from "@second-look/core";
import type { DeviceAiState } from "../ai/availability";
import { CHUNK_CHARS, SOFT_LIMIT_CHARS } from "../ai/deviceOptions";
import type { RecordedResult } from "../ai/record";
import { callWithReask, InvalidModelOutputError } from "../ai/validated";

export type DegradedReason =
  /** This browser/computer can't run Chrome's on-device model. */
  | "unsupported"
  /** It can, but the model isn't downloaded yet. */
  | "not-set-up"
  /** The on-device check started but didn't finish (error or invalid output twice). */
  | "check-failed";

export interface DeviceCheckDeps {
  /** Current on-device model status (from availability.ts). */
  readonly deviceState: () => DeviceAiState["kind"];
  /** One on-device red-flag call for one chunk (hybrid.ts); null when no model is wired. */
  readonly redFlags: ((chunk: string) => Promise<RecordedResult<string>>) | null;
}

export interface DeviceCheckResult {
  readonly kind: "device" | "degraded";
  readonly degradedReason: DegradedReason | null;
  /** Indicators + local scan + merged on-device output. Nothing here has been sent anywhere. */
  readonly gate: GateResult;
  readonly records: readonly ModelCallRecord[];
  /** Characters the on-device model actually read (≤ SOFT_LIMIT_CHARS). */
  readonly checkedChars: number;
  readonly totalChars: number;
}

/** Split text into chunks of at most maxChars, preferring paragraph, then sentence, then word breaks. */
export function chunkText(text: string, maxChars = CHUNK_CHARS): string[] {
  const chunks: string[] = [];
  let rest = text.trim();
  while (rest.length > maxChars) {
    const window = rest.slice(0, maxChars + 1);
    const cut =
      lastBreak(window, /\n\s*\n/g) ??
      lastBreak(window, /[.!?]\s/g) ??
      lastBreak(window, /\s/g) ??
      maxChars;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest.length > 0) chunks.push(rest);
  return chunks;
}

function lastBreak(window: string, re: RegExp): number | null {
  let last: number | null = null;
  for (const m of window.matchAll(re)) {
    const end = m.index + m[0].length;
    // Ignore breaks in the first third so chunks don't get tiny.
    if (end > window.length / 3) last = end;
  }
  return last;
}

/** Most to least severe; merging chunks keeps the most severe request. */
const REQUEST_SEVERITY: readonly RequestType[] = [
  "GIFT_CARD",
  "CRYPTO",
  "WIRE",
  "REMOTE_ACCESS",
  "CODE_OR_PASSWORD",
  "PERSONAL_DETAILS",
  "PAYMENT",
  "CALL_BACK",
  "CLICK_LINK",
  "NONE",
];
const RISK_ORDER: readonly RiskHint[] = ["HIGH", "MEDIUM", "LOW"];

/** Merge per-chunk on-device outputs into one RedFlags object. */
export function mergeRedFlags(parts: readonly RedFlags[]): RedFlags | null {
  if (parts.length === 0) return null;
  const pick = <T>(order: readonly T[], values: readonly T[]): T =>
    order.find((o) => values.includes(o)) ?? (order[order.length - 1] as T);
  const kinds = new Set(parts.flatMap((p) => p.flags.map((f) => f.kind)));
  return {
    claimedOrganisation: parts.find((p) => p.claimedOrganisation)?.claimedOrganisation ?? null,
    requestType: pick(
      REQUEST_SEVERITY,
      parts.map((p) => p.requestType),
    ),
    flags: FLAG_KINDS.filter((k) => kinds.has(k)).map((kind) => ({ kind })),
    phones: [...new Set(parts.flatMap((p) => p.phones))].slice(0, 5),
    links: [...new Set(parts.flatMap((p) => p.links))].slice(0, 5),
    riskHint: pick(
      RISK_ORDER,
      parts.map((p) => p.riskHint),
    ),
  };
}

function degradedReasonFor(state: DeviceAiState["kind"]): DegradedReason | null {
  switch (state) {
    case "ready":
      return null;
    case "unsupported":
      return "unsupported";
    case "error":
      return "check-failed";
    default:
      // checking / downloadable / downloading
      return "not-set-up";
  }
}

async function runOnDevice(
  text: string,
  redFlags: (chunk: string) => Promise<RecordedResult<string>>,
): Promise<{ merged: RedFlags | null; records: ModelCallRecord[] }> {
  const records: ModelCallRecord[] = [];
  const parts: RedFlags[] = [];
  // Sequential: one on-device session at a time keeps memory use predictable.
  for (const chunk of chunkText(text)) {
    const { value, records: r } = await callWithReask(() => redFlags(chunk), parseRedFlags);
    records.push(...r);
    parts.push(value);
  }
  return { merged: mergeRedFlags(parts), records };
}

export async function runDeviceCheck(
  message: string,
  channel: Channel,
  deps: DeviceCheckDeps,
): Promise<DeviceCheckResult> {
  const deviceText = message.slice(0, SOFT_LIMIT_CHARS);
  let degradedReason = deps.redFlags ? degradedReasonFor(deps.deviceState()) : "unsupported";

  // Step 1 (model) and step 1b (regex) in parallel. The regex scans the whole message.
  const devicePromise: Promise<{ merged: RedFlags | null; records: ModelCallRecord[] }> =
    degradedReason === null && deps.redFlags
      ? runOnDevice(deviceText, deps.redFlags)
      : Promise.resolve({ merged: null, records: [] });
  const regexPromise: Promise<RegexScan> = Promise.resolve().then(() => scanMessage(message));

  const [deviceOutcome] = await Promise.allSettled([devicePromise, regexPromise]);

  let device: RedFlags | null = null;
  let records: ModelCallRecord[] = [];
  if (deviceOutcome.status === "fulfilled") {
    device = deviceOutcome.value.merged;
    records = deviceOutcome.value.records;
  } else {
    degradedReason = "check-failed";
    if (deviceOutcome.reason instanceof InvalidModelOutputError) {
      records = [...deviceOutcome.reason.records];
    }
    console.warn("[second-look] On-device check did not finish; showing the limited check.");
  }

  // Step 2: the privacy gate (deterministic; the regex scan runs again inside it on the same text).
  const gate = runPrivacyGate({ message, device, channel });
  const usedDevice = degradedReason === null && gate.device !== null;

  return {
    kind: usedDevice ? "device" : "degraded",
    degradedReason: usedDevice ? null : (degradedReason ?? "check-failed"),
    gate,
    records,
    checkedChars: usedDevice ? deviceText.length : 0,
    totalChars: message.length,
  };
}
