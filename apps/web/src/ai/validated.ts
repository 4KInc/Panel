/**
 * Validate model output with zod (via the core parsers); on invalid output re-ask exactly once,
 * then give up so the caller can degrade. Every attempt's call record is kept.
 */
import type { ModelCallRecord } from "@second-look/core";
import type { RecordedResult } from "./record";

export class InvalidModelOutputError extends Error {
  constructor(readonly records: readonly ModelCallRecord[]) {
    super("The model returned output that did not match the expected shape, twice.");
    this.name = "InvalidModelOutputError";
  }
}

export interface ValidatedResult<T> {
  readonly value: T;
  readonly records: readonly ModelCallRecord[];
  readonly attempts: 1 | 2;
}

export async function callWithReask<T>(
  call: (attempt: 1 | 2) => Promise<RecordedResult<string>>,
  parse: (text: string) => T | null,
): Promise<ValidatedResult<T>> {
  const records: ModelCallRecord[] = [];
  for (const attempt of [1, 2] as const) {
    const { value: text, record } = await call(attempt);
    records.push(record);
    const parsed = parse(text);
    if (parsed !== null) return { value: parsed, records, attempts: attempt };
  }
  throw new InvalidModelOutputError(records);
}
