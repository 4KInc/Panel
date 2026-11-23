/**
 * Step 6 — the final outcome. Deterministic plain code: models produce signals and wording,
 * never the decision. Never says "safe".
 */
import { isVerifiedEntry, type DirectoryEntry } from "./directory";
import type { Indicators } from "./privacy/gate";
import type { CloudCheck, FlagKind, RequestType, RiskHint } from "./schemas";

export const OUTCOMES = ["SCAM_LIKELY", "CAUTION", "NO_SIGNS_FOUND"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const OUTCOME_COPY: Readonly<Record<Outcome, string>> = {
  SCAM_LIKELY: "Looks like a scam — do not reply, call or pay.",
  CAUTION: "Be careful — check with the real organisation first.",
  NO_SIGNS_FOUND:
    "No warning signs found — still contact the organisation through its official route if money or personal details are involved.",
};

export const HIGH_RISK_REQUESTS: ReadonlySet<RequestType> = new Set([
  "GIFT_CARD",
  "CRYPTO",
  "WIRE",
  "REMOTE_ACCESS",
  "CODE_OR_PASSWORD",
]);

export const PRESSURE_FLAGS: ReadonlySet<FlagKind> = new Set([
  "URGENCY",
  "THREAT",
  "SECRECY",
  "FAMILY_EMERGENCY",
  "IMPERSONATION",
  "UNUSUAL_PAYMENT",
  "TOO_GOOD",
]);

export type ReasonCode =
  | `FLAG_${FlagKind}`
  | `REQUEST_${RequestType}`
  | "WEBSITE_NOT_OFFICIAL"
  | "WEBSITE_REPORTED"
  | "PHONE_REPORTED"
  | "WEBSITE_UNCONFIRMED"
  | "MODEL_HIGH_RISK"
  | "LIMITED_CHECK";

export const REASON_COPY: Readonly<Record<ReasonCode, string>> = {
  FLAG_URGENCY: "It rushes you to act quickly.",
  FLAG_THREAT: "It threatens you with trouble, fines or a closed account.",
  FLAG_SECRECY: "It asks you to keep it secret.",
  FLAG_MISMATCHED_SENDER: "The sender or website doesn't match who it claims to be.",
  FLAG_TOO_GOOD: "It offers a prize, refund or return that sounds too good.",
  FLAG_UNUSUAL_PAYMENT: "It asks for an unusual way to pay, like gift cards, crypto or a wire.",
  FLAG_IMPERSONATION: "It pretends to be a company, agency or relative.",
  FLAG_SPELLING: "It has odd spelling or grammar.",
  FLAG_FAMILY_EMERGENCY: "It says a family member is in trouble and needs money.",
  REQUEST_PAYMENT: "It asks you to pay.",
  REQUEST_GIFT_CARD:
    "It asks for gift cards. Real organisations never ask for payment in gift cards.",
  REQUEST_CRYPTO: "It asks for cryptocurrency, like Bitcoin.",
  REQUEST_WIRE: "It asks you to wire money.",
  REQUEST_CODE_OR_PASSWORD: "It asks for a code or password. Never share these with anyone.",
  REQUEST_REMOTE_ACCESS: "It asks to control your computer or phone.",
  REQUEST_PERSONAL_DETAILS: "It asks for personal details.",
  REQUEST_CLICK_LINK: "It asks you to click a link.",
  REQUEST_CALL_BACK: "It asks you to call a number it gives you.",
  REQUEST_NONE: "It doesn't ask you to do anything.",
  WEBSITE_NOT_OFFICIAL: "The website in the message is not the organisation's real website.",
  WEBSITE_REPORTED: "People have publicly reported the website in this message.",
  PHONE_REPORTED: "People have publicly reported the phone number in this message.",
  WEBSITE_UNCONFIRMED: "We couldn't confirm the website belongs to the organisation.",
  MODEL_HIGH_RISK: "The on-device check rated this message as high risk.",
  LIMITED_CHECK: "Only a limited check was possible on this device.",
};

export interface VerdictInput {
  readonly indicators: Indicators;
  /** Step-1 risk hint, or null when the on-device model was unavailable. */
  readonly riskHint: RiskHint | null;
  /** Directory entry for indicators.claimedOrganisation (unverified entries are ignored). */
  readonly directoryEntry: DirectoryEntry | null;
  /** Step-4 result, or null when offline / disabled / failed. */
  readonly cloud: CloudCheck | null;
  /** False in degraded mode (no on-device model). */
  readonly deviceAvailable: boolean;
}

export interface Verdict {
  readonly outcome: Outcome;
  readonly headline: string;
  /** Ordered "Why we think this" reasons, strongest first. */
  readonly reasons: readonly { readonly code: ReasonCode; readonly text: string }[];
}

export function decideVerdict(input: VerdictInput): Verdict {
  const { indicators: ind, cloud } = input;
  const strong: ReasonCode[] = [];
  const weak: ReasonCode[] = [];

  const pressure = ind.flagKinds.filter((f) => PRESSURE_FLAGS.has(f));
  const highRiskRequest = HIGH_RISK_REQUESTS.has(ind.requestType);

  // Website vs. the verified directory (deterministic, not model-judged).
  const entry =
    input.directoryEntry && isVerifiedEntry(input.directoryEntry) ? input.directoryEntry : null;
  const official = new Set(entry?.officialDomains.map((d) => d.toLowerCase()) ?? []);
  const notOfficial = entry !== null && ind.domains.some((d) => !official.has(d));

  const websiteReported = cloud?.domainAssessments.some((a) => a.publicReportsFound) ?? false;
  const phoneReported = cloud?.phoneAssessments.some((a) => a.publicReportsFound) ?? false;
  const websiteUnconfirmed =
    entry === null &&
    ind.claimedOrganisation !== null &&
    (cloud?.domainAssessments.some((a) => !a.matchesOfficialDomain) ?? false);

  if (websiteReported) strong.push("WEBSITE_REPORTED");
  if (phoneReported) strong.push("PHONE_REPORTED");
  if (notOfficial) strong.push("WEBSITE_NOT_OFFICIAL");
  if (highRiskRequest) strong.push(`REQUEST_${ind.requestType}`);
  for (const f of ind.flagKinds) (PRESSURE_FLAGS.has(f) ? strong : weak).push(`FLAG_${f}`);
  if (!highRiskRequest && ind.requestType !== "NONE") weak.push(`REQUEST_${ind.requestType}`);
  if (websiteUnconfirmed) weak.push("WEBSITE_UNCONFIRMED");
  if (input.riskHint === "HIGH") weak.push("MODEL_HIGH_RISK");
  if (!input.deviceAvailable) weak.push("LIMITED_CHECK");

  const scamLikely =
    websiteReported ||
    phoneReported ||
    (notOfficial && (pressure.length > 0 || ind.requestType !== "NONE")) ||
    (highRiskRequest && pressure.length > 0) ||
    new Set(pressure).size >= 3;

  const caution =
    ind.flagKinds.length > 0 ||
    highRiskRequest ||
    ind.requestType === "PERSONAL_DETAILS" ||
    notOfficial ||
    websiteUnconfirmed ||
    input.riskHint === "HIGH" ||
    input.riskHint === "MEDIUM" ||
    (!input.deviceAvailable && (ind.phones.length > 0 || ind.domains.length > 0));

  const outcome: Outcome = scamLikely ? "SCAM_LIKELY" : caution ? "CAUTION" : "NO_SIGNS_FOUND";
  const codes = [...new Set([...strong, ...weak])];
  return {
    outcome,
    headline: OUTCOME_COPY[outcome],
    reasons: codes.map((code) => ({ code, text: REASON_COPY[code] })),
  };
}
