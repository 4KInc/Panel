// Fictional examples only.
import { describe, expect, it } from "vitest";
import {
  assertIndicators,
  isIndicators,
  runPrivacyGate,
  type Indicators,
} from "../src/privacy/gate";
import { buildCloudCheckRequest, stripTemplateComments } from "../src/privacy/payload";

const MESSAGE =
  "USPS: Hi Dorothy Pemberton, your parcel to 12 Maple Lane is held. Pay $1.99 at https://usps-fee.test/p?u=dorothy or call (202) 555-0143 immediately. Account 99887766554.";

const DEVICE = {
  claimedOrganisation: "USPS Delivery",
  requestType: "PAYMENT",
  flags: [{ kind: "URGENCY" }, { kind: "IMPERSONATION" }],
  phones: ["(202) 555-0143", "99887766554"],
  links: ["https://usps-fee.test/p?u=dorothy", "dorothy-pemberton.test"],
  riskHint: "HIGH",
};

describe("runPrivacyGate", () => {
  it("emits only normalised indicators", () => {
    const { indicators, dropped, device } = runPrivacyGate({
      message: MESSAGE,
      device: DEVICE,
      channel: "SMS",
    });
    expect({ ...indicators }).toEqual({
      claimedOrganisation: "usps",
      requestType: "PAYMENT",
      flagKinds: ["URGENCY", "IMPERSONATION"],
      phones: ["+12025550143"],
      domains: ["usps-fee.test"],
      channel: "SMS",
    });
    expect(device?.riskHint).toBe("HIGH");
    expect(dropped.map((d) => d.field)).toEqual(["phones", "domains"]);
    // Drop notes never repeat the dropped value.
    expect(JSON.stringify(dropped)).not.toMatch(/99887766554|dorothy/i);
  });

  it("returns a frozen, branded object", () => {
    const { indicators } = runPrivacyGate({ message: MESSAGE, device: null, channel: "SMS" });
    expect(Object.isFrozen(indicators)).toBe(true);
    expect(Object.isFrozen(indicators.phones)).toBe(true);
    expect(isIndicators(indicators)).toBe(true);
    expect(isIndicators({ ...indicators })).toBe(false);
  });

  it("falls back to deterministic hints when the device model is unavailable", () => {
    const { indicators, dropped } = runPrivacyGate({
      message: MESSAGE,
      device: null,
      channel: "SMS",
    });
    expect(indicators.claimedOrganisation).toBe("usps");
    expect(indicators.requestType).toBe("PAYMENT");
    expect(indicators.flagKinds).toContain("URGENCY");
    expect(dropped).toEqual([]);
  });

  it("treats malformed device output as unavailable", () => {
    const { device, dropped } = runPrivacyGate({
      message: MESSAGE,
      device: { quote: "Dorothy" },
      channel: "SMS",
    });
    expect(device).toBeNull();
    expect(dropped).toEqual([{ field: "device", reason: expect.any(String) }]);
  });

  it("accepts device output as a JSON string", () => {
    const { device } = runPrivacyGate({
      message: MESSAGE,
      device: JSON.stringify(DEVICE),
      channel: "SMS",
    });
    expect(device?.requestType).toBe("PAYMENT");
  });

  it("drops an unknown organisation name and an unknown channel", () => {
    const { indicators, dropped } = runPrivacyGate({
      message: "hello",
      device: { ...DEVICE, claimedOrganisation: "Grandson Michael", phones: [], links: [] },
      channel: "PIGEON",
    });
    expect(indicators.claimedOrganisation).toBeNull();
    expect(indicators.channel).toBe("OTHER");
    expect(dropped.map((d) => d.field)).toEqual(["claimedOrganisation", "channel"]);
  });

  it("prefers a regex request-type hint over a device NONE", () => {
    const { indicators } = runPrivacyGate({
      message: "Buy Google Play cards and send photos",
      device: { ...DEVICE, requestType: "NONE", phones: [], links: [] },
      channel: "SMS",
    });
    expect(indicators.requestType).toBe("GIFT_CARD");
  });
});

describe("buildCloudCheckRequest", () => {
  it("contains only the indicators and validated official domains", () => {
    const { indicators } = runPrivacyGate({ message: MESSAGE, device: DEVICE, channel: "SMS" });
    const req = buildCloudCheckRequest(indicators, ["USPS.com", "not a domain <script>"]);
    expect(req.prompt).toContain('"+12025550143"');
    expect(req.prompt).toContain('["usps.com"]');
    expect(req.prompt).not.toContain("<script>");
    expect(req.prompt).not.toMatch(/dorothy|pemberton|maple|99887766554/i);
    expect(req.prompt).not.toContain("{{");
    expect(req.prompt).not.toContain("<!--");
    expect(JSON.parse(req.sentJson)).toEqual({ ...indicators });
  });

  it("refuses objects that did not come from the gate", () => {
    const forged = {
      claimedOrganisation: null,
      requestType: "NONE",
      flagKinds: [],
      phones: [],
      domains: [],
      channel: "SMS",
    } as unknown as Indicators;
    expect(() => buildCloudCheckRequest(forged)).toThrow(/privacy gate/);
    expect(() => assertIndicators("message text")).toThrow(TypeError);
  });

  it("strips template comments", () => {
    expect(stripTemplateComments("<!-- a -->\nhello <!-- b --> world")).toBe("hello world");
  });
});

// Compile-time guarantees (checked by `pnpm typecheck`, never executed).
export function _typeLevelChecks(ind: Indicators): void {
  // @ts-expect-error — the cloud client must not accept a raw string.
  buildCloudCheckRequest("Dear Margaret, call me");
  // @ts-expect-error — nor an unbranded object that merely looks like Indicators.
  buildCloudCheckRequest({ ...ind } as Omit<Indicators, never> as Record<string, unknown>);
  // A spread copy keeps the brand at type level; the runtime WeakSet check rejects it (tested above).
  // @ts-expect-error — Indicators are read-only.
  ind.phones.push("+12025550100");
}
