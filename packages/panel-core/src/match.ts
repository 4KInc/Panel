/** Ask (device): match-and-fill first, compose-from-controls as the labelled fallback. Both validated in code. */
import { PARAMS, type PanelMap } from "./types";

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

/** Schema validation in code. Returns an error string (→ re-ask once) or null. */
export function validateFill(map: PanelMap, f: unknown): string | null {
  if (!f || typeof f !== "object") return "not an object";
  const o = f as Record<string, unknown>;
  if (typeof o.recipeId !== "string") return "recipeId missing";
  const allowed = new Set<string>(["recipeId", ...PARAMS]);
  const unknown = Object.keys(o).filter((k) => !allowed.has(k));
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
        `${c.id} | ${c.label} | ${c.kind} | ${c.function} | ${c.holdFunction ? `hold ${c.holdSeconds ?? ""}s: ${c.holdFunction}` : "-"}`,
    ),
    "",
    `Goal: "${goal}"`,
    "List the steps, at most 8. controlId is one of the ids above. action is press, hold, turn_to (dials only) or slide (sliders only). times is how many presses (default 1).",
    "Press a toggle once. Use hold only for a hold function or a control that must be held.",
  ].join("\n");
}

export function composeSchema(map: PanelMap): object {
  return {
    type: "object",
    properties: {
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
    required: ["steps"],
  };
}

/** Schema validation in code (catches field mix-ups such as action = "digit_2"). */
export function validateCompose(map: PanelMap, out: unknown): string | null {
  if (!out || typeof out !== "object" || !Array.isArray((out as { steps?: unknown }).steps))
    return "steps missing";
  const ids = new Set(map.controls.map((c) => c.id));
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
