import { deleteApp, getApps } from "firebase/app";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createModels, modeFor, RED_FLAGS_CONSTRAINT, toResponseConstraint } from "../src/ai/hybrid";
import { _resetFirebaseForTests, bootstrapFirebase, isLocalhost } from "../src/firebase/app";
import { SAMPLES } from "../src/samples/samples";
import { chipText, formatSeconds } from "../src/ui/copy";
import { canSpeak, loadTextSize, saveTextSize, speak, stopSpeaking } from "../src/ui/settings";

afterEach(async () => {
  _resetFirebaseForTests();
  await Promise.all(getApps().map((a) => deleteApp(a)));
  globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN = undefined;
});

describe("hybrid model wiring", () => {
  it("takes each step's mode from the routing table", () => {
    expect(modeFor("redFlags")).toBe("ONLY_ON_DEVICE");
    expect(modeFor("indicatorCheck")).toBe("ONLY_IN_CLOUD");
    expect(modeFor("wording")).toBe("PREFER_IN_CLOUD");
    expect(() => modeFor("privacyGate")).toThrow();
  });

  it("strips schema metadata from the response constraint", () => {
    expect(toResponseConstraint({ $schema: "x", title: "t", type: "object", items: [{ description: "d", type: "string" }] })).toEqual({
      type: "object",
      items: [{ type: "string" }],
    });
    expect(JSON.stringify(RED_FLAGS_CONSTRAINT)).not.toMatch(/\$schema|\$id|"title"|"description"/);
    expect(RED_FLAGS_CONSTRAINT).toMatchObject({ type: "object", additionalProperties: false });
  });

  it("constructs all three models (cloud models exist but are not called in Phase 1)", () => {
    vi.stubGlobal("LanguageModel", undefined);
    const { ai } = bootstrapFirebase({}, "localhost");
    const models = createModels(ai, {
      patternHints: ["Toll-fee texts"],
      cloudModels: { cloudCheck: "test-cloud", wording: "test-wording" },
    });
    expect(models.cloudCheckModel.model).toContain("test-cloud");
    expect(models.cloudCheckModel.tools).toEqual([{ googleSearch: {} }]);
    expect(models.wordingModel.model).toContain("test-wording");
    expect(models.patternHints).toEqual(["Toll-fee texts"]);
  });
});

describe("bootstrapFirebase", () => {
  it("skips App Check calmly when the local debug token is missing", () => {
    const s = bootstrapFirebase({}, "localhost");
    expect(s.appCheck).toBeNull();
    expect(s.appCheckStatus).toBe("missing-debug-token");
    expect(bootstrapFirebase()).toBe(s); // cached
  });

  it("skips App Check calmly when the production site key is missing", () => {
    expect(bootstrapFirebase({}, "second-look-3ed8c.web.app").appCheckStatus).toBe("missing-site-key");
  });

  it("uses the debug token on localhost without contacting the network", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const s = bootstrapFirebase({ VITE_APPCHECK_DEBUG_TOKEN: "test-token-not-real" }, "127.0.0.1");
    expect(s.appCheckStatus).toBe("debug");
    expect(s.appCheck).not.toBeNull();
    expect(globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN).toBe("test-token-not-real");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("recognises localhost", () => {
    expect(isLocalhost("localhost")).toBe(true);
    expect(isLocalhost("[::1]")).toBe(true);
    expect(isLocalhost("example.com")).toBe(false);
  });
});

describe("samples are clearly fictional", () => {
  it("use only 555-01xx numbers and reserved/example websites", () => {
    expect(SAMPLES).toHaveLength(6);
    for (const s of SAMPLES) {
      for (const m of s.text.matchAll(/\d{3}[\s.-]\d{4}\b/g)) expect(m[0]).toMatch(/^555[\s.-]01\d\d$/);
      for (const m of s.text.matchAll(/\b[a-z0-9-]+\.(?:com|test|net|org)\b/gi)) {
        expect(m[0]).toMatch(/\.test$|^example\.com$/i);
      }
    }
    expect(SAMPLES.filter((s) => s.kind === "genuine")).toHaveLength(2);
  });
});

describe("copy and settings", () => {
  it("chip text is plain", () => {
    expect(chipText({ kind: "checking" })).toMatch(/Checking/);
    expect(chipText({ kind: "downloadable" })).toMatch(/not set up/);
    expect(chipText({ kind: "downloading", progress: null })).toBe("Getting on-device AI…");
    expect(chipText({ kind: "error" })).toMatch(/couldn't/);
  });

  it("formats latency", () => {
    expect(formatSeconds(850)).toBe("850 ms");
    expect(formatSeconds(2340)).toBe("2.3 seconds");
  });

  it("text size survives blocked or broken storage", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    } as unknown as Storage;
    expect(loadTextSize(broken)).toBe("standard");
    expect(() => saveTextSize("large", broken)).not.toThrow();
    const store = new Map<string, string>();
    const ok = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    } as unknown as Storage;
    saveTextSize("large", ok);
    expect(loadTextSize(ok)).toBe("large");
    store.set("second-look.textSize", "huge");
    expect(loadTextSize(ok)).toBe("standard");
  });

  it("speech is optional", () => {
    vi.stubGlobal("speechSynthesis", undefined);
    expect(canSpeak()).toBe(false);
    expect(speak("hello")).toBe(false);
    expect(() => stopSpeaking()).not.toThrow();
  });
});
