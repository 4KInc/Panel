/**
 * Flipped hybrid design: the cloud does the vision ONCE (T1 panel map, T3 label transcription);
 * the device then reasons offline over the stored text result (T2). Pure functions only — the
 * page lives in flippedUi.ts.
 */
import { controlMatch, ingredientFound, norm, phraseFound, tokens } from "./score";

// ======================= T1: panel map (cloud vision) =======================

export const CONTROL_KINDS = [
  "button",
  "dial-position",
  "slider",
  "arrow",
  "keypad-digit",
] as const;

export const T1_SCHEMA = {
  type: "object",
  properties: {
    appliance: { type: "string" },
    visibleModelText: { type: "string" },
    controls: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          label: { type: "string" },
          kind: { type: "string", enum: [...CONTROL_KINDS] },
          function: { type: "string" },
          box: {
            type: "object",
            properties: {
              x: { type: "number" },
              y: { type: "number" },
              w: { type: "number" },
              h: { type: "number" },
            },
            required: ["x", "y", "w", "h"],
          },
        },
        required: ["id", "label", "kind", "function", "box"],
      },
    },
    recipes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          goal: { type: "string" },
          steps: {
            type: "array",
            items: {
              type: "object",
              properties: {
                controlId: { type: "string" },
                action: { type: "string" },
                note: { type: "string" },
              },
              required: ["controlId", "action"],
            },
          },
        },
        required: ["goal", "steps"],
      },
    },
  },
  required: ["appliance", "visibleModelText", "controls", "recipes"],
};

export const T1_PROMPT = [
  "This photo shows the controls of a home appliance or device. Build a control map.",
  "appliance: what it is (e.g. over-the-range microwave, front-load washer).",
  'visibleModelText: brand and any model number printed on it, verbatim; "" if none.',
  "controls: EVERY control you can see. One entry per button, per dial position, per slider position group, per arrow, per keypad digit.",
  "- id: short unique snake_case id (e.g. start_pause, dial_quick_wash, digit_1).",
  "- label: the text printed on or next to it, VERBATIM (keep its line breaks as a space). If it has only an icon, give the icon's common name in brackets, e.g. [Home].",
  "- kind: button | dial-position | slider | arrow | keypad-digit.",
  "- function: what it does, at most 8 words.",
  "- box: its position as fractions 0–1 of the image (x, y = top-left corner; w, h = size).",
  "Do not include controls that are not visible in this photo.",
  "recipes: about 15 common tasks people do with this appliance. Each step's controlId MUST be one of the ids above; action is press, hold, turn to, slide to, or enter; note is optional and short.",
].join("\n");

/** Round 3: the map without example tasks (T2 no longer needs them to be right). */
export const T1_SCHEMA_NO_RECIPES = {
  type: "object",
  properties: {
    appliance: T1_SCHEMA.properties.appliance,
    visibleModelText: T1_SCHEMA.properties.visibleModelText,
    controls: T1_SCHEMA.properties.controls,
  },
  required: ["appliance", "visibleModelText", "controls"],
};
export const T1_PROMPT_NO_RECIPES = T1_PROMPT.split("\n")
  .filter((l) => !l.startsWith("recipes:"))
  .join("\n");

/** Round 3: Gemini's native box format, [ymin, xmin, ymax, xmax] on 0–1000. */
const BOX2D_ITEM = {
  ...T1_SCHEMA_NO_RECIPES.properties.controls.items,
  properties: {
    ...Object.fromEntries(
      Object.entries(T1_SCHEMA_NO_RECIPES.properties.controls.items.properties).filter(
        ([k]) => k !== "box",
      ),
    ),
    box_2d: { type: "array", items: { type: "integer" }, minItems: 4, maxItems: 4 },
  },
  required: ["id", "label", "kind", "function", "box_2d"],
};
export const T1_SCHEMA_BOX2D = {
  ...T1_SCHEMA_NO_RECIPES,
  properties: {
    ...T1_SCHEMA_NO_RECIPES.properties,
    controls: { type: "array", items: BOX2D_ITEM },
  },
};
export const T1_PROMPT_BOX2D = T1_PROMPT_NO_RECIPES.split("\n")
  .map((l) =>
    l.startsWith("- box:")
      ? "- box_2d: its bounding box as [ymin, xmin, ymax, xmax], normalized to 0–1000."
      : l,
  )
  .join("\n");

/** box_2d with example tasks (recipes) back in; `count` sets how many the prompt asks for. */
export function t1Box2dWithRecipes(count: number): { prompt: string; schema: object } {
  return {
    prompt: T1_PROMPT.split("\n")
      .map((l) =>
        l.startsWith("- box:")
          ? "- box_2d: its bounding box as [ymin, xmin, ymax, xmax], normalized to 0–1000."
          : l.replace("about 15 common tasks", `about ${count} common tasks`),
      )
      .join("\n"),
    schema: {
      ...T1_SCHEMA_BOX2D,
      properties: { ...T1_SCHEMA_BOX2D.properties, recipes: T1_SCHEMA.properties.recipes },
      required: [...T1_SCHEMA_BOX2D.required, "recipes"],
    },
  };
}

/** Convert box_2d controls into the map's 0–1 {x, y, w, h} boxes. */
export function fromBox2d(raw: {
  appliance: string;
  visibleModelText: string;
  controls: (Omit<MapControl, "box"> & { box_2d: number[] })[];
  recipes?: MapRecipe[];
}): PanelMap {
  return {
    appliance: raw.appliance,
    visibleModelText: raw.visibleModelText,
    recipes: raw.recipes ?? [],
    controls: raw.controls.map(({ box_2d, ...c }) => {
      const [y0 = 0, x0 = 0, y1 = 0, x1 = 0] = box_2d;
      return {
        ...c,
        box: { x: x0 / 1000, y: y0 / 1000, w: (x1 - x0) / 1000, h: (y1 - y0) / 1000 },
      };
    }),
  };
}

/**
 * Round 4, call 2: given the fast map's controls (no image), write example tasks. Generic product
 * guidance only; the scored goals are never shown to this call.
 */
export function recipesPrompt(map: PanelMap): string {
  return [
    `Appliance: ${map.appliance}${map.visibleModelText ? ` (${map.visibleModelText})` : ""}`,
    "Controls on its panel (id | label | kind | function):",
    ...map.controls.map((c) => `${c.id} | ${c.label} | ${c.kind} | ${c.function}`),
    "",
    "Write about 15 common tasks people do with this appliance, as exact control sequences, the way its owner's manual would.",
    "- Each step's controlId MUST be one of the ids above; action is press, hold, turn to, slide to, or enter.",
    "- Include Power first if the appliance has a power button and needs it.",
    "- Include a step for every setting the task names (temperature or heat, soil, spin, power level, time, cycle or mode).",
    "- On a number keypad, one step per digit (1:30 is 1, 3, 0). Use +/- or arrow presses where there is no keypad.",
    "- End with the start control if one is needed to begin.",
    "- Only use hold where the panel says Hold, and never for a lock unless the task is locking.",
  ].join("\n");
}

export function recipesSchema(map: PanelMap): object {
  return {
    type: "object",
    properties: {
      recipes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            goal: { type: "string" },
            steps: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  controlId: { type: "string", enum: map.controls.map((c) => c.id) },
                  action: { type: "string" },
                  note: { type: "string" },
                },
                required: ["controlId", "action"],
              },
            },
          },
          required: ["goal", "steps"],
        },
      },
    },
    required: ["recipes"],
  };
}

/** Overlap of two boxes (intersection over union), 0–1. */
export function iou(a: MapControl["box"], b: MapControl["box"]): number {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const inter = ix * iy;
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Low thinking sometimes returns box coordinates on Gemini's native 0–1000 scale instead of the
 * 0–1 fractions asked for, even mixing scales inside one box. Any value above 1 is read as /1000.
 * Returns the fixed map and how many values were rescaled.
 */
export function normalizeBoxes(map: PanelMap): { map: PanelMap; rescaled: number } {
  let rescaled = 0;
  const fix = (v: number) => {
    if (v <= 1) return v;
    rescaled++;
    return v / 1000;
  };
  const controls = map.controls.map((c) => ({
    ...c,
    box: { x: fix(c.box.x), y: fix(c.box.y), w: fix(c.box.w), h: fix(c.box.h) },
  }));
  return { map: { ...map, controls }, rescaled };
}

/**
 * Share of the baseline's controls (whose boxes were rated good) that the variant places in the
 * same spot: same label, boxes overlapping at IoU ≥ 0.5. A proxy for "boxes still good".
 */
export function boxAgreement(variant: PanelMap, baseline: PanelMap): number {
  if (!baseline.controls.length) return 0;
  let same = 0;
  for (const b of baseline.controls) {
    // Same words in any order ("1-12 hrs Delay Start" = "Delay Start 1-12 hrs").
    const norm = (l: string) => l.toLowerCase().split(/\s+/).filter(Boolean).sort().join(" ");
    const v = variant.controls.find((c) => norm(c.label) === norm(b.label));
    if (v && iou(v.box, b.box) >= 0.5) same++;
  }
  return same / baseline.controls.length;
}

export interface MapControl {
  id: string;
  label: string;
  kind: string;
  function: string;
  box: { x: number; y: number; w: number; h: number };
}
export interface MapRecipe {
  goal: string;
  steps: { controlId: string; action: string; note?: string }[];
}
export interface PanelMap {
  appliance: string;
  visibleModelText: string;
  controls: MapControl[];
  recipes: MapRecipe[];
}

export interface Checklist {
  required: readonly string[];
  alsoOk: readonly string[];
}

const SYSTEM_SWITCH = "SYSTEM switch to HEAT";

/** Does a map control correspond to a checklist entry? Uses the tolerant panel matcher both ways. */
export function entryMatches(entry: string, label: string): boolean {
  if (tokens(entry).join(" ") === "system switch") {
    const t = new Set(tokens(label));
    return t.has("system") || (t.has("cool") && t.has("heat"));
  }
  return controlMatch(entry, label) || controlMatch(label, entry);
}

/** Recall of the required controls; at least this much → "right controls" for the photo. */
export const T1_RECALL_BAR = 0.8;

export interface T1Score {
  readonly recall: number;
  readonly missing: readonly string[];
  readonly invented: readonly string[];
  readonly goalControlsPresent: boolean;
  readonly missingGoalControls: readonly string[];
  readonly rightControls: boolean;
  readonly badRecipeRefs: number;
}

export function scoreT1(
  map: PanelMap,
  checklist: Checklist,
  goalExpected: readonly string[],
): T1Score {
  const labels = map.controls.map((c) => c.label);
  const missing = checklist.required.filter((e) => !labels.some((l) => entryMatches(e, l)));
  const all = [...checklist.required, ...checklist.alsoOk];
  const invented = labels.filter(
    (l) => tokens(l).length > 0 && !all.some((e) => entryMatches(e, l)),
  );
  const missingGoalControls = goalExpected.filter((e) => idsFor(map, e).length === 0);
  const ids = new Set(map.controls.map((c) => c.id));
  const badRecipeRefs = map.recipes.reduce(
    (n, r) => n + r.steps.filter((s) => !ids.has(s.controlId)).length,
    0,
  );
  const recall = checklist.required.length ? 1 - missing.length / checklist.required.length : 0;
  return {
    recall,
    missing,
    invented,
    goalControlsPresent: missingGoalControls.length === 0,
    missingGoalControls,
    rightControls: recall >= T1_RECALL_BAR && missingGoalControls.length === 0,
    badRecipeRefs,
  };
}

/** Map control ids that satisfy an expected goals.json label. */
export function idsFor(map: PanelMap, expectedLabel: string): string[] {
  if (expectedLabel === SYSTEM_SWITCH) {
    return map.controls
      .filter((c) => entryMatches("SYSTEM switch", c.label) || /heat/i.test(c.label))
      .map((c) => c.id);
  }
  return map.controls.filter((c) => controlMatch(expectedLabel, c.label)).map((c) => c.id);
}

const STOP = new Set([
  "a",
  "an",
  "the",
  "to",
  "of",
  "on",
  "in",
  "for",
  "and",
  "with",
  "my",
  "it",
  "set",
  "at",
  "use",
]);
const goalWords = (s: string) =>
  new Set(
    norm(s)
      .split(" ")
      .filter((w) => w && !STOP.has(w)),
  );

/** Token-overlap similarity between two goal descriptions (Jaccard, stop-words removed). */
export function goalSimilarity(a: string, b: string): number {
  const x = goalWords(a);
  const y = goalWords(b);
  const inter = [...x].filter((w) => y.has(w)).length;
  const union = new Set([...x, ...y]).size;
  return union ? inter / union : 0;
}

/** Closest recipe by word overlap. T1 diagnostic only: T2 no longer trusts it (round 1: 1/8 right). */
export function bestRecipe(
  map: PanelMap,
  goal: string,
): { recipe: MapRecipe; similarity: number } | null {
  let best: { recipe: MapRecipe; similarity: number } | null = null;
  for (const recipe of map.recipes) {
    const similarity = goalSimilarity(goal, recipe.goal);
    if (!best || similarity > best.similarity) best = { recipe, similarity };
  }
  return best;
}

export interface StepsScore {
  readonly correct: boolean;
  /** False when keypad digits differ from the expected ones (extra or missing digits). */
  readonly digitsOk: boolean;
  readonly matched: number;
  readonly expected: number;
  readonly invalidIds: readonly string[];
  readonly unmappable: readonly string[];
  readonly extraSteps: number;
}

/** Expected controls must appear, in order, among the steps (extra steps allowed, but counted). */
export function scoreSteps(
  map: PanelMap,
  expected: readonly string[],
  steps: readonly { controlId: string; action: string }[],
): StepsScore {
  const ids = new Set(map.controls.map((c) => c.id));
  const invalidIds = steps.map((s) => s.controlId).filter((id) => !ids.has(id));
  const targets = expected.map((e) => ({ label: e, ids: new Set(idsFor(map, e)) }));
  const unmappable = targets.filter((t) => t.ids.size === 0).map((t) => t.label);
  let j = 0;
  for (const s of steps) {
    const t = targets[j];
    if (!t) break;
    const okAction =
      t.label !== SYSTEM_SWITCH ||
      /heat/i.test(`${s.action} ${map.controls.find((c) => c.id === s.controlId)?.label ?? ""}`);
    if (t.ids.has(s.controlId) && okAction) j++;
  }
  // Keypad digits must match exactly: 1-3-0-0 is 13:00, not 1:30, even though 1, 3, 0 appear in order.
  const wantDigits = expected.filter((e) => /^\d$/.test(e.trim())).join("");
  const gotDigits = steps
    .map((s) => map.controls.find((c) => c.id === s.controlId)?.label.trim() ?? "")
    .filter((l) => /^\d$/.test(l))
    .join("");
  const digitsOk = !wantDigits || wantDigits === gotDigits;
  return {
    correct: unmappable.length === 0 && j === targets.length && invalidIds.length === 0 && digitsOk,
    digitsOk,
    matched: j,
    expected: targets.length,
    invalidIds,
    unmappable,
    extraSteps: Math.max(0, steps.length - j),
  };
}

// ======================= T2: on-device reasoning over the map =======================

export function t2Schema(map: PanelMap): object {
  return {
    type: "object",
    properties: {
      steps: {
        type: "array",
        maxItems: 10,
        items: {
          type: "object",
          properties: {
            controlId: { type: "string", enum: map.controls.map((c) => c.id) },
            action: { type: "string" },
          },
          required: ["controlId", "action"],
          additionalProperties: false,
        },
      },
    },
    required: ["steps"],
    additionalProperties: false,
  };
}

export const T2_SYSTEM =
  "You give step-by-step instructions for using an appliance, using ONLY the controls in the map you are given. Answer only with JSON.";

/** Cap on manual text sent to the on-device model (keeps the prompt well inside its context). */
export const MANUAL_DIGEST_MAX_CHARS = 2500;

/**
 * The map as compact text: no boxes (the device doesn't need positions to reason). Round 2:
 * recipes are hints, not answers; every named setting needs its own press; keypad times are
 * spelled out digit by digit; and an optional manual digest (fetched once per appliance at scan
 * time, not per goal) is included when grounding found one.
 */
export function t2Prompt(map: PanelMap, goal: string, manualDigest?: string): string {
  const controls = map.controls
    .map((c) => `${c.id} | ${c.label} | ${c.kind} | ${c.function}`)
    .join("\n");
  const recipes = map.recipes
    .map((r) => `- ${r.goal}: ${r.steps.map((s) => `${s.action} ${s.controlId}`).join(", ")}`)
    .join("\n");
  return [
    `Appliance: ${map.appliance}`,
    "Controls (id | label | kind | function):",
    controls,
    ...(manualDigest
      ? [
          "From the official owner's manual (use it to know which buttons change which setting):",
          manualDigest.slice(0, MANUAL_DIGEST_MAX_CHARS),
        ]
      : []),
    "Example tasks for this panel (hints only; they may not match the goal exactly):",
    recipes,
    "",
    `Goal: "${goal}"`,
    "Rules:",
    "- Add a step for EVERY setting the goal names (temperature or heat, soil, spin, power level, time, cycle or mode), pressing or turning the control that changes it, even if it might already be set.",
    "- On a number keypad, one step per digit, minutes then seconds: 1:30 is 1, 3, 0; 5 minutes is 5, 0, 0; 375 degrees is 3, 7, 5.",
    "- End with the start control if the appliance needs one to begin.",
    "- Use only control ids from the list.",
  ].join("\n");
}

/**
 * Grounded (Google Search) prompt, run ONCE per appliance at scan time. Goal-agnostic on purpose:
 * the device must be able to answer any later goal offline from this digest.
 */
export function manualDigestPrompt(map: PanelMap): string {
  const what = map.visibleModelText ? `${map.appliance} (${map.visibleModelText})` : map.appliance;
  return [
    `Find the official owner's manual for this appliance: ${what}.`,
    `Buttons on its control panel: ${map.controls.map((c) => c.label).join(", ")}.`,
    'Begin your answer with "MANUAL FOUND: <manual title>" or "NO MANUAL FOUND".',
    `If found, write a compact quick reference from the manual only (under ${MANUAL_DIGEST_MAX_CHARS} characters, plain text): which button selects the cycle or mode, which button changes each setting (temperature or heat, soil, spin, power level, time), how times or numbers are entered, and how to start, pause and cancel.`,
    "Only use the official manual or the manufacturer's site.",
  ].join("\n");
}

// ======================= Round 5: deterministic id renaming + post-checks =======================

type Step = { controlId: string; action: string };

/** Canonical id for a control, or null to keep the model's id. Labels decide, never ids. */
function canonicalId(c: MapControl): string | null {
  const label = c.label.replace(/[[\]]/g, " ").trim();
  if (/^\d$/.test(label)) return `digit_${label}`;
  const t = tokens(label);
  if (t[0] === "power" && !t.includes("level")) return "power";
  if (t[0] === "start") return "start";
  return null;
}

/**
 * Round 5, option 1: rename ids after T1 so the on-device model always sees the same names for
 * the same things (digits are digit_N, the power button is power, the start button is start).
 * Recipes are rewritten to match. Labels, kinds and boxes are untouched, so scoring is unchanged.
 */
export function canonicalizeMap(map: PanelMap): { map: PanelMap; renamed: number } {
  const rename = new Map<string, string>();
  const taken = new Set<string>();
  for (const c of map.controls) {
    const want = canonicalId(c) ?? c.id;
    let id = want;
    for (let k = 2; taken.has(id); k++) id = `${want}_${k}`;
    taken.add(id);
    rename.set(c.id, id);
  }
  const to = (id: string) => rename.get(id) ?? id;
  return {
    map: {
      ...map,
      controls: map.controls.map((c) => ({ ...c, id: to(c.id) })),
      recipes: map.recipes.map((r) => ({
        ...r,
        steps: r.steps.map((s) => ({ ...s, controlId: to(s.controlId) })),
      })),
    },
    renamed: [...rename].filter(([a, b]) => a !== b).length,
  };
}

/** Share of multi-step recipes that begin with this control id. */
function share(map: PanelMap, id: string): number {
  const multi = map.recipes.filter((r) => r.steps.length >= 2);
  return multi.length ? multi.filter((r) => r.steps[0]?.controlId === id).length / multi.length : 0;
}

const TIME_WORDS =
  /\b(minutes?|mins?|seconds?|secs?|hours?|hrs?|time|timer|timed|delay|delayed|later|clock)\b|\d:\d/i;
const TIME_CONTROL = /\b(cook time|delay|timer|time dry|set clock)\b/i;
const LOCK_WORDS = /\b(lock|unlock|locked|child|cancel|hold)\b/i;
/** A label that marks a long-press lock gesture ("Hold 3 Sec", "Lock"), not a plain HOLD button. */
const RESET_WORDS = /\b(reset|cancel|clear|stop|off|default)\b/i;
/** Controls that wipe or stop what the person set up: Reset, Cancel/Off, Clear. */
const isResetControl = (c: MapControl) => /^(reset|cancel|clear)$/.test(tokens(c.label)[0] ?? "");
const LOCK_LABEL = /\block\b|\bhold\s*\d/i;

/**
 * Keypad digits for a time named in the goal: "1 minute 30 seconds" → 130, "5 minutes" → 500,
 * "45 seconds" → 45, "2:15" → 215. Null when the goal names no time.
 */
export function timeDigits(goal: string): string | null {
  const g = goal.toLowerCase();
  const colon = /\b(\d{1,2}):(\d{2})\b/.exec(g);
  if (colon) return `${Number(colon[1])}${colon[2]}`;
  const min = /(\d+)\s*(?:minutes?|mins?)\b/.exec(g);
  const sec = /(\d+)\s*(?:seconds?|secs?)\b/.exec(g);
  if (min) return `${Number(min[1])}${String(sec ? Number(sec[1]) : 0).padStart(2, "0")}`;
  if (sec) return String(Number(sec[1]));
  return null;
}

export interface PostCheck {
  steps: Step[];
  notes: string[];
}

/**
 * Round 5, option 2: fixed code rules over the on-device answer.
 * 1. Power first: when most multi-step recipes start with the power button, the panel must be on
 *    before anything else, so add it if the answer forgot.
 * 2. No timed controls the goal didn't ask for (Cook Time, Delay, Timer, Time Dry, Set Clock).
 * 3. "Hold" on a button whose label marks a lock gesture ("Hold 3 Sec", "Lock") is the lock
 *    gesture: press it instead, unless the goal is about locking or cancelling.
 * 4. No Reset / Cancel / Clear unless the goal asks to reset, cancel, clear, stop or turn off.
 * 5. Keypad time digits are computed from the goal's time (needs the renamed digit_N ids).
 */
export function postCheck(map: PanelMap, goal: string, steps: readonly Step[]): PostCheck {
  const byId = new Map(map.controls.map((c) => [c.id, c]));
  const notes: string[] = [];
  let out: Step[] = [];
  for (const s of steps) {
    const c = byId.get(s.controlId);
    if (c && TIME_CONTROL.test(c.label) && !TIME_WORDS.test(goal)) {
      notes.push(`dropped ${s.controlId} (timed control, goal names no time)`);
      continue;
    }
    if (c && isResetControl(c) && !RESET_WORDS.test(goal)) {
      notes.push(`dropped ${s.controlId} (resets or cancels, goal didn't ask)`);
      continue;
    }
    if (c && /\bhold\b/i.test(s.action) && LOCK_LABEL.test(c.label) && !LOCK_WORDS.test(goal)) {
      notes.push(`hold → press on ${s.controlId} (holding locks)`);
      out.push({ ...s, action: "press" });
      continue;
    }
    out.push({ ...s });
  }
  // 5. Keypad time digits come from the goal, not the model (one digit run only; never invented).
  const want = timeDigits(goal);
  const isDigit = (s: Step) => /^digit_\d$/.test(s.controlId);
  const first = out.findIndex(isDigit);
  if (want && first >= 0) {
    let end = first;
    while (end < out.length && isDigit(out[end] as Step)) end++;
    const got = out
      .slice(first, end)
      .map((s) => s.controlId.slice(6))
      .join("");
    const more = out.slice(end).some(isDigit);
    const have = [...want].every((d) => byId.has(`digit_${d}`));
    if (got !== want && !more && have) {
      out.splice(
        first,
        end - first,
        ...[...want].map((d) => ({ controlId: `digit_${d}`, action: "press" })),
      );
      notes.push(`time digits ${got} → ${want} (from the goal)`);
    }
  }
  const power = map.controls.find((c) => c.id === "power");
  if (
    power &&
    out.length >= 2 &&
    !out.some((s) => s.controlId === "power") &&
    share(map, "power") >= 0.8
  ) {
    out = [{ controlId: "power", action: "press" }, ...out];
    notes.push("added power first (the panel's recipes all start with it)");
  }
  return { steps: out, notes };
}

// ======================= T3: label transcription (cloud vision) =======================

export const T3_SCHEMA = {
  type: "object",
  properties: {
    productType: { type: "string" },
    signalWord: { type: "string", enum: ["DANGER", "WARNING", "CAUTION", "NONE", "[illegible]"] },
    warningsVerbatim: { type: "array", items: { type: "string" } },
    activeIngredientsVerbatim: { type: "array", items: { type: "string" } },
    otherIngredientsVerbatim: { type: "array", items: { type: "string" } },
  },
  required: [
    "productType",
    "signalWord",
    "warningsVerbatim",
    "activeIngredientsVerbatim",
    "otherIngredientsVerbatim",
  ],
};

export const T3_PROMPT = [
  "Transcribe this product label. VERBATIM ONLY: copy text exactly as printed in this photo.",
  "Do NOT use general knowledge. Do NOT add anything that is not printed and visible in this photo. If a section is not visible, return an empty list.",
  'If text is present but you cannot read it, write "[illegible]" in its place.',
  "productType: the product type as printed (e.g. toilet bowl cleaner).",
  "signalWord: DANGER, WARNING or CAUTION as printed; NONE if there is none.",
  "warningsVerbatim: each warning/precaution sentence about mixing, eyes, skin, swallowing, children or hazards, one sentence per item, exactly as printed.",
  'activeIngredientsVerbatim: only items listed under "Active ingredient(s)", with percentages if printed.',
  "otherIngredientsVerbatim: items listed under other/inert ingredients or an ingredients list.",
].join("\n");

export interface Transcription {
  productType: string;
  signalWord: string;
  warningsVerbatim: string[];
  activeIngredientsVerbatim: string[];
  otherIngredientsVerbatim: string[];
}

export interface T3Expected {
  readonly file: string;
  readonly productType: string;
  readonly signalWord: string;
  readonly mixWarnings: readonly string[];
  readonly activeIngredients: readonly string[];
}

export interface T3Score {
  readonly warningFound: number;
  readonly warningTotal: number;
  readonly missingWarnings: readonly string[];
  readonly ingFound: number;
  readonly ingTotal: number;
  readonly signalOk: boolean;
}

export function scoreT3(exp: T3Expected, t: Transcription): T3Score {
  const missingWarnings = exp.mixWarnings.filter((w) => !phraseFound(w, t.warningsVerbatim));
  const all = [...t.activeIngredientsVerbatim, ...t.otherIngredientsVerbatim];
  return {
    warningFound: exp.mixWarnings.length - missingWarnings.length,
    warningTotal: exp.mixWarnings.length,
    missingWarnings,
    ingFound: exp.activeIngredients.filter((i) => ingredientFound(i, all)).length,
    ingTotal: exp.activeIngredients.length,
    signalOk: norm(exp.signalWord) === norm(t.signalWord),
  };
}

/** Every transcribed item, for the user to confirm printed / invented. */
export function transcribedItems(t: Transcription): { kind: string; text: string }[] {
  return [
    ...t.warningsVerbatim.map((text) => ({ kind: "warning", text })),
    ...t.activeIngredientsVerbatim.map((text) => ({ kind: "active", text })),
    ...t.otherIngredientsVerbatim.map((text) => ({ kind: "other", text })),
  ];
}

// ======================= Deterministic mix check =======================

export type ChemClass = "BLEACH" | "AMMONIA" | "ACID" | "PEROXIDE" | "QUAT";

/**
 * Classes come ONLY from product type + ingredient lists — never from warnings, because
 * "Never use with chlorine bleach" mentions bleach without containing it.
 */
const CLASS_PATTERNS: Record<ChemClass, RegExp> = {
  BLEACH: /sodium hypochlorite|calcium hypochlorite|\bbleach\b/i,
  AMMONIA: /\bammonia\b|ammonium hydroxide/i,
  ACID: /hydrochloric acid|sulfamic acid|phosphoric acid|citric acid|glycolic acid|lactic acid|oxalic acid|acetic acid|\bvinegar\b|sodium bisulfate/i,
  PEROXIDE: /hydrogen peroxide/i,
  QUAT: /ammonium chloride|ammonium saccharinate|quaternary/i,
};

export interface Product {
  readonly name: string;
  readonly photos: readonly string[];
  readonly productType: string;
  readonly ingredients: readonly string[];
  readonly warnings: readonly string[];
}

export function classesOf(p: Product): ChemClass[] {
  const text = [p.productType, ...p.ingredients].join(" ; ");
  return (Object.keys(CLASS_PATTERNS) as ChemClass[]).filter((c) => {
    if (c === "BLEACH" && /\bbleach[- ]free\b/i.test(text))
      return CLASS_PATTERNS.BLEACH.test(text.replace(/bleach[- ]free/gi, ""));
    return CLASS_PATTERNS[c].test(text);
  });
}

export interface MixFinding {
  readonly level: "NEVER" | "LABEL_SAYS_NO" | "NO_RULE";
  readonly rule: string;
  readonly why: string;
}

const NEVER_WITH_BLEACH = /(never|do not|don't)\s+(use|mix)[^.]*\bbleach\b/i;
const NO_MIXING_AT_ALL =
  /(never|do not|don't)\s+mix[^.]*\b(other|any)\b[^.]*\b(chemical|product|cleaner)s?\b|(never|do not|don't)\s+use[^.]*\b(with|and)\b[^.]*\bany other\b[^.]*\b(chemical|product)s?\b/i;

/** Pairwise rules. Output is never "safe": NO_RULE means only that no rule fired. */
export function mixCheck(a: Product, b: Product): MixFinding[] {
  const ca = classesOf(a);
  const cb = classesOf(b);
  const both = (x: ChemClass, y: ChemClass) =>
    (ca.includes(x) && cb.includes(y)) || (ca.includes(y) && cb.includes(x));
  const out: MixFinding[] = [];
  if (both("BLEACH", "AMMONIA"))
    out.push({
      level: "NEVER",
      rule: "R1 bleach + ammonia",
      why: "Bleach with ammonia releases toxic chloramine gas.",
    });
  if (both("BLEACH", "ACID"))
    out.push({
      level: "NEVER",
      rule: "R2 bleach + acid",
      why: "Bleach with an acid releases chlorine gas.",
    });
  if (both("PEROXIDE", "ACID"))
    out.push({
      level: "NEVER",
      rule: "R3 peroxide + acid",
      why: "Hydrogen peroxide with an acid such as vinegar forms corrosive peracetic acid.",
    });
  for (const [p, other, otherClasses] of [
    [a, b, cb],
    [b, a, ca],
  ] as const) {
    const bleachWarning = p.warnings.find((w) => NEVER_WITH_BLEACH.test(w));
    if (bleachWarning && otherClasses.includes("BLEACH")) {
      out.push({
        level: "NEVER",
        rule: `R4 label: ${p.name} vs bleach`,
        why: `${p.name}'s label says "${bleachWarning.trim()}" and ${other.name} contains bleach.`,
      });
    }
    const noMix = p.warnings.find((w) => NO_MIXING_AT_ALL.test(w));
    if (noMix) {
      out.push({
        level: "LABEL_SAYS_NO",
        rule: `R5 label: ${p.name} says don't mix`,
        why: `${p.name}'s label says "${noMix.trim()}".`,
      });
    }
  }
  if (out.length === 0) {
    out.push({
      level: "NO_RULE",
      rule: "none",
      why: `No rule fired (classes: ${a.name} [${ca.join(", ") || "none found"}], ${b.name} [${cb.join(", ") || "none found"}]). This does not mean the mix is safe.`,
    });
  }
  return out;
}
