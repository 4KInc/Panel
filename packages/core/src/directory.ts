/**
 * Curated official-contacts directory (Firestore `officialContacts`, seeded from
 * firebase/seed/officialContacts.json). Contact routes come ONLY from here — never from a model
 * or from search results. Any entry still containing "TODO_VERIFY" is treated as not in the directory.
 */
import { z } from "zod";
import { getOrg } from "./orgs";

export const TODO_VERIFY = "TODO_VERIFY";

export const DirectoryEntrySchema = z.strictObject({
  key: z.string(),
  displayName: z.string(),
  aliases: z.array(z.string()),
  officialDomains: z.array(z.string()),
  contactRoute: z.string(),
  contactUrl: z.string(),
  phone: z.string().optional(),
  sourceUrl: z.string(),
  verifiedAt: z.string().nullable(),
});
export type DirectoryEntry = z.infer<typeof DirectoryEntrySchema>;

export const GENERIC_CONTACT_ADVICE =
  "Use the phone number on your card, bill or statement, or the organisation's website typed in yourself.";
export const BANK_CONTACT_ADVICE = "Call the number on the back of your card or on your statement.";

export function isVerifiedEntry(entry: DirectoryEntry): boolean {
  const values = [
    entry.contactRoute,
    entry.contactUrl,
    entry.sourceUrl,
    entry.phone ?? "",
    ...entry.officialDomains,
  ];
  return (
    entry.verifiedAt !== null &&
    entry.officialDomains.length > 0 &&
    !values.some((v) => v.includes(TODO_VERIFY))
  );
}

export interface ContactAdvice {
  /** First instruction shown. Banks always lead with "the number on your card". */
  readonly primary: string;
  /** Verified directory entry, or null if the organisation is unknown/unverified. */
  readonly entry: DirectoryEntry | null;
}

export function contactAdvice(orgKey: string | null, entry: DirectoryEntry | null): ContactAdvice {
  const verified = entry !== null && isVerifiedEntry(entry) ? entry : null;
  const isBank = orgKey !== null && getOrg(orgKey)?.category === "BANK";
  if (isBank) return { primary: BANK_CONTACT_ADVICE, entry: verified };
  if (verified) return { primary: verified.contactRoute, entry: verified };
  return { primary: GENERIC_CONTACT_ADVICE, entry: null };
}
