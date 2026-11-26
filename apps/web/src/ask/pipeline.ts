/**
 * Ask: panel-core's answerGoal (split → match-and-fill → expand / compose fallback → rules R0–R8 →
 * id validation) over one model-call function. Where it may run:
 *   on-device AI ready         → on the device (works offline; the kill switch doesn't apply)
 *   on-device call hangs       → that answer is thrown away; online (and the kill switch on): the
 *                                same goal is answered in the cloud, labelled "Answered online";
 *                                offline: one more try on a fresh on-device session, then
 *                                "That took too long"
 *   on-device AI still loading → wait up to 3 s for it ("Getting ready…"), then as above
 *   no on-device AI, online    → in the cloud, behind the kill switch, labelled "Answered online"
 *   no on-device AI, offline   → a calm note, no guess
 */
import { answerGoal, type Answer, type PanelMap, type RuleToggles } from "@panel/core";
import type { RanOn } from "../ai/routing";

export interface CallRecord {
  readonly ranOn: RanOn;
  readonly latencyMs: number;
}

/** One JSON model call (system, prompt, schema) → text, with where it ran and how long it took. */
export type AskCall = (
  system: string,
  prompt: string,
  schema: object,
  signal?: AbortSignal,
) => Promise<{ text: string } & CallRecord>;

/** A hung generation must never leave a spinner: a limit per call and per answer attempt. */
export const ASK_CALL_TIMEOUT_MS = 10_000;
export const ASK_TOTAL_TIMEOUT_MS = 25_000;
/** Online answers (the stall fallback, or no on-device AI) get longer: a cloud call can take 10–20 s. */
export const ASK_CLOUD_CALL_TIMEOUT_MS = 20_000;
export const ASK_CLOUD_TOTAL_TIMEOUT_MS = 45_000;
/** On-device AI that is loading (not missing) gets this long to become ready before going online. */
export const DEVICE_READY_WAIT_MS = 3_000;

class AskTimeout extends Error {
  constructor() {
    super("ask timed out");
    this.name = "AskTimeout";
  }
}

/** Which path produced the answer (kept with the result and logged). */
export type AskPath = "device" | "cloud" | "cloud-after-timeout" | "device-retry";

export interface AskEnv {
  readonly call: AskCall;
  /**
   * The same Ask in the cloud (PREFER_IN_CLOUD), used only when an on-device call hangs. It is sent
   * the goal text and the saved map as text (names, kinds, recipes); never the photo.
   */
  readonly cloudCall?: AskCall;
  /** The person's "Only answer on this device" setting: no cloud at all, ever. */
  deviceOnly?(): boolean;
  deviceReady(): boolean;
  /** On-device AI is still loading (not ready yet, but on its way). */
  deviceLoading?(): boolean;
  online(): boolean;
  cloudEnabled(): Promise<boolean>;
  ruleToggles(): Promise<RuleToggles>;
}

export type AskProblemKind = "needs-ai" | "paused" | "failed" | "slow" | "device-only" | "warming";

export class AskProblem extends Error {
  constructor(
    readonly kind: AskProblemKind,
    cause?: unknown,
  ) {
    super(kind, cause === undefined ? undefined : { cause });
    this.name = "AskProblem";
  }
}

export const ASK_PROBLEM_COPY: Readonly<Record<AskProblemKind, string>> = {
  "needs-ai":
    "Panel needs on-device AI or an internet connection to answer. Your saved panel is safe.",
  paused:
    "Answering online is paused right now. Your saved panel is safe. Set up on-device AI to keep asking.",
  failed: "I couldn't work that out just now. Your saved panel is safe. Please try again.",
  slow: "That took too long. Try again. Your saved panel is safe.",
  "device-only":
    "On-device AI isn't ready, and Panel is set to answer only on this device. Your saved panel is safe. Turn that setting off to answer online.",
  warming:
    "On-device AI is still loading, and Panel is set to answer only on this device. Ask again when it says Ready on this device. Your saved panel is safe.",
};

export interface AskResult {
  readonly answer: Answer & { parts: string[] };
  readonly records: readonly CallRecord[];
  /** "cloud" if any call ran in the cloud. */
  readonly ranOn: RanOn;
  /** Includes time spent on a call that hung before the fallback answered. */
  readonly latencyMs: number;
  readonly path: AskPath;
}

export async function askPanel(
  map: PanelMap,
  goal: string,
  env: AskEnv,
  limits: {
    callMs?: number;
    totalMs?: number;
    cloudCallMs?: number;
    cloudTotalMs?: number;
    /** How long to wait for loading on-device AI (default 3 s). */
    readyWaitMs?: number;
    /** Called with true when Ask starts waiting for on-device AI ("Getting ready…"), false after. */
    onWaiting?: (waiting: boolean) => void;
    now?: () => number;
  } = {},
): Promise<AskResult> {
  const now = limits.now ?? (() => performance.now());
  let device = env.deviceReady();
  // Loading (checking, downloading, warming), not missing: a short wait usually lands on the device.
  if (!device && env.deviceLoading?.()) {
    const until = now() + (limits.readyWaitMs ?? DEVICE_READY_WAIT_MS);
    limits.onWaiting?.(true);
    while (!device && now() < until) {
      await new Promise((r) => setTimeout(r, 100));
      device = env.deviceReady();
    }
    limits.onWaiting?.(false);
  }
  const deviceOnly = env.deviceOnly?.() ?? false;
  if (!device && deviceOnly)
    throw new AskProblem(env.deviceLoading?.() ? "warming" : "device-only");
  if (!device) {
    if (!env.online()) throw new AskProblem("needs-ai");
    if (!(await env.cloudEnabled())) throw new AskProblem("paused");
  }
  const toggles = device && !env.online() ? {} : await env.ruleToggles().catch(() => ({}));
  const records: CallRecord[] = [];

  /**
   * One whole answer over one call function. Every call is aborted (and recorded) when it runs
   * past the per-call or per-attempt limit; then the attempt throws AskTimeout, even if
   * answerGoal would have carried on without that call.
   */
  async function attempt(call: AskCall, ranOn: RanOn): Promise<AskResult["answer"]> {
    const online = ranOn === "cloud" || !device;
    const callMs = online
      ? (limits.cloudCallMs ?? ASK_CLOUD_CALL_TIMEOUT_MS)
      : (limits.callMs ?? ASK_CALL_TIMEOUT_MS);
    const deadline =
      now() +
      (online
        ? (limits.cloudTotalMs ?? ASK_CLOUD_TOTAL_TIMEOUT_MS)
        : (limits.totalMs ?? ASK_TOTAL_TIMEOUT_MS));
    let timedOut = false;
    const once = async (system: string, prompt: string, schema: object): Promise<string> => {
      const left = Math.min(callMs, deadline - now());
      if (left <= 0) {
        timedOut = true;
        throw new AskTimeout();
      }
      const abort = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const started = now();
      try {
        const r = await Promise.race([
          call(system, prompt, schema, abort.signal),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              timedOut = true;
              abort.abort();
              reject(new AskTimeout());
            }, left);
          }),
        ]);
        records.push({ ranOn: r.ranOn, latencyMs: r.latencyMs });
        return r.text;
      } catch (e) {
        if (e instanceof AskTimeout) records.push({ ranOn, latencyMs: now() - started });
        throw e;
      } finally {
        clearTimeout(timer);
      }
    };
    let answer: AskResult["answer"];
    try {
      answer = await answerGoal(map, goal, once, toggles);
    } catch (e) {
      if (timedOut) throw new AskTimeout();
      throw e;
    }
    if (timedOut) throw new AskTimeout();
    return answer;
  }

  let answer: AskResult["answer"];
  let path: AskPath = device ? "device" : "cloud";
  try {
    try {
      // Not ready (loading, downloadable or unsupported): straight to the online call, labelled,
      // instead of waiting out a stall on a model that isn't loaded.
      answer = device
        ? await attempt(env.call, "device")
        : await attempt(env.cloudCall ?? env.call, env.cloudCall ? "cloud" : "unknown");
    } catch (e) {
      if (!(e instanceof AskTimeout)) throw e;
      // The hung session is thrown away (aborted); the next attempt builds a fresh one.
      const cloud =
        device &&
        !deviceOnly &&
        env.cloudCall !== undefined &&
        env.online() &&
        (await env.cloudEnabled().catch(() => false));
      if (cloud && env.cloudCall) {
        path = "cloud-after-timeout";
        answer = await attempt(env.cloudCall, "cloud");
      } else {
        path = "device-retry";
        answer = await attempt(env.call, device ? "device" : "unknown");
      }
    }
  } catch (e) {
    throw new AskProblem(
      e instanceof AskTimeout ? "slow" : !device && !env.online() ? "needs-ai" : "failed",
      e,
    );
  }
  // Every result carries its path; a fallback (after a hung call) is also logged.
  if (path === "cloud-after-timeout" || path === "device-retry")
    console.warn(`[Panel] Ask: a call hung; answered via ${path}`);
  const ranOn: RanOn = records.some((r) => r.ranOn === "cloud")
    ? "cloud"
    : records.length && records.every((r) => r.ranOn === "device")
      ? "device"
      : device
        ? "device"
        : "unknown";
  return {
    answer,
    records,
    ranOn,
    path,
    latencyMs: Math.round(records.reduce((n, r) => n + r.latencyMs, 0)),
  };
}
