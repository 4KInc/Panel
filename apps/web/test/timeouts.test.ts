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
    expect(calls).toBe(6); // 3 parts, each tried twice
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
    expect(calls).toBe(4); // one part failed once and was retried
  });

  it("after a timeout, the retry gets a fresh signal and runs to the end", async () => {
    // Like fetch: the call rejects with AbortError once its signal is aborted. The first attempt
    // of each part hangs until its limit; each retry must start with a live signal and finish.
    const teach = fakeTeach();
    const seen: { attempt: number; abortedAtStart: boolean; signal: AbortSignal }[] = [];
    const tries = new Map<string, number>();
    teach.services.writeRecipes = (m, _t, opts) => {
      const signal = opts?.signal;
      if (!signal) throw new Error("no signal");
      const part = opts?.part?.id ?? "none";
      const attempt = (tries.get(part) ?? 0) + 1;
      tries.set(part, attempt);
      seen.push({ attempt, abortedAtStart: signal.aborted, signal });
      return new Promise((resolve, reject) => {
        const onAbort = () => reject(new DOMException("signal is aborted", "AbortError"));
        if (signal.aborted) return onAbort();
        signal.addEventListener("abort", onAbort);
        // Attempt 1 never answers; the retry answers after 10 ms (well inside its 40 ms).
        if (attempt === 2)
          setTimeout(
            () =>
              resolve({
                ...m,
                recipes: [
                  {
                    id: `r_${part}`,
                    goal: part,
                    params: [],
                    options: [],
                    steps: [{ action: "press" as const, controlId: "start" }],
                  },
                ],
              }),
            10,
          );
      });
    };
    const m = await learnRecipes(teach.services, madeUpMap(), [], { timeoutMs: 40 });
    const retries = seen.filter((x) => x.attempt === 2);
    expect(retries).toHaveLength(3);
    expect(retries.every((x) => !x.abortedAtStart)).toBe(true);
    expect(retries.every((x) => !x.signal.aborted)).toBe(true); // never cancelled after finishing
    const firsts = seen.filter((x) => x.attempt === 1).map((x) => x.signal);
    expect(retries.some((x) => firsts.includes(x.signal))).toBe(false);
    expect(m.recipes.map((r) => r.id).sort()).toEqual(["r_extras", "r_programs", "r_settings"]);
  });

  it("3 parts in parallel: one slow part doesn't block the others' recipes", async () => {
    const teach = fakeTeach();
    const parts: string[] = [];
    const recipe = (id: string) => ({
      id,
      goal: id.replace(/_/g, " "),
      params: [],
      options: [],
      steps: [{ action: "press" as const, controlId: "start" }],
    });
    teach.services.writeRecipes = async (m, _t, opts) => {
      const p = opts?.part?.id ?? "none";
      parts.push(p);
      if (p === "extras") return new Promise<never>(() => undefined); // hangs every time
      return { ...m, recipes: [recipe(`${p}_task`), recipe("start_it")] };
    };
    const t = performance.now();
    const m = await learnRecipes(teach.services, madeUpMap(), [], { timeoutMs: 30 });
    expect(performance.now() - t).toBeLessThan(1000);
    expect(parts.sort()).toEqual(["extras", "extras", "programs", "settings"]);
    expect(m.recipes.map((r) => r.id)).toEqual(["programs_task", "start_it", "settings_task"]);
  });

  it("each part is handed over as it lands, before a slow part times out", async () => {
    const teach = fakeTeach();
    const recipe = (id: string) => ({
      id,
      goal: id,
      params: [],
      options: [],
      steps: [{ action: "press" as const, controlId: "start" }],
    });
    teach.services.writeRecipes = async (m, _t, opts) => {
      const p = opts?.part?.id ?? "none";
      if (p === "extras") return new Promise<never>(() => undefined);
      if (p === "settings") await new Promise((r) => setTimeout(r, 5));
      return { ...m, recipes: [recipe(p)] };
    };
    const seen: { at: number; ids: string[] }[] = [];
    const t = performance.now();
    await learnRecipes(teach.services, madeUpMap(), [], {
      timeoutMs: 200,
      onPart: (m) => seen.push({ at: performance.now() - t, ids: m.recipes.map((r) => r.id) }),
    });
    expect(seen.map((s) => s.ids)).toEqual([["programs"], ["programs", "settings"]]);
    expect(seen.every((s) => s.at < 150)).toBe(true); // well before the hung part's 2 × 200 ms
  });

  it("a paused kill switch is not retried", async () => {
    const teach = fakeTeach({ enabled: false });
    const err = await learnRecipes(teach.services, madeUpMap(), []).catch((e: unknown) => e);
    expect((err as TeachProblem).kind).toBe("paused");
  });
});
