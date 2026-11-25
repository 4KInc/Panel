import { render, screen } from "@testing-library/preact";
import { deleteApp, getApps } from "firebase/app";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeviceAi } from "../src/ai/availability";
import { createModels, DEFAULT_MODELS, promptApiPresent } from "../src/ai/hybrid";
import { recordedCall } from "../src/ai/record";
import {
  assertRoutingInvariant,
  modeFor,
  resolveRanOn,
  RoutingViolationError,
} from "../src/ai/routing";
import { callWithReask, InvalidModelOutputError } from "../src/ai/validated";
import { _resetFirebaseForTests, bootstrapFirebase, isLocalhost } from "../src/firebase/app";
import { App } from "../src/ui/App";
import { answeredWhere, chipText, SAFETY_LINE } from "../src/ui/copy";
import { canSpeak, loadTextSize, saveTextSize, speak, stopSpeaking } from "../src/ui/settings";
import { memoryStore } from "../src/store/panels";
import { fakeAsk, fakeLanguageModel, fakeTeach } from "./fakes";

afterEach(async () => {
  _resetFirebaseForTests();
  await Promise.all(getApps().map((a) => deleteApp(a)));
  globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN = undefined;
});

describe("routing", () => {
  it("routes Teach to the cloud and Ask to the device first", () => {
    expect(modeFor("map")).toBe("ONLY_IN_CLOUD");
    expect(modeFor("recipes")).toBe("ONLY_IN_CLOUD");
    expect(modeFor("ask")).toBe("PREFER_ON_DEVICE");
  });

  it("resolves where a call ran", () => {
    expect(resolveRanOn("PREFER_ON_DEVICE", "on_device")).toBe("device");
    expect(resolveRanOn("PREFER_ON_DEVICE", "in_cloud")).toBe("cloud");
    expect(resolveRanOn("PREFER_ON_DEVICE", undefined)).toBe("unknown");
    expect(resolveRanOn("ONLY_IN_CLOUD", undefined)).toBe("cloud");
    expect(resolveRanOn("ONLY_ON_DEVICE", undefined)).toBe("device");
  });

  it("fails closed when a call ran where its route forbids", () => {
    const r = { step: "ask", latencyMs: 1, modelName: "x" } as const;
    expect(() => assertRoutingInvariant({ ...r, mode: "ONLY_ON_DEVICE", ranOn: "cloud" })).toThrow(
      RoutingViolationError,
    );
    expect(() => assertRoutingInvariant({ ...r, mode: "ONLY_IN_CLOUD", ranOn: "device" })).toThrow(
      RoutingViolationError,
    );
    expect(() =>
      assertRoutingInvariant({ ...r, mode: "PREFER_ON_DEVICE", ranOn: "cloud" }),
    ).not.toThrow();
  });
});

describe("recordedCall and callWithReask", () => {
  const meta = { step: "ask", mode: "PREFER_ON_DEVICE", modelName: "fake" } as const;
  let t = 0;
  const now = () => (t += 50);

  it("times the call and records where it ran", async () => {
    const r = await recordedCall(
      meta,
      async () => ({ value: "ok", inferenceSource: "in_cloud" }),
      now,
    );
    expect(r.record).toMatchObject({ ranOn: "cloud", latencyMs: 50, step: "ask" });
  });

  it("re-asks once with the reason, then succeeds", async () => {
    const reasons: (string | null)[] = [];
    const outputs = ["not json", '{"recipeId":"cook"}'];
    const r = await callWithReask<{ recipeId: string }>(
      (attempt, why) => {
        reasons.push(why);
        return recordedCall(meta, async () => ({ value: outputs[attempt - 1] ?? "" }), now);
      },
      (v) => ((v as { recipeId?: unknown }).recipeId ? null : "missing recipeId"),
    );
    expect(r.attempts).toBe(2);
    expect(r.value.recipeId).toBe("cook");
    expect(reasons).toEqual([null, "not valid JSON"]);
    expect(r.records).toHaveLength(2);
  });

  it("gives up after the second invalid answer", async () => {
    await expect(
      callWithReask(
        () => recordedCall(meta, async () => ({ value: "{}" }), now),
        () => "missing recipeId",
      ),
    ).rejects.toBeInstanceOf(InvalidModelOutputError);
  });
});

describe("hybrid model wiring", () => {
  it("builds the three Panel models; Ask goes online when the Prompt API is missing", () => {
    vi.stubGlobal("LanguageModel", undefined);
    expect(promptApiPresent()).toBe(false);
    const { ai } = bootstrapFirebase({}, "localhost");
    const m = createModels(ai, {
      models: { map: "test-map", recipes: "test-recipes", askCloud: "test-ask" },
    });
    expect(m.mapModel.model).toContain("test-map");
    expect(m.recipesModel.model).toContain("test-recipes");
    expect(m.askModel.model).toContain("test-ask");
    expect(m.askOnDevice).toBe(false);
  });

  it("configures Ask on the device when the Prompt API exists", () => {
    vi.stubGlobal("LanguageModel", fakeLanguageModel({ availability: "available" }));
    const { ai } = bootstrapFirebase({}, "localhost");
    expect(createModels(ai).askOnDevice).toBe(true);
    expect(DEFAULT_MODELS.map).toBe("gemini-3.8-flash");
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
    expect(bootstrapFirebase({}, "example.web.app").appCheckStatus).toBe("missing-site-key");
  });

  it("uses the debug token on localhost without contacting the network", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const s = bootstrapFirebase({ VITE_APPCHECK_DEBUG_TOKEN: "test-token-not-real" }, "127.0.0.1");
    expect(s.appCheckStatus).toBe("debug");
    expect(globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN).toBe("test-token-not-real");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("recognises localhost", () => {
    expect(isLocalhost("localhost")).toBe(true);
    expect(isLocalhost("[::1]")).toBe(true);
    expect(isLocalhost("example.com")).toBe(false);
  });
});

describe("copy, settings and shell", () => {
  it("says where an answer came from, and always has the safety line", () => {
    expect(answeredWhere("cloud")).toBe("Answered online");
    expect(answeredWhere("device")).toBe("Answered on this device");
    expect(SAFETY_LINE).toBe("Check the display before pressing Start.");
  });

  it("chip text covers every state", () => {
    for (const s of [
      { kind: "checking" },
      { kind: "ready" },
      { kind: "warming" },
      { kind: "downloadable" },
      { kind: "downloading", progress: null },
      { kind: "downloading", progress: 0.5 },
      { kind: "error" },
      { kind: "unsupported" },
    ] as const)
      expect(chipText(s).length).toBeGreaterThan(5);
  });

  it("stores text size and degrades when storage is blocked", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    } as unknown as Storage;
    expect(loadTextSize(storage)).toBe("standard");
    saveTextSize("largest", storage);
    expect(loadTextSize(storage)).toBe("largest");
    const blocked = {
      getItem: () => {
        throw new Error("x");
      },
      setItem: () => {
        throw new Error("x");
      },
    } as unknown as Storage;
    expect(loadTextSize(blocked)).toBe("standard");
    expect(() => saveTextSize("large", blocked)).not.toThrow();
  });

  it("speaks with local voices only when available", () => {
    vi.stubGlobal("speechSynthesis", undefined);
    expect(canSpeak()).toBe(false);
    expect(speak("hi")).toBe(false);
    const remote = { name: "Online voice", lang: "en-US", localService: false, default: true };
    const local = { name: "Device voice", lang: "en-US", localService: true, default: false };
    let voices = [remote];
    const synth = { cancel: vi.fn(), speak: vi.fn(), getVoices: () => voices };
    vi.stubGlobal("speechSynthesis", synth);
    vi.stubGlobal(
      "SpeechSynthesisUtterance",
      class {
        voice: unknown = null;
        constructor(readonly text: string) {}
      },
    );
    expect(canSpeak()).toBe(true);
    expect(speak("hi")).toBe(false); // only a remote voice: stay silent
    expect(synth.speak).not.toHaveBeenCalled();
    voices = [remote, local];
    expect(speak("hi")).toBe(true);
    expect((synth.speak.mock.calls[0]?.[0] as { voice: unknown }).voice).toBe(local);
    stopSpeaking();
    expect(synth.cancel).toHaveBeenCalled();
  });

  it("renders the shell with the status chip", async () => {
    render(
      <App
        deps={{
          deviceAi: new DeviceAi({ languageModel: undefined }),
          store: memoryStore(),
          teach: fakeTeach(),
          ask: fakeAsk(),
        }}
      />,
    );
    expect(screen.getByRole("heading", { name: "Panel" })).toBeTruthy();
    expect(await screen.findByText("This computer can't run on-device AI")).toBeTruthy();
  });
});

describe("build env", () => {
  it("passes only the debug token (dev builds) and the site key", async () => {
    const { BUILD_ENV } = await import("../src/firebase/app");
    expect(Object.keys(BUILD_ENV).sort()).toEqual([
      "VITE_APPCHECK_DEBUG_TOKEN",
      "VITE_RECAPTCHA_SITE_KEY",
    ]);
  });
});
