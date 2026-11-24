/**
 * Regex backstop — step 1b. Deterministic, on-device. Small models miss formats; code doesn't.
 * Patterns live in shared/regex/patterns.json so the Android app uses exactly the same ones.
 */
import { parsePhoneNumberFromString } from "libphonenumber-js";
import { parse as parseDomain } from "tldts";
import patterns from "../../../shared/regex/patterns.json";
import { findOrgMentions } from "./orgs";
import { FLAG_KINDS, REQUEST_TYPES, type FlagKind, type RequestType } from "./schemas";

export interface RegexScan {
  /** Phone numbers in E.164, validated, not in an account/card/code context. */
  readonly phones: readonly string[];
  /** Links exactly as written (stay on the device; shown locally, never as tappable links). */
  readonly links: readonly string[];
  /** Registrable domains derived from `links`. */
  readonly domains: readonly string[];
  readonly requestTypeHint: RequestType | null;
  readonly flagHints: readonly FlagKind[];
  readonly orgHints: readonly string[];
}

export const MAX_PHONES = 5;
export const MAX_DOMAINS = 5;

/** RFC 2606 reserved TLDs, allowed so the fictional eval/sample data can use them. */
const RESERVED_TLDS = new Set(["test", "example", "invalid"]);
/** Real TLDs that are far more often file extensions when written without a scheme. */
const BARE_DOMAIN_DENYLIST_TLDS = new Set(["zip", "mov"]);

const g = (src: string) => new RegExp(src, "gi");
const once = (src: string) => new RegExp(src, "i");

const PHONE_PATTERNS = [
  { kind: "formatted", re: () => g(patterns.phone.formatted) },
  { kind: "international", re: () => g(patterns.phone.international) },
  { kind: "bare", re: () => g(patterns.phone.bare) },
] as const;

export function scanMessage(message: string): RegexScan {
  const links = extractLinks(message);
  return {
    phones: extractPhones(message),
    links,
    domains: uniq(
      links.map((l) => toRegistrableDomain(l)).filter((d): d is string => d !== null),
    ).slice(0, MAX_DOMAINS),
    requestTypeHint: detectRequestType(message),
    flagHints: detectFlags(message),
    orgHints: findOrgMentions(message),
  };
}

/** The text before `index` in the same sentence/line, up to contextWindow characters. */
function contextBefore(text: string, index: number): string {
  const start = Math.max(0, index - patterns.contextWindow);
  const window = text.slice(start, index);
  const cut = Math.max(
    window.lastIndexOf(". "),
    window.lastIndexOf("! "),
    window.lastIndexOf("? "),
    window.lastIndexOf("\n"),
  );
  return cut >= 0 ? window.slice(cut + 1) : window;
}

function lastMatchIndex(src: string, text: string): number {
  let last = -1;
  for (const m of text.matchAll(g(src))) last = m.index;
  return last;
}

/**
 * Is a number candidate in a phone context? Rejected when an account/card/code word is the
 * most recent cue before it; bare digit runs additionally need an explicit call cue.
 */
function isPhoneContext(text: string, index: number, kind: string): boolean {
  const ctx = contextBefore(text, index);
  const call = lastMatchIndex(patterns.callContext, ctx);
  const account = lastMatchIndex(patterns.accountContext, ctx);
  if (account > call) return false;
  if (kind === "bare" && call < 0) return false;
  return true;
}

export function normalisePhone(raw: string): string | null {
  const parsed = parsePhoneNumberFromString(raw, "US");
  return parsed?.isValid() ? parsed.number : null;
}

/** Human-friendly display of an E.164 number ("+12025550143" → "(202) 555-0143"). Plain text only. */
export function formatPhoneForDisplay(e164: string): string {
  const parsed = parsePhoneNumberFromString(e164);
  if (!parsed) return e164;
  return parsed.countryCallingCode === "1" ? parsed.formatNational() : parsed.formatInternational();
}

export interface PhoneMatch {
  readonly start: number;
  readonly end: number;
  readonly e164: string;
}

/** Every span accepted as a phone number, in order of appearance. */
export function findPhoneMatches(message: string): PhoneMatch[] {
  const found: PhoneMatch[] = [];
  const claimed: [number, number][] = [];
  for (const { kind, re } of PHONE_PATTERNS) {
    for (const m of message.matchAll(re())) {
      const start = m.index;
      const end = start + m[0].length;
      // Skip spans already taken by a more specific pattern.
      if (claimed.some(([s, e]) => start < e && end > s)) continue;
      claimed.push([start, end]);
      if (!isPhoneContext(message, start, kind)) continue;
      const e164 = normalisePhone(m[0]);
      if (e164) found.push({ start, end, e164 });
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

export function extractPhones(message: string): string[] {
  return uniq(findPhoneMatches(message).map((f) => f.e164)).slice(0, MAX_PHONES);
}

const TRAILING_PUNCTUATION = /[.,;:!?'"\])}>]+$/;

export function extractLinks(message: string): string[] {
  const found: { index: number; link: string }[] = [];
  const claimed: [number, number][] = [];
  for (const src of [patterns.link.withScheme, patterns.link.www, patterns.link.bareDomain]) {
    for (const m of message.matchAll(g(src))) {
      const link = m[0].replace(TRAILING_PUNCTUATION, "");
      const start = m.index;
      const end = start + link.length;
      if (claimed.some(([s, e]) => start < e && end > s)) continue;
      claimed.push([start, end]);
      found.push({ index: start, link });
    }
  }
  found.sort((a, b) => a.index - b.index);
  return uniq(found.map((f) => f.link));
}

/** Reduce a link to its registrable domain ("https://a.b.example.co.uk/x?y" → "example.co.uk"). */
export function toRegistrableDomain(link: string): string | null {
  const hasScheme = /^https?:\/\//i.test(link);
  const isBare = !hasScheme && !/^www\./i.test(link);
  const info = parseDomain(hasScheme ? link : `http://${link}`);
  if (info.isIp || !info.domain || !info.publicSuffix) return null;
  const suffix = info.publicSuffix.toLowerCase();
  if (!info.isIcann && !RESERVED_TLDS.has(suffix)) return null;
  if (isBare && BARE_DOMAIN_DENYLIST_TLDS.has(suffix)) return null;
  const domain = info.domain.toLowerCase();
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain) ? domain : null;
}

export function detectRequestType(message: string): RequestType | null {
  // Order in patterns.json is the priority order (most specific first).
  for (const [type, src] of Object.entries(patterns.requestTypeHints)) {
    if (!isRequestType(type)) continue;
    if (once(src).test(message)) return type;
  }
  return null;
}

export function detectFlags(message: string): FlagKind[] {
  const hints = patterns.flagHints as Record<string, string>;
  return FLAG_KINDS.filter((kind) => {
    const src = hints[kind];
    return src !== undefined && once(src).test(message);
  });
}

function isRequestType(value: string): value is RequestType {
  return (REQUEST_TYPES as readonly string[]).includes(value);
}

function uniq<T>(items: readonly T[]): T[] {
  return [...new Set(items)];
}
