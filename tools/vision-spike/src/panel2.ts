/**
 * Panel v2: reliable by design.
 *
 * - Richer map (T1): per control kind, group, pressMode/holdSeconds/holdFunction, options it steps
 *   through, isIconOnly, confidence, mergedOrUncertain; plus the display's current value.
 * - Parameterised recipes written by the cloud at Teach time (from the corrected map).
 * - On device, the model's first job is match-and-fill: pick a recipe id, fill its parameters.
 *   Code expands the recipe into presses. Composing from controls is a labelled fallback.
 * - Deterministic rules over every answer (toggle once, numeric direction and count from the
 *   display, hold N seconds, no needless repeats, no unasked cycle choices) + id validation.
 *
 * Pure functions only; no photo-specific logic. Tests use synthetic maps (panel2.test.ts).
 */

// ======================= map =======================

export const KINDS2 = [
  "button",
  "toggle",
  "arrow_up",
  "arrow_down",
  "dial",
  "dial_position",
  "keypad_digit",
  "slider",
] as const;
export type Kind2 = (typeof KINDS2)[number];

export const GROUPS = [
  "power",
  "cycle",
  "option",
  "temperature",
  "time",
  "keypad",
  "start",
  "cancel",
  "navigation",
  "volume",
  "channel",
  "mode",
  "other",
] as const;
export type Group = (typeof GROUPS)[number];

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Control2 {
  id: string;
  label: string;
  kind: Kind2;
  group: Group;
  function: string;
  box: Box;
  pressMode: "press" | "hold";
  holdSeconds: number | null;
  /** What holding does when it differs from pressing ("control lock", "fast freeze"). */
  holdFunction: string | null;
  /** Printed options the control steps through or selects (lights next to a Cycles button). */
  options: string[];
  isIconOnly: boolean;
  confidence: number;
  mergedOrUncertain: boolean;
  /** dial_position: the id of the dial it belongs to. */
  dial?: string;
  /** Set when a person confirmed or renamed it in the confirm step. */
  confirmed?: boolean;
}

export type RecipeAction =
  "press" | "hold" | "press_until" | "enter_time" | "enter_number" | "set_number" | "choose";
export const RECIPE_ACTIONS: readonly RecipeAction[] = [
  "press",
  "hold",
  "press_until",
  "enter_time",
  "enter_number",
  "set_number",
  "choose",
];
export const PARAMS = ["minutes", "seconds", "power", "temperature", "count", "option"] as const;
export type ParamName = (typeof PARAMS)[number];

export interface RecipeStep {
  action: RecipeAction;
  controlId?: string;
  /** set_number: the arrows. */
  upId?: string;
  downId?: string;
  param?: ParamName;
  seconds?: number;
  /** press_until: the light or word to reach; "{option}" means the filled option. */
  until?: string;
}
export interface Recipe {
  id: string;
  goal: string;
  params: ParamName[];
  /** For the "option" param: which control each option label means. */
  options: { label: string; controlId: string }[];
  steps: RecipeStep[];
}

export interface Map2 {
  appliance: string;
  display: { currentValue: number | null; unit: string | null };
  controls: Control2[];
  recipes: Recipe[];
}

// ======================= T1 v2 (cloud, photo) =======================

export const T1V2_PROMPT = [
  "This photo shows the control panel of a home appliance or device. Build a control map for an accessibility app that will highlight which controls to press.",
  "appliance: what it is, generic words only (no brand), e.g. front-load washer.",
  "display: if a screen shows a number (a set temperature, a time), currentValue is that number and unit its unit (e.g. 70, °F); otherwise null for both. Use the SET value if a set value is shown separately from a measured one.",
  "controls: EVERY physical control a person can press, turn or slide. One entry per physical control: never one entry for two buttons. Do not include controls you cannot see.",
  "- id: short unique snake_case id.",
  "- label: the text printed on or next to it, verbatim. If it has only an icon, describe the icon in brackets, e.g. [speaker icon], [two tall doors icon].",
  "- kind: button | toggle (each press switches between two states, e.g. °C/°F, fan on/auto) | arrow_up | arrow_down | dial (a knob) | dial_position (a printed position around a knob; set dial to the knob's id) | keypad_digit | slider.",
  "- group: power | cycle (picks a wash/dry/cook program) | option (adds to a program) | temperature | time | keypad | start | cancel | navigation | volume | channel | mode | other.",
  "- function: what pressing it does, plain words, at most 10 words.",
  '- pressMode: hold if the control must be held to do its main job (e.g. "Hold to Start"); otherwise press.',
  '- holdSeconds: seconds printed near it ("Hold 3 sec" → 3); otherwise null.',
  "- holdFunction: what holding it does, if a label or icon shows a hold function different from pressing (e.g. control lock, fast freeze); otherwise null.",
  "- options: the printed options this control steps through or selects (lights or words next to it), in order; otherwise [].",
  "- isIconOnly: true if no printed word on or next to it says what it is.",
  "- confidence: 0–1, how sure you are of its label and function.",
  "- mergedOrUncertain: true if your box may cover two or more physical buttons, or you are unsure it is one control.",
  "- box_2d: [ymin, xmin, ymax, xmax] normalized to 0–1000.",
].join("\n");

const BOX2D = { type: "array", items: { type: "integer" }, minItems: 4, maxItems: 4 };

export const T1V2_SCHEMA = {
  type: "object",
  properties: {
    appliance: { type: "string" },
    display: {
      type: "object",
      properties: {
        currentValue: { type: ["number", "null"] },
        unit: { type: ["string", "null"] },
      },
      required: ["currentValue", "unit"],
    },
    controls: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          label: { type: "string" },
          kind: { type: "string", enum: [...KINDS2] },
          group: { type: "string", enum: [...GROUPS] },
          function: { type: "string" },
          pressMode: { type: "string", enum: ["press", "hold"] },
          holdSeconds: { type: ["integer", "null"] },
          holdFunction: { type: ["string", "null"] },
          options: { type: "array", items: { type: "string" } },
          isIconOnly: { type: "boolean" },
          confidence: { type: "number" },
          mergedOrUncertain: { type: "boolean" },
          dial: { type: "string" },
          box_2d: BOX2D,
        },
        required: [
          "id",
          "label",
          "kind",
          "group",
          "function",
          "pressMode",
          "holdSeconds",
          "holdFunction",
          "options",
          "isIconOnly",
          "confidence",
          "mergedOrUncertain",
          "box_2d",
        ],
      },
    },
  },
  required: ["appliance", "display", "controls"],
};

type RawControl = Omit<Control2, "box"> & { box_2d: number[] };

/** "Hold 3 sec" / "hold 5 seconds" in a label → 3 / 5. */
export function holdSecondsFromLabel(label: string): number | null {
  const m = /\bhold\s*(\d+)\s*s(?:ec(?:ond)?s?)?\b/i.exec(label);
  return m ? Number(m[1]) : null;
}

/** Parse the cloud's raw map: box_2d → 0–1 boxes, hold seconds re-read from labels by code, unique ids. */
export function fromRawMap2(raw: {
  appliance: string;
  display?: { currentValue: number | null; unit: string | null } | null;
  controls: RawControl[];
}): Map2 {
  const seen = new Set<string>();
  const controls = raw.controls.map(({ box_2d, ...c }) => {
    let id = c.id || "control";
    for (let n = 2; seen.has(id); n++) id = `${c.id}_${n}`;
    seen.add(id);
    const [y0 = 0, x0 = 0, y1 = 0, x1 = 0] = box_2d;
    const fromLabel = holdSecondsFromLabel(c.label);
    return {
      ...c,
      id,
      options: c.options ?? [],
      holdSeconds: c.holdSeconds ?? fromLabel,
      pressMode: /^\s*hold to\b/i.test(c.label) ? ("hold" as const) : c.pressMode,
      box: { x: x0 / 1000, y: y0 / 1000, w: (x1 - x0) / 1000, h: (y1 - y0) / 1000 },
    };
  });
  return {
    appliance: raw.appliance,
    display: raw.display ?? { currentValue: null, unit: null },
    controls,
    recipes: [],
  };
}

/** Keypad digits get stable ids digit_0…digit_9 (the expansion code relies on them). */
export function canonicalize2(map: Map2): Map2 {
  const rename = new Map<string, string>();
  const used = new Set<string>();
  const controls = map.controls.map((c) => {
    const d = c.label.trim();
    let id = c.id;
    if (c.kind === "keypad_digit" && /^\d$/.test(d)) id = `digit_${d}`;
    for (let n = 2; used.has(id); n++) id = `${c.id}_${n}`;
    used.add(id);
    rename.set(c.id, id);
    return { ...c, id, ...(c.dial ? { dial: c.dial } : {}) };
  });
  const r = (id: string): string => rename.get(id) ?? id;
  return {
    ...map,
    controls: controls.map((c) => (c.dial ? { ...c, dial: r(c.dial) } : c)),
    recipes: map.recipes.map((rc) => ({
      ...rc,
      options: rc.options.map((o) => ({ ...o, controlId: r(o.controlId) })),
      steps: rc.steps.map((s) => ({
        ...s,
        ...(s.controlId ? { controlId: r(s.controlId) } : {}),
        ...(s.upId ? { upId: r(s.upId) } : {}),
        ...(s.downId ? { downId: r(s.downId) } : {}),
      })),
    })),
  };
}

// ======================= confirm step (corrections) =======================

export interface Corrections {
  /** Rename / re-describe a control after a person confirmed what it is. */
  rename?: Record<
    string,
    Partial<
      Pick<
        Control2,
        "id" | "label" | "function" | "holdFunction" | "holdSeconds" | "kind" | "group" | "options"
      >
    >
  >;
  /** Split one box that covered several buttons into its real buttons (box divided evenly). */
  split?: Record<string, Partial<Control2>[]>;
}

export function applyCorrections(map: Map2, corr: Corrections | undefined): Map2 {
  if (!corr) return map;
  const out: Control2[] = [];
  for (const c of map.controls) {
    const parts = corr.split?.[c.id];
    if (parts?.length) {
      const horizontal = c.box.w >= c.box.h;
      parts.forEach((p, i) => {
        const n = parts.length;
        const box = horizontal
          ? { x: c.box.x + (c.box.w * i) / n, y: c.box.y, w: c.box.w / n, h: c.box.h }
          : { x: c.box.x, y: c.box.y + (c.box.h * i) / n, w: c.box.w, h: c.box.h / n };
        out.push({
          ...c,
          ...p,
          id: p.id ?? `${c.id}_${i + 1}`,
          box,
          mergedOrUncertain: false,
          confirmed: true,
        } as Control2);
      });
      continue;
    }
    const ren = corr.rename?.[c.id];
    out.push(ren ? { ...c, ...ren, isIconOnly: c.isIconOnly, confirmed: true } : c);
  }
  return { ...map, controls: out };
}

/** The questions the confirm step asks: icon-only, merged/uncertain or low-confidence controls. */
export function confirmQuestions(map: Map2): { id: string; question: string }[] {
  const list = {
    id: "_all",
    question: `I found ${map.controls.length} controls: ${map.controls.map((c) => c.label).join(", ")}. Did I miss any, or count two buttons as one?`,
  };
  return [
    list,
    ...map.controls
      .filter((c) => c.isIconOnly || c.mergedOrUncertain || c.confidence < 0.6)
      .map((c) => ({
        id: c.id,
        question: c.mergedOrUncertain
          ? `Is "${c.label}" one button, or several? (my guess: ${c.function})`
          : `What does the ${c.label} button do? (my guess: ${c.function}${c.holdFunction ? `; holding it: ${c.holdFunction}` : ""})`,
      })),
  ];
}

// ======================= recipes (cloud, text) =======================

export function recipesPrompt2(map: Map2, userTasks: readonly string[] = []): string {
  return [
    `Appliance: ${map.appliance}`,
    `Display now shows: ${map.display.currentValue ?? "no number"}${map.display.unit ? ` ${map.display.unit}` : ""}`,
    "Controls (id | label | kind | group | function | press/hold | hold function | options):",
    ...map.controls.map(
      (c) =>
        `${c.id} | ${c.label} | ${c.kind} | ${c.group} | ${c.function} | ${c.pressMode}${c.holdSeconds ? ` ${c.holdSeconds}s` : ""} | ${c.holdFunction ?? "-"} | ${c.options.join(", ") || "-"}`,
    ),
    "",
    "Write 10–15 common tasks people do with this appliance as PARAMETERISED recipes, the way its owner's manual would.",
    ...(userTasks.length
      ? [
          `Include a recipe for each of these tasks the owner said they do: ${userTasks.join("; ")}.`,
        ]
      : []),
    '- id: short snake_case. goal: plain words with {placeholders} for parameters, e.g. "cook for {minutes} min {seconds} s".',
    "- params: which of minutes, seconds, power, temperature, count, option the recipe needs.",
    "- options: when a recipe takes {option}, list each option label and the control that selects it.",
    "- steps, each with an action:",
    "  - press controlId (a single press); hold controlId with seconds (only for a hold function or a control that must be held);",
    "  - enter_time: type {minutes} and {seconds} on the keypad; enter_number with param: type a number on the keypad;",
    "  - set_number with param, upId and downId: use the arrows until the display shows the number;",
    "  - choose with param option: press or turn the control for the chosen option;",
    '  - press_until with controlId and until: for a button that steps through printed options (it has options), press it until that option\'s light is lit (until = the option, or "{option}"). Never a fixed number of presses for such a button: the starting light varies.',
    "- Include Power first only if the appliance needs it to wake up. End with start if needed.",
    "- A task that switches a toggle presses it ONCE. Never press a cycle button for a cycle the task doesn't name.",
    "- Use only control ids from the list.",
  ].join("\n");
}

export function recipesSchema2(map: Map2): object {
  const ids = map.controls.map((c) => c.id);
  return {
    type: "object",
    properties: {
      recipes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            goal: { type: "string" },
            params: { type: "array", items: { type: "string", enum: [...PARAMS] } },
            options: {
              type: "array",
              items: {
                type: "object",
                properties: { label: { type: "string" }, controlId: { type: "string", enum: ids } },
                required: ["label", "controlId"],
              },
            },
            steps: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  action: { type: "string", enum: [...RECIPE_ACTIONS] },
                  controlId: { type: "string", enum: ids },
                  upId: { type: "string", enum: ids },
                  downId: { type: "string", enum: ids },
                  param: { type: "string", enum: [...PARAMS] },
                  seconds: { type: "integer" },
                  until: { type: "string" },
                },
                required: ["action"],
              },
            },
          },
          required: ["id", "goal", "params", "options", "steps"],
        },
      },
    },
    required: ["recipes"],
  };
}

/** Drop recipe steps that reference unknown ids; de-duplicate recipe ids. */
export function cleanRecipes(map: Map2, recipes: Recipe[]): Recipe[] {
  const ids = new Set(map.controls.map((c) => c.id));
  const seen = new Set<string>();
  return recipes
    .map((r) => {
      let id = r.id || "task";
      for (let n = 2; seen.has(id); n++) id = `${r.id}_${n}`;
      seen.add(id);
      return {
        ...r,
        id,
        options: (r.options ?? []).filter((o) => ids.has(o.controlId)),
        steps: (r.steps ?? []).filter(
          (s) =>
            (!s.controlId || ids.has(s.controlId)) &&
            (!s.upId || ids.has(s.upId)) &&
            (!s.downId || ids.has(s.downId)),
        ),
      };
    })
    .filter((r) => r.steps.length > 0);
}

// ======================= T2 v2: match-and-fill (device) =======================

export const MATCH_SYSTEM =
  "You help a person use an appliance. You pick the saved task that does exactly what they asked and fill in its numbers. Answer with JSON only.";

export function matchPrompt(map: Map2, goal: string): string {
  return [
    `Appliance: ${map.appliance}`,
    "Saved tasks (id: what it does [parameters]):",
    ...map.recipes.map(
      (r) =>
        `${r.id}: ${r.goal}${r.params.length ? ` [${r.params.join(", ")}]` : ""}${
          r.options.length ? ` options: ${r.options.map((o) => o.label).join(" / ")}` : ""
        }`,
    ),
    "",
    `Goal: "${goal}"`,
    'Pick the task that does exactly this goal, or "none" if no task does it (a task for a different program, setting or button is "none").',
    "Fill only the parameters the goal states: minutes, seconds, power (1–10), temperature, count, option (one of that task's option labels, copied exactly).",
  ].join("\n");
}

export function matchSchema(map: Map2): object {
  return {
    type: "object",
    properties: {
      recipeId: { type: "string", enum: [...map.recipes.map((r) => r.id), "none"] },
      minutes: { type: "integer" },
      seconds: { type: "integer" },
      power: { type: "integer" },
      temperature: { type: "integer" },
      count: { type: "integer" },
      option: { type: "string" },
    },
    required: ["recipeId"],
  };
}

export interface Fill {
  recipeId: string;
  minutes?: number;
  seconds?: number;
  power?: number;
  temperature?: number;
  count?: number;
  option?: string;
}

/** Schema validation in code. Returns an error string (→ re-ask once) or null. */
export function validateFill(map: Map2, f: unknown): string | null {
  if (!f || typeof f !== "object") return "not an object";
  const o = f as Record<string, unknown>;
  if (typeof o.recipeId !== "string") return "recipeId missing";
  if (o.recipeId !== "none" && !map.recipes.some((r) => r.id === o.recipeId))
    return `unknown recipeId ${String(o.recipeId)}`;
  for (const k of ["minutes", "seconds", "power", "temperature", "count"] as const) {
    if (o[k] !== undefined && o[k] !== null && !Number.isFinite(o[k]))
      return `${k} is not a number`;
  }
  if (o.option !== undefined && o.option !== null && typeof o.option !== "string")
    return "option is not a string";
  return null;
}

// ======================= steps =======================

export type StepAction = "press" | "hold" | "turn_to" | "press_until";
export interface Step2 {
  controlId: string;
  action: StepAction;
  /** press: how many times (default 1). */
  times?: number;
  seconds?: number | null;
  /** press_until: what the display or light should show. */
  until?: string;
  /** press_until with unknown direction: the other arrow. */
  altId?: string;
}

const byId = (map: Map2, id: string | undefined) => map.controls.find((c) => c.id === id);
const digitId = (map: Map2, d: string) =>
  map.controls.find((c) => c.kind === "keypad_digit" && c.label.trim() === d)?.id ??
  map.controls.find((c) => c.id === `digit_${d}`)?.id;

function typeDigits(map: Map2, digits: string): Step2[] | null {
  const out: Step2[] = [];
  for (const d of digits) {
    const id = digitId(map, d);
    if (!id) return null;
    out.push({ controlId: id, action: "press" });
  }
  return out;
}

/** Set a number with arrows: count from the display, or "press until" when it's unknown. */
export function setNumber(
  map: Map2,
  upId: string | undefined,
  downId: string | undefined,
  target: number,
): Step2[] {
  const cur = map.display.currentValue;
  if (cur !== null && Number.isFinite(cur)) {
    const diff = Math.round(target - cur);
    if (diff === 0) return [];
    const id = diff > 0 ? upId : downId;
    return id ? [{ controlId: id, action: "press", times: Math.abs(diff) }] : [];
  }
  const first = upId ?? downId;
  if (!first) return [];
  return [
    {
      controlId: first,
      action: "press_until",
      until: String(target),
      ...(upId && downId ? { altId: downId } : {}),
    },
  ];
}

export interface Expansion {
  steps: Step2[];
  missing: string[];
}

/** Recipe + filled parameters → presses. Deterministic. */
export function expandRecipe(map: Map2, recipe: Recipe, fill: Fill, goal: string): Expansion {
  const steps: Step2[] = [];
  const missing: string[] = [];
  // Time from the goal wins over the model's fill (round-5 rule, kept).
  const td = timeDigitsOf(goal);
  for (const s of recipe.steps) {
    const c = byId(map, s.controlId);
    switch (s.action) {
      case "press":
        if (c)
          steps.push({
            controlId: c.id,
            action: "press",
            ...(fill.count && s.param === "count" ? { times: fill.count } : {}),
          });
        break;
      case "hold":
        if (c)
          steps.push({
            controlId: c.id,
            action: "hold",
            seconds: s.seconds ?? c.holdSeconds ?? null,
          });
        break;
      case "enter_time": {
        const digits =
          td ??
          (fill.minutes !== undefined || fill.seconds !== undefined
            ? `${(fill.minutes ?? 0) ? String(fill.minutes) : ""}${String(fill.seconds ?? 0).padStart(fill.minutes ? 2 : 1, "0")}`
            : null);
        const typed = digits ? typeDigits(map, digits) : null;
        if (typed) steps.push(...typed);
        else missing.push("time");
        break;
      }
      case "enter_number": {
        const v = s.param ? fill[s.param as "power" | "temperature" | "count"] : undefined;
        const typed = v !== undefined ? typeDigits(map, String(v)) : null;
        if (typed) steps.push(...typed);
        else missing.push(s.param ?? "number");
        break;
      }
      case "set_number": {
        const v = s.param ? fill[s.param as "temperature" | "power" | "count"] : undefined;
        const target = v ?? numberTarget(goal);
        if (target === null || target === undefined) missing.push(s.param ?? "number");
        else steps.push(...setNumber(map, s.upId, s.downId, target));
        break;
      }
      case "press_until": {
        if (!c) break;
        const until =
          s.until === "{option}" || (!s.until && s.param === "option")
            ? (c.options.find((o) => o.toLowerCase() === (fill.option ?? "").toLowerCase()) ??
              c.options.find((o) => goalMentions(goal, o)))
            : s.until;
        if (until) steps.push({ controlId: c.id, action: "press_until", until });
        else missing.push("option");
        break;
      }
      case "choose": {
        const want = (fill.option ?? "").toLowerCase().trim();
        const opt =
          recipe.options.find((o) => o.label.toLowerCase().trim() === want) ??
          recipe.options.find((o) => goalMentions(goal, o.label));
        const oc = byId(map, opt?.controlId);
        if (oc)
          steps.push({
            controlId: oc.id,
            action: oc.kind === "dial_position" ? "turn_to" : "press",
          });
        else missing.push("option");
        break;
      }
    }
  }
  return { steps, missing };
}

function timeDigitsOf(goal: string): string | null {
  const g = goal.toLowerCase();
  const colon = /\b(\d{1,2}):(\d{2})\b/.exec(g);
  if (colon) return `${Number(colon[1])}${colon[2]}`;
  const min = /(\d+)\s*(?:minutes?|mins?)\b/.exec(g);
  const sec = /(\d+)\s*(?:seconds?|secs?)\b/.exec(g);
  if (min) return `${Number(min[1])}${String(sec ? Number(sec[1]) : 0).padStart(2, "0")}`;
  if (sec) return String(Number(sec[1]));
  return null;
}

// ======================= goal words =======================

const STOP = new Set(
  "a an the to and or on at in of for with my it its this that set make turn switch please up down then is be".split(
    " ",
  ),
);
const stem = (w: string) => w.replace(/(ing|ed|es|s)$/, "");
export function contentWords(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      .filter((w) => w.length >= 3 && !STOP.has(w))
      .map(stem),
  );
}
/** Does the goal name this label/phrase? Every content word of the phrase must appear in the goal. */
export function goalMentions(goal: string, phrase: string): boolean {
  const p = contentWords(phrase);
  if (p.size === 0) return false;
  const g = contentWords(goal);
  return [...p].every((w) => g.has(w));
}
/** Any content word shared (for hold functions: "lock the controls" ~ "control lock"). */
function goalOverlaps(goal: string, phrase: string): boolean {
  const g = contentWords(goal);
  return [...contentWords(phrase)].some((w) => g.has(w));
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

/** A target value the goal sets ("set it to 73", "72 degrees"); not times, power levels or counts. */
export function numberTarget(goal: string): number | null {
  const g = goal.toLowerCase();
  const m =
    /\b(?:to|at)\s+(\d{2,3})\b(?!\s*(?:min|sec|second|minute|hour|time|%))/.exec(g) ??
    /\b(\d{2,3})\s*(?:degrees?|°)/.exec(g);
  return m ? Number(m[1]) : null;
}

/** "two channels", "3 times", "up 2" → 2/3/2. */
export function countFromGoal(goal: string): number | null {
  const g = goal.toLowerCase();
  const m =
    /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:times|channels?|steps?|notches?|levels?)\b/.exec(
      g,
    );
  if (!m?.[1]) return null;
  return NUMBER_WORDS[m[1]] ?? Number(m[1]);
}

// ======================= rules =======================

export interface RulesResult {
  steps: Step2[];
  fired: string[];
}

const TIME_WORDS = /\b(\d+\s*(min|sec|hour)|minute|second|hour|timer|delay|time)\b/i;
const CANCEL_WORDS = /\b(reset|cancel|clear|stop|off|turn off)\b/i;

/**
 * Deterministic checks, in order. Each is general (no appliance-specific logic):
 * R0 drop unknown ids; R1 power first; R2 no unasked timed/cancel controls; R3 cycle choices
 * the goal didn't name are dropped; R4 options buttons → "press until <option>"; R5 hold vs press;
 * R6 numeric targets from the display; R7 toggles once, no needless repeats, counts from the goal.
 */
export function applyRules(map: Map2, goal: string, input: readonly Step2[]): RulesResult {
  const fired: string[] = [];
  const fire = (r: string) => {
    if (!fired.includes(r)) fired.push(r);
  };
  const c = (s: Step2) => byId(map, s.controlId) as Control2;
  let steps = input.filter((s) => byId(map, s.controlId));
  if (steps.length < input.length) fire("R0 unknown ids dropped");

  // R1 power first: when most multi-step recipes start with the power control.
  const power = map.controls.find((x) => x.group === "power" && x.kind !== "dial_position");
  if (power && steps.length > 1) {
    const multi = map.recipes.filter((r) => r.steps.length > 1);
    const startsWith = multi.filter((r) => r.steps[0]?.controlId === power.id).length;
    if (multi.length && startsWith / multi.length >= 0.8 && steps[0]?.controlId !== power.id) {
      steps = [
        { controlId: power.id, action: "press" },
        ...steps.filter((s) => s.controlId !== power.id),
      ];
      fire("R1 power first");
    }
  }

  // R2 unasked timed / cancel controls.
  const before2 = steps.length;
  steps = steps.filter((s) => {
    const x = c(s);
    if (x.group === "time" && !TIME_WORDS.test(goal) && !goalMentions(goal, x.label)) return false;
    if (x.group === "cancel" && !CANCEL_WORDS.test(goal)) return false;
    return true;
  });
  if (steps.length < before2) fire("R2 unasked timed/cancel dropped");

  // R3 cycle choices the goal didn't name (keep the named ones; if none named, keep the first).
  const isCycle = (x: Control2) =>
    x.group === "cycle" &&
    (x.kind === "button" || x.kind === "dial_position") &&
    x.options.length === 0;
  const cycleSteps = steps.filter((s) => isCycle(c(s)));
  if (cycleSteps.length > 0) {
    const named = cycleSteps.filter((s) => goalMentions(goal, c(s).label));
    const keep = new Set((named.length ? named : cycleSteps.slice(0, 1)).map((s) => s.controlId));
    const before3 = steps.length;
    steps = steps.filter((s) => !isCycle(c(s)) || keep.has(s.controlId));
    if (steps.length < before3) fire("R3 unasked cycle choices dropped");
  }

  // R4 a button that steps through printed options → "press until <option> is lit".
  steps = steps.map((s) => {
    const x = c(s);
    if (x.kind !== "button" || x.options.length === 0 || s.action === "hold") return s;
    const opt = x.options.find((o) => goalMentions(goal, o));
    if (!opt) return s;
    if (s.action === "press_until" && s.until === opt) return s;
    fire("R4 press until option is lit");
    return { controlId: s.controlId, action: "press_until", until: opt };
  });

  // R5 hold vs press.
  steps = steps.map((s) => {
    const x = c(s);
    const wantsHoldFn = x.holdFunction
      ? goalOverlaps(goal, x.holdFunction) && !goalMentions(goal, x.function)
      : false;
    if (wantsHoldFn || x.pressMode === "hold") {
      if (s.action !== "hold" || s.seconds !== (x.holdSeconds ?? null)) {
        fire("R5 hold N seconds");
        return { controlId: s.controlId, action: "hold", seconds: x.holdSeconds ?? null };
      }
      return s;
    }
    if (s.action === "hold") {
      fire("R5 hold → press (hold is a different function)");
      return { controlId: s.controlId, action: "press" };
    }
    return s;
  });

  // R6 numeric target from the display (arrows only).
  const target = numberTarget(goal);
  const arrowIdx = steps.findIndex((s) => ["arrow_up", "arrow_down"].includes(c(s).kind));
  if (target !== null && arrowIdx !== -1) {
    const ref = c(steps[arrowIdx] as Step2);
    const pair = map.controls.filter(
      (x) => (x.kind === "arrow_up" || x.kind === "arrow_down") && x.group === ref.group,
    );
    const up = pair.find((x) => x.kind === "arrow_up")?.id;
    const down = pair.find((x) => x.kind === "arrow_down")?.id;
    const computed = setNumber(map, up, down, target);
    const others = steps.filter(
      (s) => !["arrow_up", "arrow_down"].includes(c(s).kind) || c(s).group !== ref.group,
    );
    const next = [...others.slice(0, arrowIdx), ...computed, ...others.slice(arrowIdx)];
    if (JSON.stringify(next) !== JSON.stringify(steps))
      fire("R6 direction and count from the display");
    steps = next;
  }

  // R7 toggles once; merge repeats of the same control; counts from the goal for arrows.
  const merged: Step2[] = [];
  for (const s of steps) {
    const x = c(s);
    const prev = merged.find((m) => m.controlId === s.controlId);
    const isDigit = x.kind === "keypad_digit";
    if (prev && !isDigit) {
      if (x.kind === "arrow_up" || x.kind === "arrow_down") {
        if (prev.action === "press" && s.action === "press" && merged[merged.length - 1] === prev) {
          prev.times = (prev.times ?? 1) + (s.times ?? 1);
          continue;
        }
      }
      fire(x.kind === "toggle" ? "R7 toggle pressed once" : "R7 repeated control removed");
      continue;
    }
    merged.push({ ...s });
  }
  steps = merged;
  for (const s of steps) {
    const x = c(s);
    if (x.kind === "toggle" && (s.times ?? 1) !== 1) {
      s.times = 1;
      fire("R7 toggle pressed once");
    }
    if (
      x.kind !== "toggle" &&
      x.kind !== "keypad_digit" &&
      s.action === "press" &&
      (s.times ?? 1) > 1 &&
      !["arrow_up", "arrow_down"].includes(x.kind)
    ) {
      const n = countFromGoal(goal);
      if (n === null) {
        s.times = 1;
        fire("R7 repeated presses removed");
      }
    }
  }
  const count = countFromGoal(goal);
  if (count !== null && target === null) {
    const arrows = steps.filter(
      (s) => ["arrow_up", "arrow_down"].includes(c(s).kind) && s.action === "press",
    );
    if (arrows.length === 1 && (arrows[0] as Step2).times !== count) {
      (arrows[0] as Step2).times = count;
      fire("R7 count from the goal");
    }
  }
  return { steps, fired };
}

// ======================= compose fallback (device) =======================

export function composePrompt(map: Map2, goal: string): string {
  return [
    `Appliance: ${map.appliance}`,
    `Display now shows: ${map.display.currentValue ?? "no number"}${map.display.unit ? ` ${map.display.unit}` : ""}`,
    "Controls (id | label | kind | function | hold function):",
    ...map.controls.map(
      (c) =>
        `${c.id} | ${c.label} | ${c.kind} | ${c.function} | ${c.holdFunction ? `hold ${c.holdSeconds ?? ""}s: ${c.holdFunction}` : "-"}`,
    ),
    "",
    `Goal: "${goal}"`,
    "List the steps. controlId is one of the ids above. action is press, hold or turn_to. times is how many presses (default 1).",
    "Press a toggle once. Use hold only for a hold function or a control that must be held.",
  ].join("\n");
}

export function composeSchema(map: Map2): object {
  return {
    type: "object",
    properties: {
      steps: {
        type: "array",
        items: {
          type: "object",
          properties: {
            controlId: { type: "string", enum: map.controls.map((c) => c.id) },
            action: { type: "string", enum: ["press", "hold", "turn_to"] },
            times: { type: "integer" },
          },
          required: ["controlId", "action"],
        },
      },
    },
    required: ["steps"],
  };
}

/** Schema validation in code (catches field mix-ups such as action = "digit_2"). */
export function validateCompose(map: Map2, out: unknown): string | null {
  if (!out || typeof out !== "object" || !Array.isArray((out as { steps?: unknown }).steps))
    return "steps missing";
  const ids = new Set(map.controls.map((c) => c.id));
  for (const s of (out as { steps: Record<string, unknown>[] }).steps) {
    if (typeof s.controlId !== "string" || !ids.has(s.controlId))
      return `unknown controlId ${String(s.controlId)}`;
    if (!["press", "hold", "turn_to"].includes(String(s.action)))
      return `bad action ${String(s.action)}`;
    if (
      s.times !== undefined &&
      !(Number.isInteger(s.times) && (s.times as number) >= 1 && (s.times as number) <= 50)
    )
      return `bad times ${String(s.times)}`;
  }
  return null;
}

// ======================= words for people =======================

export const SAFETY_LINE = "Check the display before pressing Start.";

export function stepWords(map: Map2, s: Step2): string {
  const x = byId(map, s.controlId);
  const name = x ? x.label : s.controlId;
  switch (s.action) {
    case "hold":
      return `Hold ${name}${s.seconds ? ` for ${s.seconds} seconds` : " until it starts"}`;
    case "turn_to":
      return `Turn the dial to ${name}`;
    case "press_until": {
      const alt = s.altId ? byId(map, s.altId)?.label : undefined;
      return `Press ${name}${alt ? ` or ${alt}` : ""} until ${/^\d+$/.test(s.until ?? "") ? `the display shows ${s.until}` : `${s.until} is lit`}`;
    }
    default:
      return `Press ${name}${(s.times ?? 1) > 1 ? ` ${s.times} times` : ""}`;
  }
}
