/**
 * Local redaction for anything that might be logged or shown in diagnostics (never sent anywhere).
 * Masks emails, card/account-like numbers, codes, dates and ZIP codes. Spans the scanner accepted
 * as phone numbers are kept, because they are what the user is asking about.
 */
import patterns from "../../../../shared/regex/patterns.json";
import { findPhoneMatches } from "../regex";

const ORDER: readonly [keyof typeof patterns.pii, string][] = [
  ["email", "[email]"],
  ["cardLike", "[card number]"],
  ["accountLike", "[account number]"],
  ["date", "[date]"],
  ["usZip", "[zip]"],
  ["codeLike", "[code]"],
];

const mask = (segment: string): string =>
  ORDER.reduce((s, [key, label]) => s.replace(new RegExp(patterns.pii[key], "gi"), label), segment);

export function redactForLog(text: string): string {
  let out = "";
  let cursor = 0;
  for (const { start, end } of findPhoneMatches(text)) {
    out += mask(text.slice(cursor, start)) + text.slice(start, end);
    cursor = end;
  }
  return out + mask(text.slice(cursor));
}
