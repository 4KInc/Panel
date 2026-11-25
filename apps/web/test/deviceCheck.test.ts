// All messages are fictional (555-01xx numbers, .test websites, invented names).
import { describe, expect, it, vi } from "vitest";
import { CHUNK_CHARS, SOFT_LIMIT_CHARS } from "../src/ai/deviceOptions";
import { recordedCall } from "../src/ai/record";
import { callWithReask, InvalidModelOutputError } from "../src/ai/validated";
import { chunkText, mergeRedFlags, runDeviceCheck } from "../src/pipeline/deviceCheck";
import { deviceRecord, fakeRedFlagsCall, redFlags } from "./fakes";

const SCAM =
  "Dear Harold Pemberton, USPS: your parcel is held. Pay $1.99 at https://usps-fee.test/p?u=harold within 24 hours or call (202) 555-0143. Account 99887766554.";

const ready = () => "ready" as const;

describe("chunkText", () => {
  it("keeps short text in one chunk", () => {
    expect(chunkText("hello there")).toEqual(["hello there"]);
    expect(chunkText("   ")).toEqual([]);
  });

  it("splits long text at sentence boundaries within the limit", () => {
    const sentence = "This is a fictional sentence about a parcel. ";
    const text = sentence.repeat(200);
    const chunks = chunkText(text, 500);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(500);
      expect(c.endsWith(".")).toBe(true);
    }
    expect(chunks.join(" ").replace(/\s+/g, " ")).toBe(text.trim());
  });

  it("falls back to a hard cut when there are no breaks", () => {
    expect(chunkText("x".repeat(25), 10)).toEqual(["x".repeat(10), "x".repeat(10), "x".repeat(5)]);
  });
});

describe("mergeRedFlags", () => {
  it("unions flags and keeps the most severe request and risk", () => {
    const merged = mergeRedFlags([
      redFlags({ requestType: "CLICK_LINK", flags: [{ kind: "URGENCY" }], riskHint: "LOW" }),
      redFlags({
        claimedOrganisation: "USPS",
        requestType: "GIFT_CARD",
        flags: [{ kind: "URGENCY" }, { kind: "THREAT" }],
        phones: ["a"],
        riskHint: "HIGH",
      }),
    ]);
    expect(merged).toEqual({
      claimedOrganisation: "USPS",
      requestType: "GIFT_CARD",
      flags: [{ kind: "URGENCY" }, { kind: "THREAT" }],
      phones: ["a"],
      links: [],
      riskHint: "HIGH",
    });
    expect(mergeRedFlags([])).toBeNull();
  });
});

describe("runDeviceCheck — device path", () => {
  it("merges device output with the regex scan under the strict rules", async () => {
    const device = redFlags({
      claimedOrganisation: "USPS Delivery",
      requestType: "PAYMENT",
      flags: [{ kind: "IMPERSONATION" }],
      // Model-only values that the regex did not find must be dropped.
      phones: ["(202) 555-0143", "99887766554"],
      links: ["https://usps-fee.test/p?u=harold", "harold-pemberton.test"],
      riskHint: "HIGH",
    });
    const { fn } = fakeRedFlagsCall([JSON.stringify(device)]);
    const r = await runDeviceCheck(SCAM, "SMS", { deviceState: ready, redFlags: fn });
    expect(r.kind).toBe("device");
    expect(r.degradedReason).toBeNull();
    expect({ ...r.gate.indicators }).toEqual({
      claimedOrganisation: "usps",
      requestType: "PAYMENT",
      flagKinds: ["URGENCY", "IMPERSONATION"],
      phones: ["+12025550143"],
      domains: ["usps-fee.test"],
      channel: "SMS",
    });
    expect(r.records).toHaveLength(1);
    expect(r.checkedChars).toBe(SCAM.length);
  });

  it("drops an organisation that isn't on the allow-list", async () => {
    const { fn } = fakeRedFlagsCall([
      JSON.stringify(redFlags({ claimedOrganisation: "Grandson Tyler" })),
    ]);
    const r = await runDeviceCheck("Grandma it's me, Tyler", "SMS", {
      deviceState: ready,
      redFlags: fn,
    });
    expect(r.gate.indicators.claimedOrganisation).toBeNull();
    expect(r.gate.dropped.map((d) => d.field)).toContain("claimedOrganisation");
  });

  it("re-asks once on invalid output and succeeds", async () => {
    const { fn, calls } = fakeRedFlagsCall(["not json", JSON.stringify(redFlags())]);
    const r = await runDeviceCheck("See you Tuesday.", "SMS", { deviceState: ready, redFlags: fn });
    expect(calls).toHaveLength(2);
    expect(r.kind).toBe("device");
    expect(r.records).toHaveLength(2);
  });

  it("degrades after two invalid outputs, keeping both records", async () => {
    const { fn, calls } = fakeRedFlagsCall(['{"quote":"x"}']);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await runDeviceCheck(SCAM, "SMS", { deviceState: ready, redFlags: fn });
    expect(calls).toHaveLength(2);
    expect(r.kind).toBe("degraded");
    expect(r.degradedReason).toBe("check-failed");
    expect(r.records).toHaveLength(2);
    expect(r.gate.indicators.phones).toEqual(["+12025550143"]);
    expect(warn).toHaveBeenCalled();
  });

  it("degrades when the on-device call throws", async () => {
    const { fn } = fakeRedFlagsCall([new Error("session lost")]);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await runDeviceCheck(SCAM, "SMS", { deviceState: ready, redFlags: fn });
    expect(r.kind).toBe("degraded");
    expect(r.degradedReason).toBe("check-failed");
    expect(r.records).toEqual([]);
  });

  it("chunks long input and checks at most the soft limit on-device", async () => {
    const { fn, calls } = fakeRedFlagsCall([JSON.stringify(redFlags())]);
    const long = "A fictional sentence about a parcel. ".repeat(400) + " Call 202-555-0143.";
    const r = await runDeviceCheck(long, "SMS", { deviceState: ready, redFlags: fn });
    expect(calls.length).toBeGreaterThan(1);
    for (const c of calls) expect(c.length).toBeLessThanOrEqual(CHUNK_CHARS);
    expect(calls.join("").length).toBeLessThanOrEqual(SOFT_LIMIT_CHARS);
    expect(r.checkedChars).toBe(SOFT_LIMIT_CHARS);
    // The regex still scans the whole message.
    expect(r.gate.indicators.phones).toEqual(["+12025550143"]);
  });
});

describe("runDeviceCheck — degraded path (plan D)", () => {
  it.each([
    ["unsupported", "unsupported"],
    ["downloadable", "not-set-up"],
    ["downloading", "not-set-up"],
    ["checking", "not-set-up"],
    ["error", "check-failed"],
  ] as const)("state %s → degraded %s without calling the model", async (state, reason) => {
    const { fn, calls } = fakeRedFlagsCall([JSON.stringify(redFlags())]);
    const r = await runDeviceCheck(SCAM, "SMS", { deviceState: () => state, redFlags: fn });
    expect(calls).toHaveLength(0);
    expect(r.kind).toBe("degraded");
    expect(r.degradedReason).toBe(reason);
    expect(r.checkedChars).toBe(0);
  });

  it("is regex-only when no model is wired at all", async () => {
    const r = await runDeviceCheck(SCAM, "SMS", { deviceState: ready, redFlags: null });
    expect(r.degradedReason).toBe("unsupported");
    expect(r.gate.device).toBeNull();
    expect(r.gate.indicators.domains).toEqual(["usps-fee.test"]);
    expect(r.gate.indicators.claimedOrganisation).toBe("usps");
    expect(r.gate.indicators.flagKinds).toContain("URGENCY");
  });

  it("never puts message text into what would be sent", async () => {
    const r = await runDeviceCheck(SCAM, "SMS", { deviceState: () => "unsupported", redFlags: null });
    const sent = JSON.stringify(r.gate.indicators).toLowerCase();
    for (const fragment of ["harold", "pemberton", "parcel is held", "99887766554", "u=harold", "dear"]) {
      expect(sent).not.toContain(fragment);
    }
  });
});

describe("recordedCall", () => {
  it("records step, mode, where it ran and latency", async () => {
    let t = 1000;
    const r = await recordedCall(
      { step: "redFlags", mode: "ONLY_ON_DEVICE", modelName: "m" },
      async () => {
        t += 250;
        return { value: "ok", inferenceSource: "on_device" };
      },
      () => t,
    );
    expect(r.value).toBe("ok");
    expect(r.record).toEqual({
      step: "redFlags",
      mode: "ONLY_ON_DEVICE",
      ranOn: "device",
      latencyMs: 250,
      modelName: "m",
    });
  });

  it("fails closed if step 1 reports it ran in the cloud", async () => {
    await expect(
      recordedCall({ step: "redFlags", mode: "ONLY_ON_DEVICE", modelName: "m" }, async () => ({
        value: "x",
        inferenceSource: "in_cloud",
      })),
    ).rejects.toThrow(/Routing violation/);
  });
});

describe("callWithReask", () => {
  it("returns on the first valid attempt", async () => {
    const call = vi.fn(async () => ({ value: "1", record: deviceRecord() }));
    const r = await callWithReask(call, (t) => (t === "1" ? 1 : null));
    expect(r).toMatchObject({ value: 1, attempts: 1 });
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("throws InvalidModelOutputError after two invalid attempts", async () => {
    const call = vi.fn(async () => ({ value: "bad", record: deviceRecord() }));
    await expect(callWithReask(call, () => null)).rejects.toBeInstanceOf(InvalidModelOutputError);
    expect(call).toHaveBeenCalledTimes(2);
  });
});
