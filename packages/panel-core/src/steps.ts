/** Recipe + filled parameters → presses. Deterministic. */
import { goalMentions, goalNamesOption, numberTarget, powerFromGoal, timeDigitsOf } from "./goal";
import type { Fill } from "./match";
import { displayValue } from "./printed";
import type { PanelMap, Recipe, Step } from "./types";

export const byId = (map: PanelMap, id: string | undefined) =>
  map.controls.find((c) => c.id === id);
const digitId = (map: PanelMap, d: string) =>
  map.controls.find((c) => c.kind === "keypad_digit" && c.label.trim() === d)?.id ??
  map.controls.find((c) => c.id === `digit_${d}`)?.id;

/** Where an "Enter …" step points: the keypad (its first digit), or undefined without one. */
export const keypadId = (map: PanelMap): string | undefined =>
  map.controls.find((c) => c.kind === "keypad_digit")?.id;

/** What an "Enter …" step asks for, in plain words. */
/** "Press Fan until the highest setting is shown": the `until` of a superlative goal's step. */
export const SUPERLATIVE_UNTIL = {
  highest: "the highest setting",
  lowest: "the lowest setting",
  lastLight: "the last light",
} as const;

export const ENTER_WHAT: Readonly<Record<string, string>> = {
  time: "the time",
  power: "the power level",
  temperature: "the temperature",
  count: "the number",
  number: "the number",
};

function typeDigits(map: PanelMap, digits: string): Step[] | null {
  const out: Step[] = [];
  for (const d of digits) {
    const id = digitId(map, d);
    if (!id) return null;
    out.push({ controlId: id, action: "press" });
  }
  return out;
}

/** Set a number with arrows: count from the display, or "press until" when it's unknown. */
export function setNumber(
  map: PanelMap,
  upId: string | undefined,
  downId: string | undefined,
  target: number,
): Step[] {
  // Read from the display's printed text too ("２２℃"), so R6 counts on any panel.
  const cur = displayValue(map);
  if (cur !== null) {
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
  steps: Step[];
  /** Parameters that couldn't be filled and have no "Enter …" step (→ compose instead). */
  missing: string[];
  /** Numbers the goal didn't give: shown as "Enter the …" steps, never as made-up digits. */
  toEnter: string[];
}

/** Recipe + filled parameters → presses. Deterministic. */
export function expandRecipe(map: PanelMap, recipe: Recipe, fill: Fill, goal: string): Expansion {
  const steps: Step[] = [];
  const missing: string[] = [];
  const toEnter: string[] = [];
  const pad = keypadId(map);
  /** A number the goal didn't give: an "Enter …" step on the keypad, never invented digits. */
  const enter = (name: string) => {
    if (!pad) return missing.push(name);
    toEnter.push(name);
    steps.push({ controlId: pad, action: "enter", until: ENTER_WHAT[name] ?? "the number" });
  };
  // Time and power from the goal win over the model's fill (round-5 rule, kept).
  const td = timeDigitsOf(goal);
  const pw = powerFromGoal(goal);
  for (const s of recipe.steps) {
    const c = byId(map, s.controlId);
    const from = steps.length;
    expandStep(s, c);
    // A step the recipe marks required stays even when the goal doesn't mention its control.
    if (s.required) for (const x of steps.slice(from)) x.required = true;
  }
  return { steps, missing, toEnter };

  function expandStep(s: Recipe["steps"][number], c: ReturnType<typeof byId>): void {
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
        if (!digits) {
          enter("time");
          break;
        }
        const typed = typeDigits(map, digits);
        if (typed) steps.push(...typed);
        else missing.push("time");
        break;
      }
      case "enter_number": {
        const v =
          (s.param === "power" ? pw : null) ??
          (s.param ? fill[s.param as "power" | "temperature" | "count"] : undefined);
        if (v === undefined || v === null) {
          enter(s.param ?? "number");
          break;
        }
        const typed = typeDigits(map, String(v));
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
        if (!until) {
          missing.push("option");
          break;
        }
        // Any other {slot} is filled from the goal's numbers; never show a raw placeholder.
        const open: string[] = [];
        const text = until.replace(/\{(\w+)\}/g, (_, name: string) => {
          const v = (fill as unknown as Record<string, unknown>)[name];
          if (typeof v === "number" || (typeof v === "string" && v.trim())) return String(v);
          open.push(name);
          return "";
        });
        if (open.length) missing.push(...open);
        else steps.push({ controlId: c.id, action: "press_until", until: text });
        break;
      }
      case "choose": {
        // A dial with printed positions: turn it to the chosen position.
        if (c && c.kind === "dial" && c.options.length) {
          const pos =
            c.options.find((o) => o.toLowerCase() === (fill.option ?? "").toLowerCase().trim()) ??
            c.options.find((o) => goalNamesOption(goal, o));
          // No position: the rules ask which one (never a guess, never a fallback to compose).
          steps.push(
            pos
              ? { controlId: c.id, action: "turn_to", until: pos }
              : { controlId: c.id, action: "turn_to" },
          );
          break;
        }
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
}

/**
 * The buttons a step rings on the photo: its own, the other half of a two-button hold, and the
 * other arrow of a "▲ or ▼" step.
 */
export function stepIds(s: Step): string[] {
  return [s.controlId, s.withId, s.altId].filter((id): id is string => !!id);
}
