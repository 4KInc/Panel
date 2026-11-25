/**
 * The fixed pipelines, as pure async functions over an injected model call. The web app passes a
 * Firebase AI Logic call; the spike and tests pass fakes or cached outputs.
 *
 * Teach 3: recipes (validated, one re-ask, invalid ones dropped).
 * Ask: match-and-fill (validated, one re-ask) → expand in code → recipe-mismatch guard →
 *      compose fallback if needed (validated, one re-ask, labelled) → rules R0–R7 → words.
 */
import { goalMentions } from "./goal";
import { canonicalizeMap } from "./map";
import {
  COMPOSE_SYSTEM,
  composePrompt,
  composeSchema,
  MATCH_SYSTEM,
  matchPrompt,
  matchSchema,
  validateCompose,
  validateFill,
  type Fill,
} from "./match";
import {
  cleanRecipes,
  dropInvalidRecipes,
  recipesPrompt,
  recipesSchema,
  validateRecipes,
} from "./recipes";
import { applyRules, type RuleToggles } from "./rules";
import { byId, expandRecipe } from "./steps";
import type { Control, PanelMap, Recipe, Step } from "./types";
import { SAFETY_LINE, stepWords } from "./words";

/** One model call returning JSON text. `system` may be folded into the prompt by the caller. */
export type AskJson = (system: string, prompt: string, schema: object) => Promise<string>;

export const FALLBACK_LABEL = "Suggested steps — check the display.";

const parse = (t: string): unknown => JSON.parse(t.replace(/^```(?:json)?\s*|\s*```$/g, ""));

/** Call, validate in code, re-ask once with the reason. */
export async function askValid<T>(
  ask: AskJson,
  system: string,
  prompt: string,
  schema: object,
  validate: (o: unknown) => string | null,
): Promise<{ value: T | null; reasks: number; error?: string; last?: T }> {
  let last = "";
  let lastParsed: T | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    const p =
      attempt === 0
        ? prompt
        : `${prompt}\n\nYour previous answer was rejected: ${last}. Answer again, following the format exactly.`;
    // A failed call (network, model unavailable) propagates: the caller degrades calmly.
    const text = await ask(system, p, schema);
    let parsed: unknown;
    try {
      parsed = parse(text);
    } catch {
      last = "not valid JSON";
      continue;
    }
    const err = validate(parsed);
    if (!err) return { value: parsed as T, reasks: attempt };
    last = err;
    lastParsed = parsed as T;
  }
  return {
    value: null,
    reasks: 1,
    error: last,
    ...(lastParsed !== undefined ? { last: lastParsed } : {}),
  };
}

// ---------- Teach 3 ----------

export const RECIPES_SYSTEM =
  "You write the step-by-step tasks for an appliance's control panel, like its owner's manual. Answer with JSON only.";

export async function writeRecipes(
  map: PanelMap,
  ask: AskJson,
  userTasks: readonly string[] = [],
): Promise<{ map: PanelMap; reasks: number; dropped: string[]; error?: string }> {
  const r = await askValid<{ recipes: Recipe[] }>(
    ask,
    RECIPES_SYSTEM,
    recipesPrompt(map, userTasks),
    recipesSchema(map),
    (o) => validateRecipes(map, o),
  );
  // After a failed re-ask, keep whatever recipes of the last answer can be expanded.
  const raw: Recipe[] = r.value?.recipes ?? r.last?.recipes ?? [];
  const { kept, dropped } = dropInvalidRecipes(map, cleanRecipes(map, raw));
  return {
    map: canonicalizeMap({ ...map, recipes: kept }),
    reasks: r.reasks,
    dropped,
    ...(r.error ? { error: r.error } : {}),
  };
}

// ---------- Ask ----------

/** A cycle choice: one button or dial position that picks a whole program. */
const isCycleChoice = (x: Control) =>
  x.group === "cycle" &&
  (x.kind === "button" || x.kind === "dial_position") &&
  x.options.length === 0;

/**
 * Recipe-mismatch guard: an expanded recipe that presses a cycle the goal didn't name, or leaves
 * out a cycle the goal did name, is the wrong recipe → compose instead. Returns the reason or null.
 */
export function recipeMismatch(map: PanelMap, goal: string, steps: readonly Step[]): string | null {
  const used = new Set(steps.map((s) => s.controlId));
  const usedLabels = map.controls.filter((x) => used.has(x.id)).map((x) => x.label);
  const cycles = map.controls.filter(isCycleChoice);
  const extra = cycles.filter((x) => used.has(x.id) && !goalMentions(goal, x.label));
  // A named program is covered when a pressed control's label carries its words ("Cook" by "Cook Time").
  const absent = cycles.filter(
    (x) =>
      !used.has(x.id) &&
      goalMentions(goal, x.label) &&
      !usedLabels.some((l) => goalMentions(l, x.label)),
  );
  if (!extra.length && !absent.length) return null;
  return [
    extra.length ? `presses ${extra.map((x) => x.label).join(", ")} (not asked)` : "",
    absent.length ? `leaves out ${absent.map((x) => x.label).join(", ")} (asked)` : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export interface Answer {
  mode: "recipe" | "fallback" | "none";
  recipeId: string | null;
  fill: Fill | null;
  missing: string[];
  /** Why a matched recipe was rejected by the guard. */
  mismatch: string | null;
  rawSteps: Step[];
  steps: Step[];
  /** Plain-word steps, then the fallback label (if any), then the safety line. */
  words: string[];
  fired: string[];
  reasks: number;
  error?: string;
}

export async function answerGoal(
  map: PanelMap,
  goal: string,
  ask: AskJson,
  toggles: RuleToggles = {},
): Promise<Answer> {
  const a: Answer = {
    mode: "none",
    recipeId: null,
    fill: null,
    missing: [],
    mismatch: null,
    rawSteps: [],
    steps: [],
    words: [],
    fired: [],
    reasks: 0,
  };
  if (map.recipes.length) {
    const m = await askValid<Fill>(
      ask,
      MATCH_SYSTEM,
      matchPrompt(map, goal),
      matchSchema(map),
      (o) => validateFill(map, o),
    );
    a.reasks += m.reasks;
    a.fill = m.value;
    const recipe =
      m.value && m.value.recipeId !== "none"
        ? map.recipes.find((r) => r.id === m.value?.recipeId)
        : undefined;
    if (recipe && m.value) {
      const e = expandRecipe(map, recipe, m.value, goal);
      a.recipeId = recipe.id;
      a.missing = e.missing;
      a.mismatch = e.steps.length ? recipeMismatch(map, goal, e.steps) : null;
      if (e.missing.length === 0 && e.steps.length && !a.mismatch) {
        a.mode = "recipe";
        a.rawSteps = e.steps;
      }
    }
  }
  if (a.mode === "none") {
    const c = await askValid<{
      steps: { controlId: string; action: Step["action"]; times?: number }[];
    }>(ask, COMPOSE_SYSTEM, composePrompt(map, goal), composeSchema(map), (o) =>
      validateCompose(map, o),
    );
    a.reasks += c.reasks;
    if (c.value) {
      a.mode = "fallback";
      a.rawSteps = c.value.steps.map((s) => ({
        controlId: s.controlId,
        action: s.action,
        ...(s.times && s.times > 1 ? { times: s.times } : {}),
      }));
    } else a.error = c.error ?? "no valid answer";
  }
  const r = applyRules(map, goal, a.rawSteps, toggles);
  a.steps = r.steps.filter((s) => byId(map, s.controlId)); // never show a made-up control
  a.fired = r.fired;
  a.words = [
    ...a.steps.map((s) => stepWords(map, s)),
    ...(a.mode === "fallback" ? [FALLBACK_LABEL] : []),
    ...(a.mode === "none" ? ["I couldn't work that out. Try saying it another way."] : []),
    SAFETY_LINE,
  ];
  return a;
}
