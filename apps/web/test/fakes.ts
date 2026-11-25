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

// ---------- Teach fakes (no live calls) ----------
import type { Control, PanelMap } from "@panel/core";
import type { TeachServices } from "../src/teach/learn";
import type { TeachDeps } from "../src/ui/Teach";

export function ctl(id: string, label: string, extra: Partial<Control> = {}): Control {
  return {
    id,
    label,
    kind: "button",
    group: "other",
    function: label.toLowerCase(),
    box: { x: 0.1, y: 0.1, w: 0.1, h: 0.1 },
    pressMode: "press",
    holdSeconds: null,
    holdFunction: null,
    options: [],
    isIconOnly: false,
    confidence: 0.9,
    mergedOrUncertain: false,
    ...extra,
  };
}

/** A made-up microwave-like panel: one icon-only control and one mode button without options. */
export function madeUpMap(): PanelMap {
  return {
    appliance: "microwave",
    display: { currentValue: null, unit: null },
    controls: [
      ctl("start", "Start", { group: "start", function: "start cooking" }),
      ctl("stop", "Stop", { group: "cancel", function: "stop or clear" }),
      ctl("light", "[bulb icon]", {
        isIconOnly: true,
        function: "turn the light on",
        holdFunction: "lock the keypad",
      }),
      ctl("mode", "Mode", { group: "mode", function: "select cooking mode" }),
      ctl("clean", "Clean", { function: "shows the panel is clean" }),
    ],
    recipes: [],
  };
}

export interface FakeTeach extends TeachDeps {
  readonly calls: { map: number; recipes: number; tasks: (readonly string[])[] };
}

export function fakeTeach(
  opts: {
    enabled?: boolean;
    appCheck?: boolean;
    map?: PanelMap | (() => Promise<PanelMap>);
    recipes?: (m: PanelMap) => Promise<PanelMap>;
  } = {},
): FakeTeach {
  const calls = { map: 0, recipes: 0, tasks: [] as (readonly string[])[] };
  const services: TeachServices = {
    cloudEnabled: async () => opts.enabled ?? true,
    appCheckReady: () => opts.appCheck ?? true,
    mapPhoto: async () => {
      calls.map++;
      const m = opts.map ?? madeUpMap();
      return typeof m === "function" ? m() : m;
    },
    writeRecipes: async (m, tasks) => {
      calls.recipes++;
      calls.tasks.push(tasks);
      return opts.recipes ? opts.recipes(m) : { ...m, recipes: [] };
    },
  };
  return {
    services,
    prepare: async (file) => ({ blob: file, base64: "", width: 100, height: 100 }),
    timeoutMs: 50,
    calls,
  };
}

// ---------- Ask fakes (no live calls) ----------
import type { AskEnv } from "../src/ask/pipeline";
import type { AskDeps } from "../src/ui/Ask";
import type { RanOn } from "../src/ai/routing";

export interface FakeAsk extends AskDeps {
  readonly prompts: string[];
}

/** Model answers are JSON objects (or raw strings), served in order. */
export function fakeAsk(
  opts: {
    answers?: unknown[];
    device?: boolean;
    online?: boolean;
    cloud?: boolean;
    ranOn?: RanOn;
    canListen?: boolean;
  } = {},
): FakeAsk {
  const answers = [...(opts.answers ?? [])];
  const prompts: string[] = [];
  const device = opts.device ?? true;
  const env: AskEnv = {
    call: async (_s, prompt) => {
      prompts.push(prompt);
      const a = answers.shift();
      if (a === undefined) throw new Error("no more fake answers");
      return {
        text: typeof a === "string" ? a : JSON.stringify(a),
        ranOn: opts.ranOn ?? (device ? "device" : "cloud"),
        latencyMs: 900,
      };
    },
    deviceReady: () => device,
    online: () => opts.online ?? true,
    cloudEnabled: async () => opts.cloud ?? true,
    ruleToggles: async () => ({}),
  };
  return { env, prompts, canListen: async () => opts.canListen ?? false };
}
