// 5d: a timed-out on-device Ask must stop the on-device prompt, not leave it running. The SDK
// doesn't pass a request's signal to Chrome's session, so Panel puts it in the on-device options.
import type * as FirebaseAi from "firebase/ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const made: Record<string, unknown>[] = [];
vi.mock("firebase/ai", async (importOriginal) => {
  const real = await importOriginal<typeof FirebaseAi>();
  return {
    ...real,
    getGenerativeModel: (_ai: unknown, params: Record<string, unknown>) => {
      made.push(params);
      return {
        generateContent: async () => ({
          response: { text: () => "{}", inferenceSource: "on_device" },
        }),
      };
    },
  };
});

const { createAskCall } = await import("../src/ask/services");
import type { FirebaseServices } from "../src/firebase/app";

type DeviceParams = {
  onDeviceParams?: {
    createOptions: { signal?: AbortSignal };
    promptOptions: { signal?: AbortSignal };
  };
};
const fb = { ai: {} } as unknown as FirebaseServices;
const w = globalThis as { LanguageModel?: unknown };

describe("on-device abort", () => {
  beforeEach(() => {
    made.length = 0;
    w.LanguageModel = {};
  });
  afterEach(() => {
    delete w.LanguageModel;
  });

  it("passes the Ask's signal to the on-device session and prompt", async () => {
    const abort = new AbortController();
    await createAskCall(fb)("system", "prompt", { type: "object" }, abort.signal);
    const p = made[0] as DeviceParams;
    expect(p.onDeviceParams?.createOptions.signal).toBe(abort.signal);
    expect(p.onDeviceParams?.promptOptions.signal).toBe(abort.signal);
  });

  it("works without a signal", async () => {
    await createAskCall(fb)("system", "prompt", { type: "object" });
    const p = made[0] as DeviceParams;
    expect(p.onDeviceParams?.promptOptions.signal).toBeUndefined();
  });
});
