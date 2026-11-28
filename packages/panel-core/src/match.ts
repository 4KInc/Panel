/** Ask (device): match-and-fill first, compose-from-controls as the labelled fallback. Both validated in code. */
import { nameForModel } from "./printed";
import {
  countFromGoal,
  goalDigitStrings,
  goalNumbers,
  goalSeconds,
  numberTarget,
  powerFromGoal,
  timeDigitsOf,
} from "./goal";
import { ENTER_WHAT, byId, keypadId } from "./steps";
import { hasRole } from "./semantics";
import { PARAMS, type Control, type PanelMap, type Recipe, type Step } from "./types";

export const MATCH_SYSTEM =
  "You help a person use an appliance. You pick the saved task that does exactly what they asked and fill in its numbers. Answer with JSON only.";

export function matchPrompt(map: PanelMap, goal: string): string {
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

export function matchSchema(map: PanelMap): object {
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

/**
 * Schema validation in code. Returns an error string (→ re-ask once) or null.
 * With the goal: every number filled must come from the goal's words (a time it states, its power
 * level, or a number it writes). A number the goal doesn't give is never filled with an example.
 */
export function validateFill(map: PanelMap, f: unknown, goal?: string): string | null {
  const shape = validateFillShape(map, f);
  if (shape || goal === undefined) return shape;
  const bad = inventedNumbers(usedFill(map, dropZeros(knownFill(f as Fill), goal)), goal);
  return bad.length ? `${bad.join(", ")} not in the goal; leave them out` : null;
}

/** The parameters a recipe's steps read (a "temperature" filled for a cycle recipe reads nothing). */
export function paramsUsed(r: Recipe): Set<string> {
  const used = new Set<string>(["option"]);
  for (const s of r.steps) {
    if (s.action === "enter_time") {
      used.add("minutes");
      used.add("seconds");
    }
    if (s.param) used.add(s.param);
  }
  return used;
}

/**
 * Drop numbers for parameters the chosen recipe never reads: they can't change the answer, so
 * they're no reason to re-ask (on-device models add "temperature": 1 to a cycle recipe).
 */
export function usedFill(map: PanelMap, f: Fill): Fill {
  const r = map.recipes.find((x) => x.id === f.recipeId);
  if (!r) return f;
  const used = paramsUsed(r);
  return Object.fromEntries(
    Object.entries(f).filter(([k]) => k === "recipeId" || used.has(k)),
  ) as unknown as Fill;
}

/** The filled numbers the goal doesn't give ("minutes 1", "power 5"). */
export function inventedNumbers(f: Fill, goal: string): string[] {
  if (f.recipeId === "none") return [];
  const out: string[] = [];
  const nums = new Set(goalNumbers(goal));
  if (f.minutes !== undefined || f.seconds !== undefined) {
    const total = (f.minutes ?? 0) * 60 + (f.seconds ?? 0);
    const gs = goalSeconds(goal);
    const each = [f.minutes, f.seconds].every((v) => v === undefined || v === 0 || nums.has(v));
    if (gs === null || (total !== gs && !each)) {
      if (f.minutes !== undefined) out.push(`minutes ${f.minutes}`);
      if (f.seconds !== undefined) out.push(`seconds ${f.seconds}`);
    }
  }
  if (f.power !== undefined && f.power !== powerFromGoal(goal)) out.push(`power ${f.power}`);
  if (
    f.temperature !== undefined &&
    !nums.has(f.temperature) &&
    f.temperature !== numberTarget(goal)
  )
    out.push(`temperature ${f.temperature}`);
  if (f.count !== undefined && !nums.has(f.count) && f.count !== countFromGoal(goal))
    out.push(`count ${f.count}`);
  return out;
}

/**
 * A 0 the goal doesn't write is a blank, not a number (on-device models fill every number field
 * with 0): dropped quietly, no re-ask. "0 seconds" or "power 0" written in the goal is kept.
 */
export function dropZeros(f: Fill, goal: string): Fill {
  if (goalNumbers(goal).includes(0)) return f;
  const zero = (k: string, v: unknown) => k !== "recipeId" && k !== "option" && v === 0;
  const out = Object.fromEntries(Object.entries(f).filter(([k, v]) => !zero(k, v))) as Fill;
  // Keep "1 minute 0 seconds" whole: a 0 next to a real minute count is part of the time.
  if (f.seconds === 0 && out.minutes !== undefined) out.seconds = 0;
  return out;
}

/** Drop the filled numbers the goal doesn't give: zeros quietly, and made-up ones after a re-ask. */
export function sanitizeFill(f: Fill, goal: string): Fill {
  const g = dropZeros(knownFill(f), goal);
  const bad = new Set(inventedNumbers(g, goal).map((b) => b.split(" ")[0]));
  return Object.fromEntries(Object.entries(g).filter(([k]) => !bad.has(k))) as unknown as Fill;
}

const FILL_FIELDS = new Set<string>(["recipeId", ...PARAMS]);

/**
 * Stray text fields are dropped, not rejected: on-device models sometimes add an option label
 * under their own key ("option_heat_dry": "Heat Dry" next to option), and each press-until step
 * reads its own button's choice from the goal anyway. A stray NUMBER is still rejected (it may be
 * a misplaced parameter, e.g. "temperature умеренная": 45).
 */
export function knownFill<T>(f: T): T {
  if (!f || typeof f !== "object" || Array.isArray(f)) return f;
  return Object.fromEntries(
    Object.entries(f as Record<string, unknown>).filter(
      ([k, v]) => FILL_FIELDS.has(k) || typeof v !== "string",
    ),
  ) as T;
}

function validateFillShape(map: PanelMap, f: unknown): string | null {
  if (!f || typeof f !== "object") return "not an object";
  const o = knownFill(f) as Record<string, unknown>;
  if (typeof o.recipeId !== "string") return "recipeId missing";
  const unknown = Object.keys(o).filter((k) => !FILL_FIELDS.has(k));
  if (unknown.length) return `unknown field ${unknown.join(", ")}`;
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

export const COMPOSE_ACTIONS = ["press", "hold", "turn_to", "slide"] as const;
export const MAX_STEPS = 8;

export const COMPOSE_SYSTEM =
  "You help a person use an appliance. You list the exact controls to press, in order. Answer with JSON only.";

export function composePrompt(map: PanelMap, goal: string): string {
  return [
    `Appliance: ${map.appliance}`,
    `Display now shows: ${map.display.currentValue ?? "no number"}${map.display.unit ? ` ${map.display.unit}` : ""}`,
    "Controls (id | label | kind | function | hold function):",
    ...map.controls.map(
      (c) =>
        `${c.id} | ${nameForModel(c)} | ${c.kind} | ${c.function} | ${c.holdFunction ? `hold ${c.holdSeconds ?? ""}s: ${c.holdFunction}` : "-"}`,
    ),
    "",
    `Goal: "${goal}"`,
    "List the steps, at most 8. controlId is one of the ids above. action is press, hold, turn_to (dials only) or slide (sliders only). times is how many presses (default 1).",
    "Press a toggle once. Use hold only for a hold function or a control that must be held.",
    "Press number keys only for a number the goal gives; never make up a number.",
    "possible: false if this appliance can't do the goal at all (a job for a different appliance, e.g. making ice on a toaster), with an empty steps list; otherwise true.",
  ].join("\n");
}

export function composeSchema(map: PanelMap): object {
  return {
    type: "object",
    properties: {
      possible: { type: "boolean" },
      steps: {
        type: "array",
        maxItems: MAX_STEPS,
        items: {
          type: "object",
          properties: {
            controlId: { type: "string", enum: map.controls.map((c) => c.id) },
            action: { type: "string", enum: [...COMPOSE_ACTIONS] },
            times: { type: "integer" },
          },
          required: ["controlId", "action"],
        },
      },
    },
    required: ["possible", "steps"],
  };
}

/** Schema validation in code (catches field mix-ups such as action = "digit_2"). */
export function validateCompose(map: PanelMap, out: unknown): string | null {
  if (!out || typeof out !== "object" || !Array.isArray((out as { steps?: unknown }).steps))
    return "steps missing";
  const ids = new Set(map.controls.map((c) => c.id));
  const possible = (out as { possible?: unknown }).possible;
  if (possible !== undefined && typeof possible !== "boolean") return "possible is not true/false";
  const all = (out as { steps: Record<string, unknown>[] }).steps;
  if (all.length > MAX_STEPS) return `more than ${MAX_STEPS} steps`;
  for (const s of all) {
    if (typeof s.controlId !== "string" || !ids.has(s.controlId))
      return `unknown controlId ${String(s.controlId)}`;
    if (!(COMPOSE_ACTIONS as readonly string[]).includes(String(s.action)))
      return `bad action ${String(s.action)}`;
    if (
      s.times !== undefined &&
      !(Number.isInteger(s.times) && (s.times as number) >= 1 && (s.times as number) <= 50)
    )
      return `bad times ${String(s.times)}`;
  }
  return null;
}

/** Does this saved task take a time (minutes / seconds)? */
function takesTime(r: Recipe): boolean {
  const u = paramsUsed(r);
  return u.has("minutes") || u.has("seconds");
}

/**
 * A pick that ignores the goal's stated time, re-asked once with the reason (5i): "none" when saved
 * tasks take a time (on-device models read "heat for 1:30" as no match for "cook for {minutes}…"),
 * or a fixed-time task whose own time differs ("cook for 30 seconds" for 1:30). Null when fine.
 */
export function timePickProblem(map: PanelMap, goal: string, f: unknown): string | null {
  const gs = goalSeconds(goal);
  if (gs === null || !f || typeof f !== "object") return null;
  const id = (f as { recipeId?: unknown }).recipeId;
  if (id === "none") {
    const timed = map.recipes.filter(takesTime).map((r) => r.id);
    return timed.length
      ? `the goal gives a time; these saved tasks take a time: ${timed.join(", ")}. Pick the one that does what the goal asks (heating or cooking is the same task), or none only if none of them does`
      : null;
  }
  const r = map.recipes.find((x) => x.id === id);
  if (!r || takesTime(r)) return null;
  const own = goalSeconds(r.goal);
  return own !== null && own !== gs
    ? `${r.id} always runs ${own} s but the goal asks for ${gs} s; pick a task that takes a time`
    : null;
}

/**
 * A goal that states a time ("heat for 1:30") answered from the buttons with no number or time step
 * at all (only "Press Start") is not an answer: one re-ask, with this reason. Only when the panel
 * has a way to set a time (number keys, a time button, a button that adds time, a dial with
 * numbered positions). Null when fine.
 */
export function timelessCompose(map: PanelMap, goal: string, out: unknown): string | null {
  if (goalSeconds(goal) === null) return null;
  const o = out as { possible?: boolean; steps?: { controlId?: string; action?: string }[] };
  if (o.possible === false || !o.steps?.length) return null;
  const timed = (c: Control | undefined) =>
    Boolean(c) &&
    (c?.kind === "keypad_digit" ||
      c?.group === "time" ||
      (c?.addsSeconds ?? null) !== null ||
      (c?.kind === "dial" && c.options.some((x) => /\d/.test(x))));
  if (!map.controls.some(timed)) return null;
  if (o.steps.some((s) => timed(byId(map, s.controlId ?? "")))) return null;
  return "the goal gives a time but no step sets it; include the steps that set the time";
}

// ---------- numbers in composed steps ----------

const isDigit = (c: Control | undefined) => c?.kind === "keypad_digit";

/** What a value typed after this control is, by its words (maps without roles). */
function enterWhatByWords(t: string): string {
  const weight = /\bweight\b/.test(t);
  const time = /\b(time|timer|duration)\b/.test(t);
  if (weight && time) return "the weight or time";
  if (weight) return "the weight";
  if (/\bpower\b/.test(t)) return ENTER_WHAT["power"] ?? "the power level";
  if (time) return ENTER_WHAT["time"] ?? "the time";
  if (/\btemp(erature)?\b/.test(t)) return ENTER_WHAT["temperature"] ?? "the temperature";
  return "the amount";
}

/** What a value typed after this control is, in plain words (sets an amount and a time → either). */
export function enterWhat(c: Control | undefined): string {
  if (!c) return "the amount";
  if (!c.roles) return enterWhatByWords(`${c.label} ${c.function}`.toLowerCase());
  const r = new Set(c.roles);
  if (r.has("setsAmount") && r.has("setsTime")) return "the amount or time";
  if (r.has("setsPower")) return ENTER_WHAT["power"] ?? "the power level";
  if (r.has("setsTime")) return ENTER_WHAT["time"] ?? "the time";
  if (r.has("setsAmount")) return "the amount";
  return enterWhatByWords(`${c.label} ${c.function}`.toLowerCase());
}

/** A button that sets the cooking or running time, followed by digits (Cook Time; not Add 30 Sec, not a timer toggle). */
const setsTime = (c: Control) =>
  c.kind === "button" &&
  hasRole(
    c,
    "setsTime",
    (x) => x.group === "time" && /\btime\b/i.test(x.label) && !/\badd\b/i.test(x.label),
  );
/** A button that sets the power level, followed by a digit. */
const setsPower = (c: Control) =>
  c.kind !== "keypad_digit" &&
  hasRole(c, "setsPower", (x) => /\bpower\b/i.test(x.label) && x.group !== "power");

/**
 * Composed steps (fallback), checked in code:
 * 1. Digits never invented: a run of number keys that doesn't spell a number from the goal becomes
 *    one "Enter <what> on the number pad" step.
 * 2. Numbers the goal gives are kept: after a time button (Cook Time) or a power button (Power
 *    Level) with no digits after it, the goal's time or power is typed in; and an "Enter …" step
 *    on the number pad, when the goal gives exactly one number ("enter the code 1234"), becomes
 *    that number typed (never after a time or power button: those get the goal's time or power).
 */
export function fixComposedNumbers(
  map: PanelMap,
  goal: string,
  input: readonly Step[],
): { steps: Step[]; fired: string[] } {
  const fired: string[] = [];
  const allowed = goalDigitStrings(goal);
  const pad = keypadId(map);
  const digitOf = (d: string) =>
    map.controls.find((c) => c.kind === "keypad_digit" && c.label.trim() === d)?.id;
  const type = (digits: string): Step[] | null => {
    const ids = [...digits].map(digitOf);
    return ids.every(Boolean)
      ? ids.map((id) => ({ controlId: id as string, action: "press" }))
      : null;
  };
  // 1. Invented digit runs → "Enter …".
  const out: Step[] = [];
  for (let i = 0; i < input.length;) {
    const s = input[i] as Step;
    if (!isDigit(byId(map, s.controlId)) || s.action !== "press") {
      out.push(s);
      i++;
      continue;
    }
    let j = i;
    let digits = "";
    while (j < input.length) {
      const t = input[j] as Step;
      const c = byId(map, t.controlId);
      if (!isDigit(c) || t.action !== "press") break;
      digits += (c?.label.trim() ?? "").repeat(t.times ?? 1);
      j++;
    }
    if (allowed.has(digits) || allowed.has(String(Number(digits)))) out.push(...input.slice(i, j));
    else {
      const prev = out.length ? byId(map, (out[out.length - 1] as Step).controlId) : undefined;
      out.push({ controlId: s.controlId, action: "enter", until: enterWhat(prev) });
      fired.push(`made-up number ${digits} → enter step`);
    }
    i = j;
  }
  // 1b. The goal's one number, typed in place of an "Enter …" step on the number pad.
  const [only, ...more] = [...allowed];
  if (only !== undefined && more.length === 0) {
    for (let i = 0; i < out.length; i++) {
      const s = out[i] as Step;
      if (s.action !== "enter" || !isDigit(byId(map, s.controlId))) continue;
      const before = i > 0 ? byId(map, (out[i - 1] as Step).controlId) : undefined;
      if (before && (setsTime(before) || setsPower(before))) continue;
      const typed = type(only);
      if (!typed) continue;
      out.splice(i, 1, ...typed);
      fired.push(`goal number ${only} typed for an enter step`);
      i += typed.length - 1;
    }
  }
  // 2. Carry the goal's time and power into digits after their buttons.
  const time = timeDigitsOf(goal);
  const power = powerFromGoal(goal);
  const steps: Step[] = [];
  for (let i = 0; i < out.length; i++) {
    const s = out[i] as Step;
    steps.push(s);
    const c = byId(map, s.controlId);
    const next = out[i + 1];
    const nextIsNumber =
      next !== undefined && (isDigit(byId(map, next.controlId)) || next.action === "enter");
    if (!c || nextIsNumber || !pad) continue;
    const value = setsTime(c) ? time : setsPower(c) && power !== null ? String(power) : null;
    if (!value) continue;
    const typed = type(value);
    if (typed) {
      steps.push(...typed);
      fired.push(`goal ${setsTime(c) ? "time" : "power"} typed after ${c.label}`);
    }
  }
  return { steps, fired };
}
