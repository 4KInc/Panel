/**
 * The single wrapper every model call goes through. It times the call, records which path actually
 * ran ({ step, mode, ranOn, latencyMs, modelName }) for the "Answered on this device / online" label,
 * and fails closed if a call ran somewhere its route doesn't allow.
 */
import {
  assertRoutingInvariant,
  resolveRanOn,
  type InferenceModeName,
  type ModelCallRecord,
  type StepId,
} from "./routing";

export interface CallMeta {
  readonly step: StepId;
  readonly mode: InferenceModeName;
  readonly modelName: string;
}

export interface RecordedResult<T> {
  readonly value: T;
  readonly record: ModelCallRecord;
}

export async function recordedCall<T>(
  meta: CallMeta,
  fn: () => Promise<{ value: T; inferenceSource?: string | undefined }>,
  now: () => number = () => performance.now(),
): Promise<RecordedResult<T>> {
  const started = now();
  const { value, inferenceSource } = await fn();
  const record: ModelCallRecord = {
    step: meta.step,
    mode: meta.mode,
    ranOn: resolveRanOn(meta.mode, inferenceSource),
    latencyMs: Math.round(now() - started),
    modelName: meta.modelName,
  };
  assertRoutingInvariant(record);
  return { value, record };
}
