// Test doubles.
import type { LanguageModelLike } from "../src/ai/availability";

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
          const out =
            opts.promptOutputs?.[Math.min(p, (opts.promptOutputs?.length ?? 1) - 1)] ?? "{}";
          p += 1;
          return out;
        },
      };
    },
  };
  return lm;
}
