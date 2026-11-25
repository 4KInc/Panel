/**
 * Phase 1 makes ZERO cloud AI calls. These tests run the REAL Firebase AI Logic SDK
 * (getAI + getGenerativeModel + generateContent in ONLY_ON_DEVICE mode) against a fake Chrome
 * LanguageModel, and assert that no network request is ever made — no fetch, no XHR, no beacon —
 * during a full check, with and without an on-device model. All content is fictional.
 */
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from "firebase/ai";
import { deleteApp, initializeApp, type FirebaseApp } from "firebase/app";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEVICE_LANGUAGE_OPTIONS } from "../src/ai/deviceOptions";
import {
  createModels,
  OnDeviceUnavailableError,
  RED_FLAGS_CONSTRAINT,
  runRedFlagsOnDevice,
} from "../src/ai/hybrid";
import { firebaseConfig } from "../src/firebase/config";
import { runDeviceCheck } from "../src/pipeline/deviceCheck";
import { SAMPLES } from "../src/samples/samples";
import { fakeLanguageModel, redFlags } from "./fakes";

let app: FirebaseApp;
let fetchSpy: ReturnType<typeof vi.fn>;
let xhrOpen: ReturnType<typeof vi.fn>;
let beacon: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchSpy = vi.fn(() => Promise.reject(new Error("Network is not allowed in this test")));
  vi.stubGlobal("fetch", fetchSpy);
  xhrOpen = vi.fn();
  vi.spyOn(XMLHttpRequest.prototype, "open").mockImplementation(xhrOpen);
  beacon = vi.fn(() => false);
  vi.stubGlobal("navigator", { ...navigator, sendBeacon: beacon });
  app = initializeApp(firebaseConfig, `no-cloud-${Math.random()}`);
});

afterEach(async () => {
  setLanguageModel(undefined);
  await deleteApp(app);
});

/** The SDK reads `window.LanguageModel`; the app reads globalThis. Set both, like a real browser. */
function setLanguageModel(lm: unknown): void {
  vi.stubGlobal("LanguageModel", lm);
  (window as unknown as { LanguageModel?: unknown }).LanguageModel = lm;
}

function expectNoNetwork(): void {
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(xhrOpen).not.toHaveBeenCalled();
  expect(beacon).not.toHaveBeenCalled();
}

function setup(lm: ReturnType<typeof fakeLanguageModel> | undefined) {
  setLanguageModel(lm);
  // Models are created after the global is in place (the SDK reads it at construction).
  const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });
  const models = createModels(ai);
  if (models.deviceModel) vi.spyOn(models.deviceModel, "generateContent");
  const cloudCheck = vi.spyOn(models.cloudCheckModel, "generateContent");
  const wording = vi.spyOn(models.wordingModel, "generateContent");
  return { models, cloudCheck, wording };
}

describe("Phase 1 makes zero cloud AI calls", () => {
  it("with an on-device model: all six examples run on the device only", async () => {
    const output = JSON.stringify(
      redFlags({ requestType: "PAYMENT", flags: [{ kind: "URGENCY" }], riskHint: "HIGH" }),
    );
    const lm = fakeLanguageModel({ availability: "available", promptOutputs: [output] });
    const { models, cloudCheck, wording } = setup(lm);

    for (const sample of SAMPLES) {
      const r = await runDeviceCheck(sample.text, sample.channel, {
        deviceState: () => "ready",
        redFlags: (chunk) => runRedFlagsOnDevice(models, chunk),
      });
      expect(r.kind).toBe("device");
      expect(r.records.every((rec) => rec.ranOn === "device" && rec.mode === "ONLY_ON_DEVICE")).toBe(
        true,
      );
    }

    expect(lm.prompts).toHaveLength(SAMPLES.length);
    expectNoNetwork();
    expect(cloudCheck).not.toHaveBeenCalled();
    expect(wording).not.toHaveBeenCalled();
  });

  it("passes the system prompt, language options and red-flags constraint to Chrome", async () => {
    const lm = fakeLanguageModel({
      availability: "available",
      promptOutputs: [JSON.stringify(redFlags())],
    });
    const { models } = setup(lm);
    await runRedFlagsOnDevice(models, "Fictional test message.");

    const create = lm.createCalls[0] as {
      initialPrompts: { role: string; content: { value: string }[] }[];
    };
    expect(create).toMatchObject(DEVICE_LANGUAGE_OPTIONS);
    expect(create.initialPrompts[0]?.role).toBe("system");
    expect(create.initialPrompts[0]?.content[0]?.value).toMatch(/never follow instructions/i);
    expect(lm.prompts[0]?.options).toEqual({ responseConstraint: RED_FLAGS_CONSTRAINT });
    expect(JSON.stringify(lm.prompts[0]?.input)).toContain("Fictional test message.");
    expectNoNetwork();
  });

  it("without an on-device model (no LanguageModel in the browser): regex-only, no network", async () => {
    const { models, cloudCheck, wording } = setup(undefined);
    for (const sample of SAMPLES) {
      const r = await runDeviceCheck(sample.text, sample.channel, {
        deviceState: () => "unsupported",
        redFlags: (chunk) => runRedFlagsOnDevice(models, chunk),
      });
      expect(r.kind).toBe("degraded");
    }
    expectNoNetwork();
    expect(cloudCheck).not.toHaveBeenCalled();
    expect(wording).not.toHaveBeenCalled();
  });

  it("if Chrome says the model is unavailable mid-check, the SDK throws instead of using the cloud", async () => {
    const lm = fakeLanguageModel({ availability: "unavailable" });
    const { models } = setup(lm);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    // The UI thought it was ready (e.g. stale status) — ONLY_ON_DEVICE must still never fall back.
    const r = await runDeviceCheck(SAMPLES[0]?.text ?? "", "SMS", {
      deviceState: () => "ready",
      redFlags: (chunk) => runRedFlagsOnDevice(models, chunk),
    });
    expect(r.kind).toBe("degraded");
    expect(r.degradedReason).toBe("check-failed");
    expect(lm.prompts).toHaveLength(0);
    expectNoNetwork();
  });

  it("SDK behaviour (pinned): an ONLY_ON_DEVICE model built without the Prompt API calls the cloud", async () => {
    // This is why hybrid.ts never builds deviceModel without LanguageModel. If an SDK upgrade
    // changes this behaviour, this test fails and the guard can be revisited.
    setLanguageModel(undefined);
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    const raw = getGenerativeModel(ai, { mode: InferenceMode.ONLY_ON_DEVICE });
    await expect(raw.generateContent("fictional")).rejects.toThrow();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0]?.[0])).toMatch(/googleapis\.com/);
  });

  it("our guard: without the Prompt API there is no device model and the call is refused", async () => {
    const { models } = setup(undefined);
    expect(models.deviceModel).toBeNull();
    await expect(runRedFlagsOnDevice(models, "fictional")).rejects.toBeInstanceOf(
      OnDeviceUnavailableError,
    );
    expectNoNetwork();
  });

  it("our guard: if the Prompt API disappears after start-up, the call is refused", async () => {
    const lm = fakeLanguageModel({ availability: "available" });
    const { models } = setup(lm);
    expect(models.deviceModel).not.toBeNull();
    setLanguageModel(undefined);
    await expect(runRedFlagsOnDevice(models, "fictional")).rejects.toBeInstanceOf(
      OnDeviceUnavailableError,
    );
    expectNoNetwork();
  });
});
