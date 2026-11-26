import { describe, expect, it, vi } from "vitest";
import { DeviceAi, getLanguageModel, toState, type DeviceAiState } from "../src/ai/availability";
import { DEVICE_LANGUAGE_OPTIONS } from "../src/ai/deviceOptions";
import { chipText } from "../src/ui/copy";
import { fakeLanguageModel } from "./fakes";

const kinds = (ai: DeviceAi) => {
  const seen: DeviceAiState[] = [];
  ai.subscribe((s) => seen.push(s));
  return seen;
};

describe("toState", () => {
  it("maps Chrome availability strings", () => {
    expect(toState("available")).toEqual({ kind: "ready" });
    expect(toState("downloadable")).toEqual({ kind: "downloadable" });
    expect(toState("downloading")).toEqual({ kind: "downloading", progress: null });
    expect(toState("unavailable")).toEqual({ kind: "unsupported" });
    expect(toState("something-new")).toEqual({ kind: "unsupported" });
  });
});

describe("DeviceAi", () => {
  it("is unsupported when the browser has no LanguageModel", async () => {
    const ai = new DeviceAi({ languageModel: undefined });
    expect(ai.current.kind).toBe("checking");
    expect((await ai.refresh()).kind).toBe("unsupported");
    expect((await ai.download()).kind).toBe("unsupported");
  });

  it("finds the global LanguageModel only if it looks like the Prompt API", () => {
    vi.stubGlobal("LanguageModel", { notTheApi: true });
    expect(getLanguageModel()).toBeUndefined();
    vi.stubGlobal("LanguageModel", fakeLanguageModel({ availability: "available" }));
    expect(getLanguageModel()).toBeDefined();
  });

  it("asks availability with the same options the model is created with", async () => {
    const lm = fakeLanguageModel({ availability: "available" });
    const ai = new DeviceAi({ languageModel: lm });
    expect((await ai.refresh()).kind).toBe("ready");
    expect(ai.isReady).toBe(true);
    expect(lm.availabilityCalls[0]).toEqual(DEVICE_LANGUAGE_OPTIONS);
  });

  it("treats an availability error as unsupported", async () => {
    const lm = fakeLanguageModel({ availability: "available" });
    lm.availability = async () => {
      throw new Error("boom");
    };
    expect((await new DeviceAi({ languageModel: lm }).refresh()).kind).toBe("unsupported");
  });

  it("downloads on request with progress, then becomes ready", async () => {
    let status = "downloadable";
    const lm = fakeLanguageModel({ availability: () => status, progress: [0, 0.25, 1.4] });
    const ai = new DeviceAi({ languageModel: lm });
    const seen = kinds(ai);
    await ai.refresh();
    expect(ai.current.kind).toBe("downloadable");
    const create = lm.create.bind(lm);
    lm.create = async (o) => {
      const s = await create(o);
      status = "available";
      return s;
    };
    expect((await ai.download()).kind).toBe("ready");
    expect(seen).toContainEqual({ kind: "downloading", progress: 0.25 });
    // Progress is clamped to 0–1.
    expect(seen).toContainEqual({ kind: "downloading", progress: 1 });
    expect(lm.createCalls[0]).toMatchObject(DEVICE_LANGUAGE_OPTIONS);
  });

  it("reports an error if the download fails, and allows retry", async () => {
    const lm = fakeLanguageModel({ availability: "downloadable", createError: new Error("no") });
    const ai = new DeviceAi({ languageModel: lm });
    await ai.refresh();
    expect((await ai.download()).kind).toBe("error");
    expect((await ai.download()).kind).toBe("error");
    expect(lm.createCalls).toHaveLength(2);
  });

  it("does not download when already ready", async () => {
    const lm = fakeLanguageModel({ availability: "available" });
    const ai = new DeviceAi({ languageModel: lm });
    await ai.refresh();
    await ai.download();
    expect(lm.createCalls).toHaveLength(0);
  });

  it("polls while Chrome reports a download already in progress", async () => {
    vi.useFakeTimers();
    let status = "downloading";
    const lm = fakeLanguageModel({ availability: () => status });
    const ai = new DeviceAi({ languageModel: lm, pollMs: 1000 });
    await ai.refresh();
    expect(ai.current).toEqual({ kind: "downloading", progress: null });
    status = "available";
    await vi.advanceTimersByTimeAsync(1000);
    expect(ai.current.kind).toBe("ready");
    ai.dispose();
    vi.useRealTimers();
  });

  it("unsubscribes listeners", async () => {
    const ai = new DeviceAi({ languageModel: fakeLanguageModel({ availability: "available" }) });
    const listener = vi.fn();
    const off = ai.subscribe(listener);
    off();
    await ai.refresh();
    expect(listener).toHaveBeenCalledTimes(1); // only the immediate call on subscribe
  });
});

describe("warm-up (first Ask latency)", () => {
  it("loads the model once when it is available, says 'Getting ready…' meanwhile, keeps the session", async () => {
    const lm = fakeLanguageModel({ availability: "available", promptOutputs: ["OK"] });
    const ai = new DeviceAi({ languageModel: lm });
    const seen: string[] = [];
    ai.subscribe((s) => seen.push(s.kind));
    await ai.refresh();
    let t = 0;
    const warming = ai.warmUp(() => (t += 400));
    expect(ai.current.kind).toBe("warming");
    expect(chipText(ai.current)).toBe("Warming up… (first time only)");
    // Not ready while the model loads: Ask goes online meanwhile (5f), no stall wait.
    expect(ai.isReady).toBe(false);
    expect(ai.isLoading).toBe(true);
    await warming;
    await ai.warmUp(); // second call: no new session
    expect(lm.createCalls).toHaveLength(1);
    expect(lm.prompts).toHaveLength(1);
    expect(ai.isWarm).toBe(true);
    expect(ai.warmUpMs).toBe(400);
    expect(ai.isReady).toBe(true);
    expect(ai.isLoading).toBe(false);
    expect(seen).toEqual(["checking", "ready", "warming", "ready"]);
  });

  it("never warms up (or downloads) when the model isn't available yet", async () => {
    const lm = fakeLanguageModel({ availability: "downloadable" });
    const ai = new DeviceAi({ languageModel: lm });
    await ai.refresh();
    await ai.warmUp();
    expect(lm.createCalls).toHaveLength(0);
    expect(ai.current.kind).toBe("downloadable");
  });

  it("a failed warm-up leaves the device ready", async () => {
    const lm = fakeLanguageModel({ availability: "available", createError: new Error("busy") });
    const ai = new DeviceAi({ languageModel: lm });
    await ai.refresh();
    await ai.warmUp();
    expect(ai.current.kind).toBe("ready");
    expect(ai.isWarm).toBe(false);
  });
});
