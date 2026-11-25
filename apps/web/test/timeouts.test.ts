// 5e: the online fallback gets 20 s per call; recipe writing gets 60 s per attempt and one retry.
import { describe, expect, it } from "vitest";
import {
  askPanel,
  AskProblem,
  ASK_CALL_TIMEOUT_MS,
  ASK_CLOUD_CALL_TIMEOUT_MS,
  type AskCall,
} from "../src/ask/pipeline";
import { learnRecipes, RECIPES_TIMEOUT_MS } from "../src/teach/learn";
import { TeachProblem } from "../src/teach/problems";
import { fakeTeach, madeUpMap } from "./fakes";

const hang: AskCall = () => new Promise<never>(() => undefined);
const after =
  (ms: number, ranOn: "cloud" | "device"): AskCall =>
  () =>
    new Promise((r) =>
      setTimeout(() => r({ text: JSON.stringify({ recipeId: "go" }), ranOn, latencyMs: ms }), ms),
    );
const map = {
  ...madeUpMap(),
  recipes: [
    {
      id: "go",
      goal: "start it",
      params: [],
      options: [],
      steps: [{ action: "press" as const, controlId: "start" }],
    },
  ],
};
const env = (cloudCall: AskCall) => ({
  call: hang,
  cloudCall,
  deviceReady: () => true,
  online: () => true,
  cloudEnabled: async () => true,
  ruleToggles: async () => ({}),
});

describe("online fallback limit", () => {
  it("defaults: 10 s on device, 20 s per online call", () => {
    expect(ASK_CALL_TIMEOUT_MS).toBe(10_000);
    expect(ASK_CLOUD_CALL_TIMEOUT_MS).toBe(20_000);
  });

  it("an online call slower than the device limit still answers", async () => {
    const r = await askPanel(map, "start it", env(after(60, "cloud")), {
      callMs: 20,
      cloudCallMs: 200,
    });
    expect(r.path).toBe("cloud-after-timeout");
    expect(r.answer.steps.map((s) => s.controlId)).toEqual(["start"]);
  });

  it("an online call past its own limit gives 'That took too long'", async () => {
    const err = await askPanel(map, "start it", env(after(150, "cloud")), {
      callMs: 20,
      cloudCallMs: 50,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AskProblem);
    expect((err as AskProblem).kind).toBe("slow");
  });
});

describe("recipe writing limit", () => {
  it("defaults to 60 s per attempt", () => {
    expect(RECIPES_TIMEOUT_MS).toBe(60_000);
  });

  it("a hung call is aborted after the limit and retried once, then fails as a timeout", async () => {
    const teach = fakeTeach();
    const signals: AbortSignal[] = [];
    let calls = 0;
    teach.services.writeRecipes = (_m, _t, opts) => {
      calls++;
      if (opts?.signal) signals.push(opts.signal);
      return new Promise<never>(() => undefined);
    };
    const err = await learnRecipes(teach.services, madeUpMap(), [], { timeoutMs: 20 }).catch(
      (e: unknown) => e,
    );
    expect(calls).toBe(2);
    expect(signals.every((s) => s.aborted)).toBe(true);
    expect(err).toBeInstanceOf(TeachProblem);
    expect((err as TeachProblem).kind).toBe("timeout");
  });

  it("the retry can succeed", async () => {
    const teach = fakeTeach();
    let calls = 0;
    teach.services.writeRecipes = async (m) => {
      calls++;
      if (calls === 1) throw new Error("503");
      return { ...m, recipes: [] };
    };
    const m = await learnRecipes(teach.services, madeUpMap(), [], { timeoutMs: 50 });
    expect(m.recipes).toEqual([]);
    expect(calls).toBe(2);
  });

  it("a paused kill switch is not retried", async () => {
    const teach = fakeTeach({ enabled: false });
    const err = await learnRecipes(teach.services, madeUpMap(), []).catch((e: unknown) => e);
    expect((err as TeachProblem).kind).toBe("paused");
  });
});
