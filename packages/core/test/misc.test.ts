import { describe, expect, it } from "vitest";
import cloudSchema from "../../../shared/schemas/cloudcheck.schema.json";
import indicatorsSchema from "../../../shared/schemas/indicators.schema.json";
import redflagsSchema from "../../../shared/schemas/redflags.schema.json";
import orgsFile from "../../../shared/orgs.json";
import seed from "../../../firebase/seed/officialContacts.json";
import {
  BANK_CONTACT_ADVICE,
  contactAdvice,
  DirectoryEntrySchema,
  GENERIC_CONTACT_ADVICE,
  isVerifiedEntry,
  type DirectoryEntry,
} from "../src/directory";
import { ORG_CATEGORIES, ORGS } from "../src/orgs";
import { MAX_MESSAGE_CHARS, renderRedFlagsPrompt } from "../src/prompts";
import { redactForLog } from "../src/privacy/redact";
import {
  assertRoutingInvariant,
  badgeFor,
  resolveRanOn,
  routeFor,
  ROUTING_TABLE,
  type StepId,
} from "../src/routing";
import {
  CHANNELS,
  CloudCheckSchema,
  FLAG_KINDS,
  IndicatorsDataSchema,
  parseCloudCheck,
  parseRedFlags,
  REQUEST_TYPES,
  RISK_HINTS,
  RedFlagsSchema,
} from "../src/schemas";

describe("zod schemas mirror shared/schemas", () => {
  it("enums match", () => {
    expect(redflagsSchema.properties.requestType.enum).toEqual([...REQUEST_TYPES]);
    expect(redflagsSchema.properties.flags.items.properties.kind.enum).toEqual([...FLAG_KINDS]);
    expect(redflagsSchema.properties.riskHint.enum).toEqual([...RISK_HINTS]);
    expect(indicatorsSchema.properties.requestType.enum).toEqual([...REQUEST_TYPES]);
    expect(indicatorsSchema.properties.flagKinds.items.enum).toEqual([...FLAG_KINDS]);
    expect(indicatorsSchema.properties.channel.enum).toEqual([...CHANNELS]);
  });

  it("required fields match", () => {
    expect(Object.keys(RedFlagsSchema.shape).sort()).toEqual([...redflagsSchema.required].sort());
    expect(Object.keys(IndicatorsDataSchema.shape).sort()).toEqual(
      [...indicatorsSchema.required].sort(),
    );
    expect(Object.keys(CloudCheckSchema.shape).sort()).toEqual([...cloudSchema.required].sort());
  });

  it("the device schema has no free-text quote field", () => {
    expect(Object.keys(redflagsSchema.properties)).not.toContain("quote");
  });

  it("parsers tolerate fences and reject junk", () => {
    const cc = { domainAssessments: [], phoneAssessments: [], patternSummary: "", sources: [] };
    expect(parseCloudCheck("```json\n" + JSON.stringify(cc) + "\n```")).toEqual(cc);
    expect(parseCloudCheck("not json")).toBeNull();
    expect(parseRedFlags({ extra: 1 })).toBeNull();
  });
});

describe("orgs and directory seed", () => {
  it("org keys are unique, valid and categorised", () => {
    const keys = ORGS.map((o) => o.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const o of orgsFile.orgs) {
      expect(o.key).toMatch(/^[a-z0-9_]{2,40}$/);
      expect(ORG_CATEGORIES).toContain(o.category);
      for (const a of o.aliases) expect(a).toBe(a.toLowerCase());
    }
  });

  it("seed entries match the org allow-list and are all unverified until checked by hand", () => {
    expect(seed.contacts.map((c) => c.key).sort()).toEqual(ORGS.map((o) => o.key).sort());
    for (const c of seed.contacts) {
      const entry = DirectoryEntrySchema.parse(c);
      expect(isVerifiedEntry(entry)).toBe(false);
    }
  });

  const verified: DirectoryEntry = {
    key: "usps",
    displayName: "USPS",
    aliases: [],
    officialDomains: ["usps.test"],
    contactRoute: "Type the official website yourself.",
    contactUrl: "https://usps.test",
    sourceUrl: "https://usps.test",
    verifiedAt: "2026-11-24",
  };

  it("contact advice: banks lead with the card; unknown orgs get generic advice", () => {
    expect(contactAdvice("chase", { ...verified, key: "chase" }).primary).toBe(BANK_CONTACT_ADVICE);
    expect(contactAdvice("usps", verified)).toEqual({
      primary: verified.contactRoute,
      entry: verified,
    });
    expect(contactAdvice("usps", { ...verified, contactUrl: "TODO_VERIFY" })).toEqual({
      primary: GENERIC_CONTACT_ADVICE,
      entry: null,
    });
    expect(contactAdvice(null, null).primary).toBe(GENERIC_CONTACT_ADVICE);
  });
});

describe("routing", () => {
  it("step 1 is on-device only and the only cloud model steps are 4 and 5", () => {
    expect(routeFor("redFlags").mode).toBe("ONLY_ON_DEVICE");
    expect(routeFor("indicatorCheck").mode).toBe("ONLY_IN_CLOUD");
    expect(routeFor("wording").mode).toBe("PREFER_IN_CLOUD");
    expect(ROUTING_TABLE.filter((s) => s.mode !== null).map((s) => s.id)).toEqual([
      "redFlags",
      "indicatorCheck",
      "wording",
    ]);
    expect(() => routeFor("nope" as StepId)).toThrow();
  });

  it("resolves where a call ran", () => {
    expect(resolveRanOn("PREFER_IN_CLOUD", "ON_DEVICE")).toBe("device");
    expect(resolveRanOn("PREFER_IN_CLOUD", "IN_CLOUD")).toBe("cloud");
    // Values as shipped by the JS SDK (lowercase).
    expect(resolveRanOn("PREFER_IN_CLOUD", "on_device")).toBe("device");
    expect(resolveRanOn("PREFER_ON_DEVICE", "in_cloud")).toBe("cloud");
    expect(resolveRanOn("ONLY_ON_DEVICE", undefined)).toBe("device");
    expect(resolveRanOn("ONLY_IN_CLOUD", undefined)).toBe("cloud");
    expect(() => resolveRanOn("PREFER_ON_DEVICE", undefined)).toThrow();
  });

  it("fails closed if step 1 ever ran in the cloud", () => {
    const rec = {
      step: "redFlags" as const,
      mode: "ONLY_ON_DEVICE" as const,
      latencyMs: 5,
      modelName: "nano",
    };
    expect(() => assertRoutingInvariant({ ...rec, ranOn: "device" })).not.toThrow();
    expect(() => assertRoutingInvariant({ ...rec, ranOn: "cloud" })).toThrow(/Routing violation/);
    expect(badgeFor({ ranOn: "device" })).toBe("Checked on this device");
    expect(badgeFor({ ranOn: "cloud" })).toMatch(/only these details were sent/);
  });
});

describe("prompts", () => {
  it("renders the on-device prompt with hints and a bounded message", () => {
    const p = renderRedFlagsPrompt("x".repeat(MAX_MESSAGE_CHARS + 50), ["Toll fee texts"]);
    expect(p.system).toContain("- Toll fee texts");
    expect(p.system).not.toContain("{{");
    expect(p.user).toContain("x".repeat(MAX_MESSAGE_CHARS));
    expect(p.user).not.toContain("x".repeat(MAX_MESSAGE_CHARS + 1));
    expect(renderRedFlagsPrompt("hi").system).toContain("- (none)");
  });
});

describe("redactForLog", () => {
  it("masks PII but keeps accepted phone numbers", () => {
    const out = redactForLog(
      "Dear M, email m.w@mailbox.test, card 4111 1111 1111 1111, acct 99887766554, born 03/14/1952, zip 62704, code 482913. Call (202) 555-0143.",
    );
    expect(out).toContain("(202) 555-0143");
    expect(out).not.toMatch(/mailbox|4111|99887766554|1952|62704|482913/);
    expect(out).toContain("[email]");
    expect(out).toContain("[card number]");
  });

  it("masks a bare account number that is not in a call context", () => {
    expect(redactForLog("Account 2025550143")).toBe("Account [account number]");
  });
});
