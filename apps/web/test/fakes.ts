// Test doubles. All message content is fictional.
import type { ModelCallRecord, RedFlags } from "@second-look/core";
import type { LanguageModelLike } from "../src/ai/availability";
import type { RecordedResult } from "../src/ai/record";

export const deviceRecord = (latencyMs = 120): ModelCallRecord => ({
  step: "redFlags",
  mode: "ONLY_ON_DEVICE",
  ranOn: "device",
  latencyMs,
  modelName: "fake-nano",
});

export const redFlags = (over: Partial<RedFlags> = {}): RedFlags => ({
  claimedOrganisation: null,
  requestType: "NONE",
  flags: [],
  phones: [],
  links: [],
  riskHint: "LOW",
  ...over,
});

/** A fake on-device red-flags call returning the given outputs in order (last one repeats). */
export function fakeRedFlagsCall(outputs: readonly (string | Error)[]) {
  const calls: string[] = [];
  let i = 0;
  const fn = async (chunk: string): Promise<RecordedResult<string>> => {
    calls.push(chunk);
    const out = outputs[Math.min(i, outputs.length - 1)];
    i += 1;
    if (out instanceof Error) throw out;
    return { value: out ?? "", record: deviceRecord() };
  };
  return { fn, calls };
}

export interface FakeLanguageModel extends LanguageModelLike {
  availabilityCalls: object[];
  createCalls: object[];
  prompts: { input: unknown; options: unknown }[];
}

/** A fake Chrome LanguageModel global. */
export function fakeLanguageModel(opts: {
  availability: string | (() => string);
  progress?: number[];
  createError?: Error;
  promptOutputs?: string[];
}): FakeLanguageModel {
  const prompts: { input: unknown; options: unknown }[] = [];
  let p = 0;
  const lm: FakeLanguageModel = {
    availabilityCalls: [],
    createCalls: [],
    prompts,
    async availability(options?: object) {
      lm.availabilityCalls.push(options ?? {});
      return typeof opts.availability === "function" ? opts.availability() : opts.availability;
    },
    async create(options?: object) {
      lm.createCalls.push(options ?? {});
      const monitor = (options as { monitor?: (m: EventTarget) => void } | undefined)?.monitor;
      if (monitor) {
        const target = new EventTarget();
        monitor(target);
        for (const loaded of opts.progress ?? []) {
          const e = new Event("downloadprogress") as Event & { loaded: number };
          e.loaded = loaded;
          target.dispatchEvent(e);
        }
      }
      if (opts.createError) throw opts.createError;
      return {
        destroy() {},
        async prompt(input: unknown, options?: unknown) {
          prompts.push({ input, options });
          const out = opts.promptOutputs?.[Math.min(p, (opts.promptOutputs?.length ?? 1) - 1)] ?? "{}";
          p += 1;
          return out;
        },
      };
    },
  };
  return lm;
}
