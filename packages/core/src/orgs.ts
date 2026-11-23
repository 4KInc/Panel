/**
 * Organisation allow-list (shared/orgs.json). The privacy gate only ever sends one of these keys —
 * never a free-text organisation name, which could carry a person's name.
 */
import orgsFile from "../../../shared/orgs.json";

export const ORG_CATEGORIES = [
  "CARRIER",
  "RETAIL",
  "TECH",
  "SUBSCRIPTION",
  "PAYMENT_APP",
  "GOVERNMENT",
  "TOLL",
  "BANK",
] as const;
export type OrgCategory = (typeof ORG_CATEGORIES)[number];

export interface Org {
  readonly key: string;
  readonly displayName: string;
  readonly category: OrgCategory;
  readonly aliases: readonly string[];
}

export const ORGS: readonly Org[] = orgsFile.orgs as Org[];

const ORG_BY_KEY = new Map(ORGS.map((o) => [o.key, o]));

/** Every (alias → key) pair, longest alias first so "bank of america" beats "america". */
const ALIASES: readonly { alias: string; key: string; re: RegExp }[] = ORGS.flatMap((o) =>
  o.aliases.map((alias) => ({ alias, key: o.key, re: wholeWord(alias) })),
).sort((a, b) => b.alias.length - a.alias.length);

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function wholeWord(alias: string): RegExp {
  return new RegExp(`(?<![a-z0-9])${escapeRegExp(alias)}(?![a-z0-9])`, "i");
}

export function getOrg(key: string): Org | undefined {
  return ORG_BY_KEY.get(key);
}

/** Lowercase, keep only letters/digits/space and a few joiners, collapse whitespace, cap length. */
export function normaliseOrgText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9 &.'-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

/**
 * Map a claimed organisation (e.g. model output "USPS Delivery Team") to a known key.
 * Returns null for anything not on the allow-list.
 */
export function matchOrgKey(claimed: string | null | undefined): string | null {
  if (!claimed) return null;
  const text = normaliseOrgText(claimed);
  if (!text) return null;
  for (const { key, re } of ALIASES) {
    if (re.test(text)) return key;
  }
  return null;
}

/** Known organisations mentioned anywhere in a message (deterministic, on-device). */
export function findOrgMentions(message: string): string[] {
  const found: string[] = [];
  for (const { key, re } of ALIASES) {
    if (!found.includes(key) && re.test(message)) found.push(key);
  }
  return found;
}
