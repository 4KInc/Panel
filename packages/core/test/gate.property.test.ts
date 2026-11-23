/**
 * Property tests for THE core rule: the message never leaves the device; only indicators do.
 * Messages embed random fictional names, addresses, emails, dates of birth, 8–19-digit
 * account/card-like numbers and one-time codes. None may appear in the gate output or in the
 * request body sent to the cloud — even when the on-device model output is adversarial.
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { buildCloudCheckRequest } from "../src/privacy/payload";
import { runPrivacyGate } from "../src/privacy/gate";
import { scanMessage } from "../src/regex";
import {
  forbiddenStrings,
  scenarioArb,
  SCAM_LINKS,
  SCAM_PHONES,
  type PlantedPii,
} from "./fixtures";

const RUNS = 400;

/** Legit indicator values could coincidentally contain a short random number; skip those cases. */
function noCoincidence(pii: PlantedPii): boolean {
  const allowed = [
    ...SCAM_PHONES.map((p) => p.e164),
    ...SCAM_LINKS.map((l) => l.domain),
    "track-parcel.test",
  ]
    .join(" ")
    .toLowerCase();
  return forbiddenStrings(pii).every((s) => !allowed.includes(s.toLowerCase()));
}

function expectNoLeak(sent: string, pii: PlantedPii): void {
  const hay = sent.toLowerCase();
  for (const s of forbiddenStrings(pii)) {
    expect(hay, `leaked "${s}"`).not.toContain(s.toLowerCase());
  }
}

const adversarialDevice = (pii: PlantedPii) =>
  fc.record({
    claimedOrganisation: fc.constantFrom(
      null,
      pii.name,
      pii.address,
      pii.email,
      `${pii.lastName} Bank`,
      "USPS",
    ),
    requestType: fc.constantFrom("PAYMENT", "GIFT_CARD", "NONE"),
    flags: fc.subarray([{ kind: "URGENCY" }, { kind: "THREAT" }, { kind: "IMPERSONATION" }]),
    phones: fc.subarray(
      [pii.account, pii.otp, pii.cardNumber, pii.dob, `+1${pii.account.slice(0, 10)}`],
      {
        maxLength: 5,
      },
    ),
    links: fc.subarray(
      [
        `https://evil.test/?name=${encodeURIComponent(pii.name)}`,
        pii.email,
        `${pii.lastName.toLowerCase()}.com`,
        `http://${pii.lastName.toLowerCase()}-family.test`,
      ],
      { maxLength: 4 },
    ),
    riskHint: fc.constantFrom("HIGH", "LOW"),
  });

describe("privacy gate — PII never leaves the device", () => {
  it("gate output and cloud request contain no planted PII (no device model)", () => {
    fc.assert(
      fc.property(scenarioArb, ({ pii, message }) => {
        fc.pre(noCoincidence(pii));
        const { indicators } = runPrivacyGate({ message, device: null, channel: "SMS" });
        expectNoLeak(JSON.stringify(indicators), pii);
        expectNoLeak(buildCloudCheckRequest(indicators).prompt, pii);
      }),
      { numRuns: RUNS },
    );
  });

  it("holds even when the on-device model output tries to smuggle PII", () => {
    fc.assert(
      fc.property(
        scenarioArb.chain((s) => adversarialDevice(s.pii).map((device) => ({ ...s, device }))),
        ({ pii, message, device }) => {
          fc.pre(noCoincidence(pii));
          const { indicators } = runPrivacyGate({ message, device, channel: "SMS" });
          expectNoLeak(JSON.stringify(indicators), pii);
          expectNoLeak(buildCloudCheckRequest(indicators, ["usps.com"]).prompt, pii);
        },
      ),
      { numRuns: RUNS },
    );
  });

  it("still finds the real phone numbers and websites written in the message", () => {
    fc.assert(
      fc.property(scenarioArb, ({ pii, message, phones, links }) => {
        fc.pre(noCoincidence(pii));
        const { indicators } = runPrivacyGate({ message, device: null, channel: "SMS" });
        for (const p of phones) expect(indicators.phones).toContain(p.e164);
        // ≤4 scam links + track-parcel.test from the PII sentence = within the 5-domain cap.
        for (const l of links) expect(indicators.domains).toContain(l.domain);
        expect(indicators.domains).toContain("track-parcel.test");
      }),
      { numRuns: RUNS },
    );
  });

  it("only ever emits the six allowed fields", () => {
    fc.assert(
      fc.property(scenarioArb, fc.string(), ({ message }, junk) => {
        const { indicators } = runPrivacyGate({
          message: message + junk,
          device: null,
          channel: junk,
        });
        expect(Object.keys(indicators).sort()).toEqual(
          [
            "channel",
            "claimedOrganisation",
            "domains",
            "flagKinds",
            "phones",
            "requestType",
          ].sort(),
        );
      }),
      { numRuns: 100 },
    );
  });

  it("never sends a phone the deterministic scan did not find", () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 300 }),
        fc.array(fc.string({ maxLength: 20 }), { maxLength: 5 }),
        (message, phones) => {
          const device = {
            claimedOrganisation: null,
            requestType: "NONE",
            flags: [],
            phones,
            links: [],
            riskHint: "LOW",
          };
          const { indicators } = runPrivacyGate({ message, device, channel: "SMS" });
          const scanned = scanMessage(message).phones;
          for (const p of indicators.phones) expect(scanned).toContain(p);
        },
      ),
      { numRuns: 200 },
    );
  });
});
