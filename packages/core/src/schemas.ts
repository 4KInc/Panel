/**
 * Zod mirrors of the JSON Schemas in shared/schemas (the single source of truth).
 * test/schemas.test.ts asserts that the enums and required fields here match those files.
 */
import { z } from "zod";

export const REQUEST_TYPES = [
  "PAYMENT",
  "GIFT_CARD",
  "CRYPTO",
  "WIRE",
  "CODE_OR_PASSWORD",
  "REMOTE_ACCESS",
  "PERSONAL_DETAILS",
  "CLICK_LINK",
  "CALL_BACK",
  "NONE",
] as const;

export const FLAG_KINDS = [
  "URGENCY",
  "THREAT",
  "SECRECY",
  "MISMATCHED_SENDER",
  "TOO_GOOD",
  "UNUSUAL_PAYMENT",
  "IMPERSONATION",
  "SPELLING",
  "FAMILY_EMERGENCY",
] as const;

export const RISK_HINTS = ["HIGH", "MEDIUM", "LOW"] as const;
export const CHANNELS = ["SMS", "EMAIL", "WEB", "OTHER"] as const;

export const RequestTypeSchema = z.enum(REQUEST_TYPES);
export const FlagKindSchema = z.enum(FLAG_KINDS);
export const RiskHintSchema = z.enum(RISK_HINTS);
export const ChannelSchema = z.enum(CHANNELS);

export type RequestType = z.infer<typeof RequestTypeSchema>;
export type FlagKind = z.infer<typeof FlagKindSchema>;
export type RiskHint = z.infer<typeof RiskHintSchema>;
export type Channel = z.infer<typeof ChannelSchema>;

/** Step 1 output (on-device). No free-text quote field by design. */
export const RedFlagsSchema = z.strictObject({
  claimedOrganisation: z.string().max(80).nullable(),
  requestType: RequestTypeSchema,
  flags: z.array(z.strictObject({ kind: FlagKindSchema })).max(9),
  phones: z.array(z.string().max(32)).max(5),
  links: z.array(z.string().max(200)).max(5),
  riskHint: RiskHintSchema,
});
export type RedFlags = z.infer<typeof RedFlagsSchema>;

export const E164_PATTERN = /^\+[1-9][0-9]{6,14}$/;
export const DOMAIN_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
export const ORG_KEY_PATTERN = /^[a-z0-9_]{2,40}$/;

/** Shape of the Indicators object. Only the privacy gate may construct the branded type. */
export const IndicatorsDataSchema = z.strictObject({
  claimedOrganisation: z.string().regex(ORG_KEY_PATTERN).nullable(),
  requestType: RequestTypeSchema,
  flagKinds: z.array(FlagKindSchema),
  phones: z.array(z.string().regex(E164_PATTERN)).max(5),
  domains: z.array(z.string().max(253).regex(DOMAIN_PATTERN)).max(5),
  channel: ChannelSchema,
});
export type IndicatorsData = z.infer<typeof IndicatorsDataSchema>;

/** Step 4 output (cloud, grounded). */
export const CloudCheckSchema = z.strictObject({
  domainAssessments: z.array(
    z.strictObject({
      domain: z.string(),
      matchesOfficialDomain: z.boolean(),
      publicReportsFound: z.boolean(),
      notes: z.string().max(400),
    }),
  ),
  phoneAssessments: z.array(
    z.strictObject({
      phone: z.string(),
      publicReportsFound: z.boolean(),
      notes: z.string().max(400),
    }),
  ),
  patternSummary: z.string().max(600),
  sources: z.array(z.strictObject({ title: z.string(), url: z.string() })),
});
export type CloudCheck = z.infer<typeof CloudCheckSchema>;

/** Parse untrusted model output; returns null (never throws) when it doesn't match the schema. */
export function parseRedFlags(value: unknown): RedFlags | null {
  const parsed = RedFlagsSchema.safeParse(typeof value === "string" ? safeJson(value) : value);
  return parsed.success ? parsed.data : null;
}

export function parseCloudCheck(value: unknown): CloudCheck | null {
  const parsed = CloudCheckSchema.safeParse(typeof value === "string" ? safeJson(value) : value);
  return parsed.success ? parsed.data : null;
}

/** Parses JSON, tolerating a ```json … ``` fence that cloud models sometimes add. */
export function safeJson(text: string): unknown {
  const unfenced = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  try {
    return JSON.parse(unfenced);
  } catch {
    return undefined;
  }
}
