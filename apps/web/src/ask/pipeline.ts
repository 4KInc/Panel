/**
 * Ask: panel-core's answerGoal (split → match-and-fill → expand / compose fallback → rules R0–R8 →
 * id validation) over one model-call function. Where it may run:
 *   on-device AI ready         → on the device (works offline; the kill switch doesn't apply)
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

/** A hung on-device generation must never leave a spinner: per call, and for the whole answer. */
export const ASK_CALL_TIMEOUT_MS = 15_000;
export const ASK_TOTAL_TIMEOUT_MS = 30_000;

class AskTimeout extends Error {
  constructor() {
    super("ask timed out");
    this.name = "AskTimeout";
  }
}

export interface AskEnv {
  readonly call: AskCall;
  deviceReady(): boolean;
  online(): boolean;
  cloudEnabled(): Promise<boolean>;
  ruleToggles(): Promise<RuleToggles>;
}

export type AskProblemKind = "needs-ai" | "paused" | "failed" | "slow";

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
  slow: "That took too long, so I stopped. Your saved panel is safe. Please try again.",
};

export interface AskResult {
  readonly answer: Answer & { parts: string[] };
  readonly records: readonly CallRecord[];
  /** "cloud" if any call ran in the cloud. */
  readonly ranOn: RanOn;
  readonly latencyMs: number;
}

export async function askPanel(
  map: PanelMap,
  goal: string,
  env: AskEnv,
  limits: { callMs?: number; totalMs?: number; now?: () => number } = {},
): Promise<AskResult> {
  const now = limits.now ?? (() => performance.now());
  const deadline = now() + (limits.totalMs ?? ASK_TOTAL_TIMEOUT_MS);
  let timedOut = false;
  const device = env.deviceReady();
  if (!device) {
    if (!env.online()) throw new AskProblem("needs-ai");
    if (!(await env.cloudEnabled())) throw new AskProblem("paused");
  }
  const toggles = device && !env.online() ? {} : await env.ruleToggles().catch(() => ({}));
  const records: CallRecord[] = [];

  /** One model call, aborted (and recorded) if it runs past the per-call or total limit. */
  async function once(system: string, prompt: string, schema: object): Promise<string> {
    const left = Math.min(limits.callMs ?? ASK_CALL_TIMEOUT_MS, deadline - now());
    if (left <= 0) {
      timedOut = true;
      throw new AskTimeout();
    }
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = now();
    try {
      const r = await Promise.race([
        env.call(system, prompt, schema, abort.signal),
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
      if (e instanceof AskTimeout)
        records.push({ ranOn: device ? "device" : "unknown", latencyMs: now() - started });
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  let answer: AskResult["answer"];
  try {
    answer = await answerGoal(
      map,
      goal,
      async (system, prompt, schema) => {
        // A timed-out call is tried once more while the answer's time budget lasts.
        for (let attempt = 1; ; attempt++) {
          try {
            return await once(system, prompt, schema);
          } catch (e) {
            if (!(e instanceof AskTimeout) || attempt >= 2 || deadline - now() <= 0) throw e;
          }
        }
      },
      toggles,
    );
  } catch (e) {
    throw new AskProblem(timedOut ? "slow" : !device && !env.online() ? "needs-ai" : "failed", e);
  }
  // A call that timed out was re-asked or fell through to an answer; if nothing is left to show,
  // say it was slow rather than "can't do that".
  if (timedOut && answer.steps.length === 0) throw new AskProblem("slow");
  const ranOn: RanOn = records.some((r) => r.ranOn === "cloud")
    ? "cloud"
    : records.length && records.every((r) => r.ranOn === "device")
      ? "device"
      : device
        ? "device"
        : "unknown";
  return { answer, records, ranOn, latencyMs: records.reduce((n, r) => n + r.latencyMs, 0) };
}
