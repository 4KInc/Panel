/**
 * The fixed pipelines, as pure async functions over an injected model call. The web app passes a
 * Firebase AI Logic call; the spike and tests pass fakes or cached outputs.
 *
 * Teach 3: recipes (validated, one re-ask, invalid ones dropped).
 * Ask: match-and-fill (validated, numbers only from the goal, one re-ask) → expand in code →
 *      recipe-mismatch guard → compose fallback if needed (validated, one re-ask, labelled; made-up
 *      digits → "Enter …", the goal's time and power typed in) → rules R0–R8 → no steps left →
 *      "can't do that" / "couldn't work that out", never a blank list → words.
 */
import { convertGoalUnits, noteUnits, unitLine, type UnitNote } from "./units";
import { vagueQuestion } from "./vague";
import { pairHold, withPairs } from "./holds";
import { namedArrows, stepperAnswer, stepperMatch } from "./steppers";
import { namesOf, panelMatches, usesWordFallback } from "./semantics";
import {
  contentWords,
  goalMentions,
  optionNamed,
  goalOverlaps,
  printedName,
  splitGoal,
} from "./goal";
import { canonicalizeMap } from "./map";
import { missingByLearned, missingFunction, noSubstitute } from "./missing";
import { lacksFunction, lacksLine, spinLine, type Lacks } from "./coverage";
import {
  COMPOSE_SYSTEM,
  MAX_STEPS,
  composePrompt,
  composeSchema,
  MATCH_SYSTEM,
  matchPrompt,
  matchSchema,
  fixComposedNumbers,
  sanitizeFill,
  usedFill,
  validateCompose,
  timelessCompose,
  timePickProblem,
  validateFill,
  type Fill,
} from "./match";
import {
  cleanRecipes,
  comboRecipes,
  dropInvalidRecipes,
  withComboRecipes,
  recipesPrompt,
  recipesSchema,
  validateRecipes,
  type RecipePart,
} from "./recipes";
import { applyRules, dialSpot, type RuleToggles } from "./rules";
import { byId, expandRecipe, SUPERLATIVE_UNTIL } from "./steps";
import type { AskQuestion, Control, PanelMap, Recipe, Step } from "./types";
import { safetyLine, stepWords } from "./words";

/** One model call returning JSON text. `system` may be folded into the prompt by the caller. */
export type AskJson = (system: string, prompt: string, schema: object) => Promise<string>;

/** The model ran out of output room ("exceeded output limits", "truncated", MAX_TOKENS). */
export function isTruncation(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e);
  return /truncat|output limit|max_tokens|maximum.*tokens/i.test(m);
}

export const FALLBACK_LABEL = "Suggested steps — check the display.";
/** The goal is something this panel doesn't do ("make toast" on a microwave). */
export const CANT_LINE = "This panel can't do that.";
/** No steps survived (or the model gave no valid answer): never a blank list shown as success. */
/** The goal names a function no control is: say so, never press something else. */
export const missingLine = (fn: string) => `I couldn't find a ${fn} button.`;
export const UNCLEAR_LINE =
  "I couldn't work that out for this panel. Try saying it another way, or pick one of the suggestions.";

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
  part?: RecipePart,
): Promise<{ map: PanelMap; reasks: number; dropped: string[]; error?: string }> {
  const r = await askValid<{ recipes: Recipe[] }>(
    ask,
    RECIPES_SYSTEM,
    recipesPrompt(map, userTasks, part),
    recipesSchema(map),
    (o) => validateRecipes(map, o),
  );
  // After a failed re-ask, keep whatever recipes of the last answer can be expanded.
  const raw: Recipe[] = r.value?.recipes ?? r.last?.recipes ?? [];
  const { kept, dropped } = dropInvalidRecipes(map, cleanRecipes(map, raw));
  return {
    map: withComboRecipes(canonicalizeMap({ ...map, recipes: kept })),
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

const CODE_WORD = /\b(code|pin|passcode|password|combination)\b/i;
const BARE_NUMBER =
  /(?<![\d:.,])\d{3,}(?![\d:.,])(?!\s*(?:°|%|degrees?\b|deg\b|minutes?\b|mins?\b|seconds?\b|secs?\b|hours?\b|hrs?\b|grams?\b|g\b|kg\b|lbs?\b|pounds?\b|oz\b|ml\b|l\b|watts?\b|w\b|f\b|c\b))/gi;

/**
 * A code the goal gives to type on the keypad ("enter the code 1234"): a number said to be a code
 * (PIN, password, combination), or one of 4 or more digits with no unit and no colon, when the
 * panel has a key for each of its digits. Null otherwise.
 */
export function goalCode(map: PanelMap, goal: string): string | null {
  const keys = new Set(
    map.controls.filter((c) => c.kind === "keypad_digit").map((c) => c.label.trim()),
  );
  for (const m of goal.matchAll(BARE_NUMBER)) {
    const n = m[0];
    if ((CODE_WORD.test(goal) || n.length >= 4) && [...n].every((d) => keys.has(d))) return n;
  }
  return null;
}

/**
 * Recipe-mismatch guard: an expanded recipe that presses a cycle the goal didn't name, or leaves
 * out a cycle the goal did name, is the wrong recipe → compose instead. Returns the reason or null.
 */
export function recipeMismatch(map: PanelMap, goal: string, steps: readonly Step[]): string | null {
  const used = new Set(steps.map((s) => s.controlId));
  const usedLabels = map.controls.filter((x) => used.has(x.id)).map((x) => x.label);
  const cycles = map.controls.filter(isCycleChoice);
  // A button followed by a number (Power Level → 5, Defrost Weight/Time → enter) is asked when
  // the goal names part of it ("half power", "defrost chicken").
  const takesNumber = (id: string) =>
    steps.some((s, i) => {
      const next = steps[i + 1];
      return (
        s.controlId === id &&
        next !== undefined &&
        (next.action === "enter" || byId(map, next.controlId)?.kind === "keypad_digit")
      );
    });
  const extra = cycles.filter(
    (x) =>
      used.has(x.id) &&
      !goalMentions(goal, x.label) &&
      !(takesNumber(x.id) && goalOverlaps(goal, x.label)),
  );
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
    const used = new Set(steps.map((s) => s.controlId));
    const all = x.options
      .filter((o) => optionNamed(map, goal, x, o, used))
      .map((o) => o.toLowerCase());
    // "More Dry" named also names "Dry": keep only the most specific.
    const named = all.filter((o) => !all.some((p) => p !== o && p.includes(o)));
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
  // A control the goal names by its whole label ("turn the display off" → Display On/Off) must be
  // used when the recipe uses none of the controls the goal names (the mute task is not it).
  const named = map.controls.filter(
    (x) =>
      !["start", "cancel", "keypad"].includes(x.group) &&
      contentWords(printedName(x.label)).size > 0 &&
      goalMentions(goal, printedName(x.label)) &&
      !usedLabels.some((l) => goalMentions(l, printedName(x.label))),
  );
  const unnamed =
    named.length > 0 && !named.some((x) => used.has(x.id))
      ? named.filter((x) => !absent.includes(x))
      : [];
  // A code the goal gives must be typed: a recipe that never touches the keypad is the wrong one
  // ("Hold Lock for 3 seconds" for "enter the code 1234").
  const code = goalCode(map, goal);
  const skipsCode =
    code !== null &&
    !steps.some((s) => s.action === "enter" || byId(map, s.controlId)?.kind === "keypad_digit");
  if (
    !extra.length &&
    !absent.length &&
    !unnamed.length &&
    !wrongOpt.length &&
    !missingOpt.length &&
    !skipsCode
  )
    return null;
  return [
    unnamed.length
      ? `leaves out ${unnamed.map((x) => printedName(x.label)).join(", ")} (named)`
      : "",
    extra.length ? `presses ${extra.map((x) => x.label).join(", ")} (not asked)` : "",
    absent.length ? `leaves out ${absent.map((x) => x.label).join(", ")} (asked)` : "",
    wrongOpt.length ? `sets ${wrongOpt.join("; ")} (not asked)` : "",
    missingOpt.length ? `doesn't reach ${missingOpt.join(", ")} (asked)` : "",
    skipsCode ? `doesn't enter the code ${code} (asked)` : "",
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
  /** Why there are no steps: the panel can't do it, or it couldn't be worked out. Null with steps. */
  noAnswer?: "cant" | "unclear" | "missing" | null;
  /** noAnswer "missing": the function the goal names that no control is ("keep warm"). */
  missingFunction?: string;
  /** noAnswer "cant" from code: the job nothing on the appliance does ("dry"), and what to try. */
  lacks?: Lacks;
  /** One short question when a step was dropped instead of guessed (a dial with no position). */
  questions?: AskQuestion[];
  /** Values the goal gave in the other unit, converted to the panel's own (2e). */
  unitNotes?: UnitNote[];
  /** Plain-word steps, then the fallback label (if any), then the safety line. */
  words: string[];
  fired: string[];
  reasks: number;
  error?: string;
}

/**
 * A two-choice goal ("run a quick cycle with heat dry") when the model picked no saved task: the one
 * code-written combo recipe whose cycle button and option button each have exactly one choice the
 * goal names. Decided in code, so it is the same on the device and in the cloud (a cloud model read
 * the combo's single {option} slot strictly and said "none"). Null unless exactly one combo fits.
 */
export function comboPick(map: PanelMap, goal: string): { recipe: Recipe; fill: Fill } | null {
  const hits: { recipe: Recipe; fill: Fill }[] = [];
  for (const recipe of comboRecipes(map)) {
    const [cy, ex] = [recipe.steps[0]?.controlId, recipe.steps[1]?.controlId];
    const named = (id: string | undefined) => {
      const x = id ? byId(map, id) : undefined;
      return x
        ? recipe.options.filter((o) => o.controlId === id && optionNamed(map, goal, x, o.label))
        : [];
    };
    const cycle = named(cy);
    const extra = named(ex);
    if (cycle.length === 1 && extra.length === 1 && cycle[0])
      hits.push({ recipe, fill: { recipeId: recipe.id, option: cycle[0].label } });
  }
  return hits.length === 1 ? (hits[0] ?? null) : null;
}

async function answerOne(
  map: PanelMap,
  asked: string,
  ask: AskJson,
  toggles: RuleToggles = {},
): Promise<Answer> {
  // The panel keeps its own units: a value in the other unit is converted first, and said (2e).
  const units = convertGoalUnits(map, asked);
  const goal = units.goal;
  const a: Answer = {
    mode: "none",
    recipeId: null,
    fill: null,
    missing: [],
    mismatch: null,
    rawSteps: [],
    steps: [],
    noAnswer: null,
    words: [],
    fired: [],
    reasks: 0,
  };
  let composedNothing = false;
  // Controls without the Scan's roles (an old map) use word checks: said in the log.
  if (usesWordFallback(map)) a.fired.push("word fallback: controls without roles");
  // The goal asks for a job nothing on this appliance does ("quick dry" on a washer): can't-do,
  // naming the job, never a stand-in program. Decided in code, before any model call.
  const lacks = lacksFunction(map, goal);
  if (lacks) {
    a.noAnswer = "cant";
    a.lacks = lacks;
    a.fired.push(`can't: no ${lacks.fn}`);
    a.words = answerWords(map, [], "none", "cant", [], [], undefined, lacks);
    return a;
  }
  // The goal names a function no control is (keep warm on an air fryer whose presets weren't read):
  // no answer, never Power or Start as a stand-in. Decided in code, before any model call.
  const absent = missingFunction(map, goal);
  // Learned words and the safety floor joined: logged when the floor changed what the learned words
  // alone would say.
  if (Boolean(absent) !== Boolean(missingByLearned(map, goal)))
    a.fired.push("safety floor: missing button");
  if (absent) {
    a.noAnswer = "missing";
    a.missingFunction = absent;
    a.fired.push("no control for the named function");
    a.words = answerWords(map, [], "none", "missing", [], [], absent);
    return a;
  }
  // A two-button hold the goal asks for ("lock the controls"): both buttons, decided in code.
  const pair = pairHold(map, goal);
  if (pair) {
    a.mode = "recipe";
    a.rawSteps = [pair];
    a.steps = [pair];
    a.fired.push("two-button hold");
    a.words = answerWords(map, a.steps, a.mode, null);
    return a;
  }
  // A goal on a named arrow pair ("set the fridge to 36 degrees", "make the freezer colder").
  const stepped = stepperAnswer(map, goal);
  if (stepped) {
    if (stepperMatch(map, goal)?.floor) a.fired.push("safety floor: arrow pair");
    a.mode = "recipe";
    a.rawSteps = stepped;
    const n = noteUnits(stepped, units.notes);
    a.steps = n.steps;
    if (units.notes.length) a.unitNotes = units.notes;
    a.fired.push("arrow pair the goal names");
    a.words = answerWords(map, a.steps, a.mode, null);
    if (n.unplaced.length) a.words.splice(a.steps.length, 0, ...n.unplaced.map(unitLine));
    return a;
  }
  // A goal that only says what kind of job ("wash my clothes"): one short question, never a guess.
  const vague = vagueQuestion(map, goal);
  if (vague) {
    a.questions = [vague];
    a.fired.push("vague goal: one question");
    a.words = answerWords(map, [], "none", null, [], a.questions);
    return a;
  }
  if (map.recipes.length) {
    const m = await askValid<Fill>(
      ask,
      MATCH_SYSTEM,
      matchPrompt(map, goal),
      matchSchema(map),
      (o) => validateFill(map, o, goal) ?? timePickProblem(map, goal, o),
    );
    a.reasks += m.reasks;
    // After a failed re-ask over made-up numbers only, keep the pick and drop those numbers.
    // A fixed-time task that contradicts the goal's time is never kept, even after the re-ask.
    const keep = (x: Fill) =>
      validateFill(map, x) === null && (x.recipeId === "none" || !timePickProblem(map, goal, x));
    const fill = m.value ?? (m.last && keep(m.last) ? sanitizeFill(m.last, goal) : null);
    a.fill = fill ? sanitizeFill(usedFill(map, fill), goal) : null;
    const recipe =
      a.fill && a.fill.recipeId !== "none"
        ? map.recipes.find((r) => r.id === a.fill?.recipeId)
        : undefined;
    if (recipe && a.fill) {
      const e = expandRecipe(map, recipe, a.fill, goal);
      a.recipeId = recipe.id;
      a.missing = e.missing;
      a.mismatch = e.steps.length ? recipeMismatch(map, goal, e.steps) : null;
      if (e.missing.length === 0 && e.steps.length && !a.mismatch) {
        a.mode = "recipe";
        a.rawSteps = e.steps;
      }
    }
  }
  // No saved task fit (the model said "none" or gave no valid pick): a two-choice goal still uses
  // the panel's combo recipe before composing from the buttons.
  if (a.mode === "none" && (!a.fill || a.fill.recipeId === "none")) {
    const pick = comboPick(map, goal);
    if (pick) {
      const e = expandRecipe(map, pick.recipe, pick.fill, goal);
      const mismatch = e.steps.length ? recipeMismatch(map, goal, e.steps) : null;
      if (e.missing.length === 0 && e.steps.length && !mismatch) {
        a.mode = "recipe";
        a.recipeId = pick.recipe.id;
        a.fill = pick.fill;
        a.rawSteps = e.steps;
        a.fired.push("comboPick");
      }
    }
  }
  if (a.mode === "none") {
    const c = await askValid<{
      possible?: boolean;
      steps: { controlId: string; action: Step["action"]; times?: number }[];
    }>(
      ask,
      COMPOSE_SYSTEM,
      composePrompt(map, goal),
      composeSchema(map),
      (o) => validateCompose(map, o) ?? timelessCompose(map, goal, o),
    );
    a.reasks += c.reasks;
    // The model's own verdict: this appliance can't do the goal at all, or it found no steps.
    if (c.value && (c.value.possible === false || c.value.steps.length === 0))
      composedNothing = true;
    else if (c.value) {
      a.mode = "fallback";
      const fixed = fixComposedNumbers(
        map,
        goal,
        c.value.steps.map((s) => ({
          controlId: s.controlId,
          action: s.action,
          ...(s.times && s.times > 1 ? { times: s.times } : {}),
        })),
      );
      a.rawSteps = fixed.steps;
      a.fired.push(...fixed.fired);
    } else a.error = c.error ?? "no valid answer";
  }
  const r = applyRules(map, goal, a.rawSteps, toggles);
  a.steps = r.steps.filter((s) => byId(map, s.controlId)); // never show a made-up control
  a.fired.push(...r.fired);
  // A named function is pressed with its own button, never a stand-in.
  const own = noSubstitute(map, goal, a.steps);
  a.steps = withPairs(map, own.steps);
  a.fired.push(...own.fired);
  if (r.questions?.length) a.questions = r.questions;
  // Said where the value appears ("until the display shows 20 °C (68 °F)"), else on its own line.
  const noted = noteUnits(a.steps, units.notes);
  a.steps = noted.steps;
  if (units.notes.length) a.unitNotes = units.notes;
  // An answer (matched or composed) that only types an unknown amount and presses Start or Cancel,
  // for a goal that shares no word with this panel ("make toast"), is not an answer: the panel
  // can't do it.
  if (a.steps.length > 0 && genericOnly(map, a.steps) && !panelSpeaks(map, goal)) {
    a.fired.push("only generic steps for a goal this panel doesn't mention");
    a.steps = [];
    composedNothing = true;
  }
  // Never a blank list shown as an answer: no steps left means no answer, said plainly.
  if (a.steps.length === 0) {
    if (a.mode !== "none") a.fired.push("no steps left after the rules");
    a.mode = "none";
    // Never "can't" for a goal that names what a control sets (the fridge's own arrows).
    // "Can't" only when nothing on the panel is called or offers what the goal names.
    // Both checks must agree nothing matches: the learned words and the safety floor's.
    const step = stepperMatch(map, goal);
    a.noAnswer = composedNothing && !panelMatches(map, goal) && !step ? "cant" : "unclear";
    if (composedNothing && !panelMatches(map, goal) && step?.floor)
      a.fired.push("safety floor: not can't-do");
  }
  a.words = answerWords(map, a.steps, a.mode, a.noAnswer, [], a.questions);
  if (a.steps.length && noted.unplaced.length)
    a.words.splice(a.steps.length, 0, ...noted.unplaced.map(unitLine));
  return a;
}

/** Every step is an "Enter …" or a Start / Cancel press: nothing specific to the goal. */
function genericOnly(map: PanelMap, steps: readonly Step[]): boolean {
  return steps.every((s) => {
    if (s.action === "enter") return true;
    const g = byId(map, s.controlId)?.group;
    return g === "start" || g === "cancel";
  });
}

/** Does the goal share a word with anything on this panel (labels, jobs, options, saved tasks)? */
function panelSpeaks(map: PanelMap, goal: string): boolean {
  const g = contentWords(goal);
  const vocab = [
    map.appliance,
    ...map.controls.flatMap((c) => [...namesOf(c), c.function, ...c.options]),
    ...map.recipes.map((r) => r.goal),
  ];
  if (vocab.some((t) => [...contentWords(t)].some((w) => g.has(w)))) return true;
  // Short labels ("A", "Hi") count when the goal uses the whole label as a word.
  const words = new Set(goal.toLowerCase().split(/[^a-z0-9]+/));
  return map.controls.some((c) => words.has(printedName(c.label).toLowerCase()));
}

/**
 * The answer as read aloud: each step says the English name and, when the printed text is in
 * another language or script, where to look ("Press Heat (the button marked with Chinese
 * characters)"). The other lines are read as shown.
 */
export function spokenWords(map: PanelMap, a: Pick<Answer, "steps" | "words">): string[] {
  return a.words.map((w, i) => {
    const s = a.steps[i];
    return s ? stepWords(map, s, "speech") : w;
  });
}

/** Plain-word steps, then the fallback label or the no-answer line, then the safety line. */
function answerWords(
  map: PanelMap,
  steps: readonly Step[],
  mode: Answer["mode"],
  noAnswer: Answer["noAnswer"],
  failed: readonly string[] = [],
  questions: readonly AskQuestion[] = [],
  missing?: string,
  lacks?: Lacks,
  lacking: ReadonlyMap<string, Lacks> = new Map(),
): string[] {
  const doesnt = (l: Lacks) => [lacksLine(map.appliance, l), ...(l.spin ? [spinLine(l.spin)] : [])];
  return [
    ...steps.map((s) => stepWords(map, s)),
    ...questions.map((q) => q.text),
    ...failed.flatMap((p) => {
      const l = lacking.get(p);
      return l ? doesnt(l) : [`I couldn't work out "${p}".`];
    }),
    ...(mode === "fallback" ? [FALLBACK_LABEL] : []),
    ...(noAnswer === "cant"
      ? lacks
        ? doesnt(lacks)
        : [CANT_LINE]
      : noAnswer === "unclear"
        ? [UNCLEAR_LINE]
        : noAnswer === "missing"
          ? [missingLine(missing ?? "")]
          : []),
    safetyLine(map, steps),
  ];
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
  // Arrow pairs named after what they set ("Freezer ▲"), on maps saved before this too.
  map = namedArrows(map);
  const parts = splitGoal(goal);
  if (parts.length === 1)
    return { ...withSuperlative(map, goal, await answerOne(map, goal, ask, toggles)), parts };
  const answers: Answer[] = [];
  for (const p of parts)
    answers.push(withSuperlative(map, p, await answerOne(map, p, ask, toggles)));
  const ok = answers.filter((a) => a.mode !== "none");
  const mode: Answer["mode"] = !ok.length
    ? "none"
    : answers.every((a) => a.mode === "recipe")
      ? "recipe"
      : "fallback";
  const steps = answers.flatMap((a) => a.steps);
  // One question per control across the parts.
  const questions = answers
    .flatMap((a) => a.questions ?? [])
    .filter((q, i, all) => !q.controlId || all.findIndex((x) => x.controlId === q.controlId) === i);
  const failed = parts.filter((_, i) => answers[i]?.mode === "none");
  const errors = answers.map((a) => a.error).filter(Boolean);
  const absent = answers.find((a) => a.noAnswer === "missing")?.missingFunction;
  // A part asking for a job the appliance doesn't do is said as that ("This washer doesn't dry.").
  const lacking = new Map<string, Lacks>();
  parts.forEach((p, i) => {
    const l = answers[i]?.lacks;
    if (l) lacking.set(p, l);
  });
  const lacks = answers.find((a) => a.lacks)?.lacks;
  const noAnswer: Answer["noAnswer"] =
    mode !== "none"
      ? null
      : absent
        ? "missing"
        : answers.every((a) => a.noAnswer === "cant")
          ? "cant"
          : "unclear";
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
    noAnswer,
    fired: [...new Set(answers.flatMap((a) => a.fired))],
    reasks: answers.reduce((n, a) => n + a.reasks, 0),
    words: answerWords(
      map,
      steps,
      mode,
      noAnswer,
      mode === "none" ? [] : failed,
      questions,
      absent,
      noAnswer === "cant" ? lacks : undefined,
      lacking,
    ),
    ...(noAnswer === "missing" && absent ? { missingFunction: absent } : {}),
    ...(lacks && (noAnswer === "cant" || mode !== "none") ? { lacks } : {}),
    ...(questions.length ? { questions } : {}),
    ...(errors.length ? { error: errors.join(" | ") } : {}),
  };
}

const SUPERLATIVE =
  /\b(highest|lowest|max|maximum|min|minimum|fastest|slowest|strongest|quietest|turbo)\b/i;
const SUPERLATIVE_LOW = /\b(lowest|min|minimum|slowest|quietest)\b/i;

/**
 * A button that steps through levels each press (fan speed, power level, intensity), not one
 * that turns something on or off.
 */
export function cyclesLevels(c: Control): boolean {
  if (c.kind !== "button") return false;
  const fn = (c.function ?? "").toLowerCase();
  if (/\b(on\/off|on or off|turn on|turn off|start|pause)\b/.test(fn)) return false;
  const text = `${c.label} ${c.meaning ?? ""} ${fn} ${c.group}`.toLowerCase();
  return (
    /\b(speed|speeds|level|levels|intensity|strength)\b/.test(text) ||
    /\bfan\b/.test(`${c.label} ${c.meaning ?? ""}`.toLowerCase())
  );
}

/** The lights that show a cycling button's level (two or more), e.g. four fan-speed dots. */
function levelLights(map: PanelMap, c: Control): number {
  return map.controls.filter(
    (x) =>
      x.id !== c.id &&
      x.statusLight &&
      (x.group === c.group ||
        /\b(speed|level|fan)\b/i.test(`${x.label} ${x.meaning ?? ""} ${x.function ?? ""}`)),
  ).length;
}

/**
 * "Highest fan speed" on a button that cycles levels: never a single press. "Press Fan until the
 * highest (lowest) setting is shown", or "until the last light is lit" when level lights show it.
 */
export function superlativeSteps(map: PanelMap, goal: string, steps: readonly Step[]): Step[] {
  if (!SUPERLATIVE.test(goal)) return [...steps];
  const low = SUPERLATIVE_LOW.test(goal);
  return steps.map((s) => {
    const c = byId(map, s.controlId);
    if (s.action !== "press" || !c || !cyclesLevels(c)) return s;
    const until = low
      ? SUPERLATIVE_UNTIL.lowest
      : levelLights(map, c) >= 2
        ? SUPERLATIVE_UNTIL.lastLight
        : SUPERLATIVE_UNTIL.highest;
    return { controlId: s.controlId, action: "press_until", until };
  });
}

function withSuperlative(map: PanelMap, goal: string, a: Answer): Answer {
  const steps = superlativeSteps(map, goal, a.steps);
  if (steps.every((s, i) => s === a.steps[i])) return a;
  return {
    ...a,
    steps,
    words: answerWords(map, steps, a.mode, a.noAnswer, [], a.questions ?? [], a.missingFunction),
  };
}

/**
 * The person tapped a choice for a question ("Cottons" for "Which cycle should the dial be on?"):
 * add that dial step where it belongs (right after Power) and drop the question. A choice that
 * isn't one of the question's printed positions changes nothing.
 */
export function chooseAnswer<A extends Answer>(
  map: PanelMap,
  answer: A,
  index: number,
  choice: string,
): A {
  const q = answer.questions?.[index];
  if (!q?.controlId || !q.choices?.includes(choice) || !byId(map, q.controlId)) return answer;
  const spot = dialSpot(map, answer.steps);
  const steps: Step[] = [
    ...answer.steps.slice(0, spot),
    { controlId: q.controlId, action: "turn_to", until: choice },
    ...answer.steps.slice(spot),
  ];
  const questions = answer.questions?.filter((_, i) => i !== index) ?? [];
  const mode = answer.mode === "none" ? "fallback" : answer.mode;
  const out: A = { ...answer, steps, mode, noAnswer: null };
  if (questions.length) out.questions = questions;
  else delete out.questions;
  out.words = answerWords(map, steps, mode, null, [], questions);
  return out;
}
