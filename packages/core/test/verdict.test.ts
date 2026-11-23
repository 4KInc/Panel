import { describe, expect, it } from "vitest";
import type { DirectoryEntry } from "../src/directory";
import { runPrivacyGate } from "../src/privacy/gate";
import type { CloudCheck } from "../src/schemas";
import { decideVerdict, OUTCOME_COPY, REASON_COPY, type VerdictInput } from "../src/verdict";

function input(message: string, device: unknown, extra: Partial<VerdictInput> = {}): VerdictInput {
  const { indicators } = runPrivacyGate({ message, device, channel: "SMS" });
  return {
    indicators,
    riskHint: null,
    directoryEntry: null,
    cloud: null,
    deviceAvailable: device !== null,
    ...extra,
  };
}

const dev = (over: Record<string, unknown> = {}) => ({
  claimedOrganisation: null,
  requestType: "NONE",
  flags: [],
  phones: [],
  links: [],
  riskHint: "LOW",
  ...over,
});

const VERIFIED_USPS: DirectoryEntry = {
  key: "usps",
  displayName: "USPS",
  aliases: ["usps"],
  officialDomains: ["usps.test"],
  contactRoute: "Type the official website yourself.",
  contactUrl: "https://usps.test/help",
  sourceUrl: "https://usps.test/help",
  verifiedAt: "2026-11-24",
};

const cloud = (over: Partial<CloudCheck> = {}): CloudCheck => ({
  domainAssessments: [],
  phoneAssessments: [],
  patternSummary: "",
  sources: [],
  ...over,
});

describe("decideVerdict", () => {
  it("never uses the word safe", () => {
    for (const text of [...Object.values(OUTCOME_COPY), ...Object.values(REASON_COPY)]) {
      expect(text.toLowerCase()).not.toMatch(/\bsafe\b/);
    }
  });

  it("NO_SIGNS_FOUND for a plain message", () => {
    const v = decideVerdict(input("See you at the dentist on Tuesday.", dev()));
    expect(v.outcome).toBe("NO_SIGNS_FOUND");
    expect(v.headline).toBe(OUTCOME_COPY.NO_SIGNS_FOUND);
    expect(v.reasons).toEqual([]);
  });

  it("SCAM_LIKELY for a high-risk request under pressure", () => {
    const v = decideVerdict(
      input("x", dev({ requestType: "GIFT_CARD", flags: [{ kind: "URGENCY" }] })),
    );
    expect(v.outcome).toBe("SCAM_LIKELY");
    expect(v.reasons[0]?.code).toBe("REQUEST_GIFT_CARD");
  });

  it("SCAM_LIKELY when the website is not the official one", () => {
    const v = decideVerdict(
      input("USPS: pay at usps-fee.test", dev({ requestType: "PAYMENT" }), {
        directoryEntry: VERIFIED_USPS,
      }),
    );
    expect(v.outcome).toBe("SCAM_LIKELY");
    expect(v.reasons.map((r) => r.code)).toContain("WEBSITE_NOT_OFFICIAL");
  });

  it("ignores an unverified directory entry", () => {
    const v = decideVerdict(
      input("USPS: see usps-fee.test", dev(), {
        directoryEntry: { ...VERIFIED_USPS, verifiedAt: null },
      }),
    );
    expect(v.reasons.map((r) => r.code)).not.toContain("WEBSITE_NOT_OFFICIAL");
  });

  it("SCAM_LIKELY when public reports are found", () => {
    const reported = cloud({
      phoneAssessments: [{ phone: "+12025550143", publicReportsFound: true, notes: "" }],
    });
    expect(decideVerdict(input("call 202-555-0143", dev(), { cloud: reported })).outcome).toBe(
      "SCAM_LIKELY",
    );
    const site = cloud({
      domainAssessments: [
        { domain: "a.test", matchesOfficialDomain: false, publicReportsFound: true, notes: "" },
      ],
    });
    expect(decideVerdict(input("a.test", dev(), { cloud: site })).outcome).toBe("SCAM_LIKELY");
  });

  it("SCAM_LIKELY with three distinct pressure flags", () => {
    const v = decideVerdict(
      input("x", dev({ flags: [{ kind: "URGENCY" }, { kind: "THREAT" }, { kind: "SECRECY" }] })),
    );
    expect(v.outcome).toBe("SCAM_LIKELY");
  });

  it("CAUTION for a single flag, personal details, or a model risk hint", () => {
    expect(decideVerdict(input("x", dev({ flags: [{ kind: "SPELLING" }] }))).outcome).toBe(
      "CAUTION",
    );
    expect(decideVerdict(input("x", dev({ requestType: "PERSONAL_DETAILS" }))).outcome).toBe(
      "CAUTION",
    );
    expect(decideVerdict(input("x", dev(), { riskHint: "MEDIUM" })).outcome).toBe("CAUTION");
    const high = decideVerdict(input("x", dev(), { riskHint: "HIGH" }));
    expect(high.outcome).toBe("CAUTION");
    expect(high.reasons.map((r) => r.code)).toEqual(["MODEL_HIGH_RISK"]);
  });

  it("CAUTION when the claimed organisation's website can't be confirmed", () => {
    const c = cloud({
      domainAssessments: [
        {
          domain: "usps-fee.test",
          matchesOfficialDomain: false,
          publicReportsFound: false,
          notes: "",
        },
      ],
    });
    const v = decideVerdict(
      input("USPS: see usps-fee.test", dev({ claimedOrganisation: "USPS" }), { cloud: c }),
    );
    expect(v.outcome).toBe("CAUTION");
    expect(v.reasons.map((r) => r.code)).toContain("WEBSITE_UNCONFIRMED");
  });

  it("degraded mode never says NO_SIGNS_FOUND when a number or link is present", () => {
    const v = decideVerdict(input("Your order: call 202-555-0143", null));
    expect(v.outcome).toBe("CAUTION");
    expect(v.reasons.map((r) => r.code)).toContain("LIMITED_CHECK");
    expect(decideVerdict(input("See you soon", null)).outcome).toBe("NO_SIGNS_FOUND");
  });

  it("lists strong reasons before weak ones, without duplicates", () => {
    const v = decideVerdict(
      input(
        "x",
        dev({ requestType: "CLICK_LINK", flags: [{ kind: "SPELLING" }, { kind: "THREAT" }] }),
      ),
    );
    expect(v.reasons.map((r) => r.code)).toEqual([
      "FLAG_THREAT",
      "FLAG_SPELLING",
      "REQUEST_CLICK_LINK",
    ]);
  });
});
