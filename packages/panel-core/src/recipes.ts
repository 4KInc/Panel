/** Teach 3 (cloud, text): parameterised recipes written from the corrected map. */
import { nameForModel } from "./printed";
import { PARAMS, RECIPE_ACTIONS, type Control, type PanelMap, type Recipe } from "./types";

/**
 * 5f: recipes are written in 3 parallel parts of about 5 each, so one slow call doesn't hold up
 * the rest. Each part has a focus; together they cover what one 10–15 recipe call did.
 */
export interface RecipePart {
  readonly id: "programs" | "settings" | "extras";
  readonly focus: string;
}
export const RECIPE_PARTS: readonly RecipePart[] = [
  {
    id: "programs",
    focus:
      "the main programs, cycles or modes, and how to start, pause and stop them (the most common everyday uses)",
  },
  {
    id: "settings",
    focus:
      "setting a time, temperature, power level, number or printed option, and changing a setting",
  },
  {
    id: "extras",
    focus:
      "the extra functions: hold functions, locks, display, sound, clock, reset and any printed function the other two kinds don't cover",
  },
];

/** The owner's tasks dealt round-robin across the parts, so each one is asked for exactly once. */
export function tasksForPart(userTasks: readonly string[], part: RecipePart): string[] {
  const i = RECIPE_PARTS.findIndex((p) => p.id === part.id);
  return userTasks.filter((_, n) => n % RECIPE_PARTS.length === i);
}

/**
 * Merge the parts' recipes: first one wins on a repeated id or a repeated goal (same words), then
 * the code-written combo recipes are added once.
 */
export function mergeRecipeParts(map: PanelMap, parts: readonly (readonly Recipe[])[]): PanelMap {
  const ids = new Set<string>();
  const goals = new Set<string>();
  const recipes: Recipe[] = [];
  for (const list of parts)
    for (const r of list) {
      const goal = r.goal.toLowerCase().replace(/\s+/g, " ").trim();
      if (ids.has(r.id) || goals.has(goal)) continue;
      ids.add(r.id);
      goals.add(goal);
      recipes.push(r);
    }
  return withComboRecipes({ ...map, recipes });
}

export function recipesPrompt(
  map: PanelMap,
  userTasks: readonly string[] = [],
  part?: RecipePart,
): string {
  return [
    `Appliance: ${map.appliance}`,
    `Display now shows: ${map.display.currentValue ?? "no number"}${map.display.unit ? ` ${map.display.unit}` : ""}`,
    "Controls (id | label | kind | group | function | press/hold | hold function | options):",
    ...map.controls.map(
      (c) =>
        `${c.id} | ${nameForModel(c)} | ${c.kind} | ${c.group} | ${c.function} | ${c.pressMode}${c.holdSeconds ? ` ${c.holdSeconds}s` : ""} | ${c.holdFunction ?? "-"} | ${c.options.join(", ") || "-"}`,
    ),
    "",
    part
      ? `Write about 5 common tasks people do with this appliance as PARAMETERISED recipes, the way its owner's manual would. This part covers ${part.focus}; other parts cover the rest, so stay on this kind of task (fewer is fine if the panel has fewer).`
      : "Write 10–15 common tasks people do with this appliance as PARAMETERISED recipes, the way its owner's manual would.",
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
    "- required: true on a step the appliance needs even when the person doesn't mention that control (e.g. a Level step the cycle can't run without); otherwise leave it out. Steps for settings the task doesn't name are dropped.",
    "- Use only control ids from the list.",
    "- Combinations of a cycle button and an option button (cycle + option) are added by the app: don't write them.",
  ].join("\n");
}

export function recipesSchema(map: PanelMap): object {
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
                  required: { type: "boolean" },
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
export function cleanRecipes(map: PanelMap, recipes: Recipe[]): Recipe[] {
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

/** Why a recipe can't be expanded on the device, or null. Checked at Teach time (re-ask once). */
export function recipeProblem(map: PanelMap, r: Recipe): string | null {
  const kind = (id: string | undefined) => map.controls.find((c) => c.id === id)?.kind;
  for (const s of r.steps ?? []) {
    if (s.action === "set_number") {
      if (!s.param) return `${r.id}: set_number has no param`;
      if (kind(s.upId) !== "arrow_up" && kind(s.downId) !== "arrow_down")
        return `${r.id}: set_number needs upId (an arrow_up control) and downId (an arrow_down control)`;
    }
    if (
      (s.action === "press" || s.action === "hold" || s.action === "press_until") &&
      !kind(s.controlId)
    )
      return `${r.id}: ${s.action} needs a controlId from the list`;
    if (s.action === "press_until" && !s.until && s.param !== "option")
      return `${r.id}: press_until needs until`;
  }
  return null;
}

/** Validation for the recipes call (null = good). */
export function validateRecipes(map: PanelMap, out: unknown): string | null {
  const recipes = (out as { recipes?: unknown } | null)?.recipes;
  if (!Array.isArray(recipes)) return "recipes missing";
  if (recipes.length === 0) return "no recipes";
  const problems = (recipes as Recipe[])
    .map((r) => recipeProblem(map, r))
    .filter((p) => p !== null);
  return problems.length ? problems.join("; ") : null;
}

/** After the one re-ask: keep the recipes that can be expanded, drop the rest. */
export function dropInvalidRecipes(
  map: PanelMap,
  recipes: Recipe[],
): { kept: Recipe[]; dropped: string[] } {
  const kept: Recipe[] = [];
  const dropped: string[] = [];
  for (const r of recipes) {
    if (recipeProblem(map, r) === null) kept.push(r);
    else dropped.push(r.id);
  }
  return { kept, dropped };
}

/** A button that lights one of its printed choices: press it until the wanted one is lit. */
const isSelector = (c: Control) =>
  c.kind === "button" && c.options.length > 1 && !c.statusLight && !c.holdUnknown;

const slugOf = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

/**
 * Parameterised combo recipes for panels with selector buttons, written by code (not the model)
 * so every panel gets them: one per cycle selector × option selector, "run {option} with
 * <option>". Each press_until step reads its own button's choice from the goal, so one recipe
 * covers every cycle + option pair on that pair of buttons.
 */
export function comboRecipes(map: PanelMap): Recipe[] {
  const cycles = map.controls.filter((c) => isSelector(c) && c.group === "cycle");
  const extras = map.controls.filter((c) => isSelector(c) && c.group === "option");
  const starts = map.controls.filter((c) => c.group === "start" && !c.statusLight);
  const start = starts.length === 1 ? starts[0] : undefined;
  const out: Recipe[] = [];
  for (const cy of cycles)
    for (const ex of extras)
      out.push({
        id: `run_${slugOf(cy.id)}_with_${slugOf(ex.id)}`,
        goal: `run a {option} cycle with ${ex.options.join(" or ")}`,
        params: ["option"],
        options: [
          ...cy.options.map((label) => ({ label, controlId: cy.id })),
          ...ex.options.map((label) => ({ label, controlId: ex.id })),
        ],
        steps: [
          { action: "press_until", controlId: cy.id, until: "{option}" },
          { action: "press_until", controlId: ex.id, until: "{option}" },
          ...(start
            ? [
                start.pressMode === "hold"
                  ? {
                      action: "hold" as const,
                      controlId: start.id,
                      seconds: start.holdSeconds ?? 3,
                    }
                  : { action: "press" as const, controlId: start.id },
              ]
            : []),
        ],
      });
  return out;
}

/** The map's recipes plus any combo recipes it lacks (by id). Safe to run on a saved map. */
export function withComboRecipes(map: PanelMap): PanelMap {
  const have = new Set(map.recipes.map((r) => r.id));
  const add = comboRecipes(map).filter((r) => !have.has(r.id));
  return add.length ? { ...map, recipes: [...map.recipes, ...add] } : map;
}
