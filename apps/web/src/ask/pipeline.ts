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
) => Promise<{ text: string } & CallRecord>;

export interface AskEnv {
  readonly call: AskCall;
  deviceReady(): boolean;
  online(): boolean;
  cloudEnabled(): Promise<boolean>;
  ruleToggles(): Promise<RuleToggles>;
}

export type AskProblemKind = "needs-ai" | "paused" | "failed";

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
};

export interface AskResult {
  readonly answer: Answer & { parts: string[] };
  readonly records: readonly CallRecord[];
  /** "cloud" if any call ran in the cloud. */
  readonly ranOn: RanOn;
  readonly latencyMs: number;
}

export async function askPanel(map: PanelMap, goal: string, env: AskEnv): Promise<AskResult> {
  const device = env.deviceReady();
  if (!device) {
    if (!env.online()) throw new AskProblem("needs-ai");
    if (!(await env.cloudEnabled())) throw new AskProblem("paused");
  }
  const toggles = device && !env.online() ? {} : await env.ruleToggles().catch(() => ({}));
  const records: CallRecord[] = [];
  let answer: AskResult["answer"];
  try {
    answer = await answerGoal(
      map,
      goal,
      async (system, prompt, schema) => {
        const r = await env.call(system, prompt, schema);
        records.push({ ranOn: r.ranOn, latencyMs: r.latencyMs });
        return r.text;
      },
      toggles,
    );
  } catch (e) {
    throw new AskProblem(!device && !env.online() ? "needs-ai" : "failed", e);
  }
  const ranOn: RanOn = records.some((r) => r.ranOn === "cloud")
    ? "cloud"
    : records.length && records.every((r) => r.ranOn === "device")
      ? "device"
      : device
        ? "device"
        : "unknown";
  return { answer, records, ranOn, latencyMs: records.reduce((n, r) => n + r.latencyMs, 0) };
}
