/**
 * The fixed pipelines, as pure async functions over an injected model call. The web app passes a
 * Firebase AI Logic call; the spike and tests pass fakes or cached outputs.
 *
 * Teach 3: recipes (validated, one re-ask, invalid ones dropped).
 * Ask: match-and-fill (validated, one re-ask) → expand in code → recipe-mismatch guard →
 *      compose fallback if needed (validated, one re-ask, labelled) → rules R0–R7 → words.
 */
import { goalMentions, goalNamesOption, splitGoal } from "./goal";
import { canonicalizeMap } from "./map";
import {
  COMPOSE_SYSTEM,
  MAX_STEPS,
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

/** The model ran out of output room ("exceeded output limits", "truncated", MAX_TOKENS). */
export function isTruncation(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e);
  return /truncat|output limit|max_tokens|maximum.*tokens/i.test(m);
}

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
    // A truncated answer (output limit) is re-asked once, asking for the steps only.
    let text: string;
    try {
      text = await ask(system, p, schema);
    } catch (e) {
      if (attempt === 0 && isTruncation(e)) {
        last = `the answer was too long. Give the steps only, at most ${MAX_STEPS}`;
        continue;
      }
      throw e;
    }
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
  // Option and stepper lights (Cycles, Options, mode buttons, dials): when the goal names one of a
  // control's options, the answer must reach that option on it, and no other option of it.
  const reached = (id: string) =>
    steps.filter((s) => s.controlId === id && s.until).map((s) => (s.until ?? "").toLowerCase());
  const wrongOpt: string[] = [];
  const missingOpt: string[] = [];
  for (const x of map.controls.filter((x) => x.options.length > 0)) {
    const named = x.options.filter((o) => goalNamesOption(goal, o)).map((o) => o.toLowerCase());
    if (!named.length) continue;
    const got = reached(x.id).filter((u) => !/^\d+$/.test(u));
    const wrong = got.filter((u) => !named.includes(u));
    if (wrong.length) wrongOpt.push(`${x.label} → ${wrong.join(", ")}`);
    // Left out: no step reaches a named option here, and no other control reaches it either.
    for (const n of named) {
      const anywhere = steps.some((s) => (s.until ?? "").toLowerCase() === n);
      if (!anywhere && !got.includes(n)) missingOpt.push(`${n} on ${x.label}`);
    }
  }
  if (!extra.length && !absent.length && !wrongOpt.length && !missingOpt.length) return null;
  return [
    extra.length ? `presses ${extra.map((x) => x.label).join(", ")} (not asked)` : "",
    absent.length ? `leaves out ${absent.map((x) => x.label).join(", ")} (asked)` : "",
    wrongOpt.length ? `sets ${wrongOpt.join("; ")} (not asked)` : "",
    missingOpt.length ? `doesn't reach ${missingOpt.join(", ")} (asked)` : "",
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

async function answerOne(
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

/**
 * Ask for one goal. A goal with several instructions ("open settings, then go back") is split in
 * code into up to 3 ordered parts; each part is matched or composed on its own and the steps are
 * joined in order. A part that can't be worked out is named, never guessed.
 */
export async function answerGoal(
  map: PanelMap,
  goal: string,
  ask: AskJson,
  toggles: RuleToggles = {},
): Promise<Answer & { parts: string[] }> {
  const parts = splitGoal(goal);
  if (parts.length === 1) return { ...(await answerOne(map, goal, ask, toggles)), parts };
  const answers: Answer[] = [];
  for (const p of parts) answers.push(await answerOne(map, p, ask, toggles));
  const ok = answers.filter((a) => a.mode !== "none");
  const mode: Answer["mode"] = !ok.length
    ? "none"
    : answers.every((a) => a.mode === "recipe")
      ? "recipe"
      : "fallback";
  const steps = answers.flatMap((a) => a.steps);
  const failed = parts.filter((_, i) => answers[i]?.mode === "none");
  const errors = answers.map((a) => a.error).filter(Boolean);
  return {
    mode,
    parts,
    recipeId: answers.map((a) => a.recipeId ?? "-").join(" + "),
    fill: answers.find((a) => a.fill)?.fill ?? null,
    missing: answers.flatMap((a) => a.missing),
    mismatch:
      answers
        .map((a) => a.mismatch)
        .filter(Boolean)
        .join(" | ") || null,
    rawSteps: answers.flatMap((a) => a.rawSteps),
    steps,
    fired: [...new Set(answers.flatMap((a) => a.fired))],
    reasks: answers.reduce((n, a) => n + a.reasks, 0),
    words: [
      ...steps.map((s) => stepWords(map, s)),
      ...failed.map((p) => `I couldn't work out "${p}".`),
      ...(mode === "fallback" ? [FALLBACK_LABEL] : []),
      ...(mode === "none" ? ["I couldn't work that out. Try saying it another way."] : []),
      SAFETY_LINE,
    ],
    ...(errors.length ? { error: errors.join(" | ") } : {}),
  };
}
