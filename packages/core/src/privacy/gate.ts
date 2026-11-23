/**
 * THE PRIVACY GATE — the only path from the user's message to any cloud service.
 *
 * Rule: the message never leaves the device. Only indicators do.
 *
 * - Input: the full message (stays here), the untrusted on-device model output, and the channel.
 * - Output: a branded, frozen `Indicators` object that can only be minted inside this module.
 * - Phones and websites are taken ONLY from what deterministic code finds in the message
 *   (regex + libphonenumber + public-suffix list). Model-suggested values that the code can't
 *   confirm are dropped, so a model can't smuggle a name or account number out as an "indicator".
 * - The organisation is sent only as a key from the allow-list (shared/orgs.json), never as text.
 * - Anything that fails validation is dropped, not passed through.
 *
 * The cloud client (./payload.ts) accepts `Indicators` only — passing a string is a type error,
 * and it re-checks at runtime that the object was minted here.
 */
import { matchOrgKey } from "../orgs";
import { normalisePhone, scanMessage, toRegistrableDomain, type RegexScan } from "../regex";
import {
  ChannelSchema,
  FLAG_KINDS,
  IndicatorsDataSchema,
  parseRedFlags,
  type Channel,
  type FlagKind,
  type IndicatorsData,
  type RedFlags,
  type RequestType,
} from "../schemas";

declare const INDICATORS_BRAND: unique symbol;

/** Indicators that have passed the gate. Construct only via `runPrivacyGate`. */
export type Indicators = Readonly<{
  [K in keyof IndicatorsData]: IndicatorsData[K] extends readonly (infer U)[]
    ? readonly U[]
    : IndicatorsData[K];
}> & { readonly [INDICATORS_BRAND]: true };

const minted = new WeakSet<object>();

export interface GateInput {
  /** The full message. Read here, on the device; never copied into the output. */
  readonly message: string;
  /** Raw on-device step-1 output (untrusted), or null when the on-device model is unavailable. */
  readonly device: unknown;
  readonly channel: Channel | string;
}

/** Why something was not sent. Never contains the dropped value itself. */
export interface DropNote {
  readonly field: "device" | "phones" | "domains" | "claimedOrganisation" | "channel";
  readonly reason: string;
}

export interface GateResult {
  readonly indicators: Indicators;
  /** Local-only scan results (includes raw links for on-screen display). Never send this. */
  readonly scan: RegexScan;
  /** Parsed on-device output, or null if unavailable/invalid. Local only. */
  readonly device: RedFlags | null;
  readonly dropped: readonly DropNote[];
}

export function runPrivacyGate(input: GateInput): GateResult {
  const dropped: DropNote[] = [];
  const scan = scanMessage(input.message);

  const device = input.device === null ? null : parseRedFlags(input.device);
  if (input.device !== null && device === null) {
    dropped.push({ field: "device", reason: "On-device result did not match the expected shape." });
  }

  // Phones: only numbers the deterministic scan confirmed.
  const phones = [...scan.phones];
  for (const raw of device?.phones ?? []) {
    const e164 = normalisePhone(raw);
    if (e164 === null || !scan.phones.includes(e164)) {
      dropped.push({
        field: "phones",
        reason: "Not confirmed as a phone number by the pattern check.",
      });
    }
  }

  // Websites: registrable domains of links the deterministic scan found.
  const domains = [...scan.domains];
  for (const raw of device?.links ?? []) {
    const domain = toRegistrableDomain(raw);
    if (domain === null || !scan.domains.includes(domain)) {
      dropped.push({
        field: "domains",
        reason: "Not confirmed as a website by the pattern check.",
      });
    }
  }

  // Organisation: allow-listed key only.
  let claimedOrganisation = matchOrgKey(device?.claimedOrganisation);
  if (device?.claimedOrganisation && claimedOrganisation === null) {
    dropped.push({
      field: "claimedOrganisation",
      reason: "Organisation is not in the directory, so its name is not sent.",
    });
  }
  claimedOrganisation ??= scan.orgHints[0] ?? null;

  const channelParsed = ChannelSchema.safeParse(input.channel);
  if (!channelParsed.success) dropped.push({ field: "channel", reason: "Unknown channel." });

  const data: IndicatorsData = {
    claimedOrganisation,
    requestType: chooseRequestType(device, scan),
    flagKinds: mergeFlags(device, scan),
    phones,
    domains,
    channel: channelParsed.success ? channelParsed.data : "OTHER",
  };

  // Final structural check — if this ever fails it's a bug in the gate, so fail closed.
  const checked = IndicatorsDataSchema.parse(data);
  const indicators = deepFreeze(checked) as unknown as Indicators;
  minted.add(indicators);
  return { indicators, scan, device, dropped };
}

function chooseRequestType(device: RedFlags | null, scan: RegexScan): RequestType {
  if (device && device.requestType !== "NONE") return device.requestType;
  return scan.requestTypeHint ?? "NONE";
}

function mergeFlags(device: RedFlags | null, scan: RegexScan): FlagKind[] {
  const set = new Set<FlagKind>([...(device?.flags.map((f) => f.kind) ?? []), ...scan.flagHints]);
  return FLAG_KINDS.filter((k) => set.has(k));
}

function deepFreeze<T extends object>(obj: T): T {
  for (const value of Object.values(obj)) {
    if (value && typeof value === "object") deepFreeze(value);
  }
  return Object.freeze(obj);
}

/** True only for objects minted by `runPrivacyGate` in this process. */
export function isIndicators(value: unknown): value is Indicators {
  return typeof value === "object" && value !== null && minted.has(value);
}

export function assertIndicators(value: unknown): asserts value is Indicators {
  if (!isIndicators(value)) {
    throw new TypeError("Refusing to send: object did not come from the privacy gate.");
  }
}
