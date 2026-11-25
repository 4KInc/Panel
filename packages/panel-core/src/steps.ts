/** Recipe + filled parameters → presses. Deterministic. */
import { goalMentions, goalNamesOption, numberTarget, timeDigitsOf } from "./goal";
import type { Fill } from "./match";
import type { PanelMap, Recipe, Step } from "./types";

export const byId = (map: PanelMap, id: string | undefined) =>
  map.controls.find((c) => c.id === id);
const digitId = (map: PanelMap, d: string) =>
  map.controls.find((c) => c.kind === "keypad_digit" && c.label.trim() === d)?.id ??
  map.controls.find((c) => c.id === `digit_${d}`)?.id;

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
  steps: Step[];
  missing: string[];
}

/** Recipe + filled parameters → presses. Deterministic. */
export function expandRecipe(map: PanelMap, recipe: Recipe, fill: Fill, goal: string): Expansion {
  const steps: Step[] = [];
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
        // A dial with printed positions: turn it to the chosen position.
        if (c && c.kind === "dial" && c.options.length) {
          const pos =
            c.options.find((o) => o.toLowerCase() === (fill.option ?? "").toLowerCase().trim()) ??
            c.options.find((o) => goalNamesOption(goal, o));
          if (pos) steps.push({ controlId: c.id, action: "turn_to", until: pos });
          else missing.push("option");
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
  return { steps, missing };
}
