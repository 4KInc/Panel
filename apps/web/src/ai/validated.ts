/**
 * Validate model output in code; on invalid output re-ask exactly once (with the reason), then give
 * up so the caller can degrade calmly. Every attempt's call record is kept.
 */
import type { RecordedResult } from "./record";
import type { ModelCallRecord } from "./routing";

export class InvalidModelOutputError extends Error {
  constructor(
    readonly records: readonly ModelCallRecord[],
    readonly reason: string,
  ) {
    super(`The model returned output that did not match the expected shape, twice (${reason}).`);
    this.name = "InvalidModelOutputError";
  }
}

export interface ValidatedResult<T> {
  readonly value: T;
  readonly records: readonly ModelCallRecord[];
  readonly attempts: 1 | 2;
}

/** `validate` returns null when the value is good, or the reason it was rejected. */
export async function callWithReask<T>(
  call: (attempt: 1 | 2, previousError: string | null) => Promise<RecordedResult<string>>,
  validate: (value: unknown) => string | null,
): Promise<ValidatedResult<T>> {
  const records: ModelCallRecord[] = [];
  let reason: string | null = null;
  for (const attempt of [1, 2] as const) {
    const { value: text, record } = await call(attempt, reason);
    records.push(record);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
    } catch {
      reason = "not valid JSON";
      continue;
    }
    reason = validate(parsed);
    if (reason === null) return { value: parsed as T, records, attempts: attempt };
  }
  throw new InvalidModelOutputError(records, reason ?? "unknown");
}
