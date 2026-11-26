/**
 * Never substitute a control. A goal that names a function with its own button on appliances that
 * have one (keep warm, defrost, child lock…) is answered with that button or not at all: when no
 * control's label, meaning, printed text, icon or job matches it, there is no answer ("I couldn't
 * find a keep warm button"), never Power or Start as a stand-in. The person can then tap the button
 * on the photo (see spotPrompt / addSpotControl).
 */
import type { Box, Control, PanelMap, Step } from "./types";
import { MAP_PROMPT } from "./map";

interface NamedFunction {
  readonly name: string;
  /** The goal names it. */
  readonly goal: RegExp;
  /** A control is it. */
  readonly on: RegExp;
}

const FUNCTIONS: readonly NamedFunction[] = [
  { name: "keep warm", goal: /\bkeep(?:\s+\w+)?\s+warm\b|\bkeep-warm\b|\bwarming\b/, on: /warm/ },
  { name: "defrost", goal: /\b(defrost|thaw)/, on: /defrost|thaw/ },
  {
    name: "child lock",
    goal: /\b(child|kid)[\s-]?lock|\block\s+the\s+(buttons|keys|controls|panel)\b/,
    on: /lock/,
  },
  { name: "popcorn", goal: /\bpopcorn\b/, on: /popcorn/ },
  { name: "reheat", goal: /\breheat/, on: /reheat/ },
  { name: "steam", goal: /\bsteam/, on: /steam/ },
  { name: "grill", goal: /\b(grill|broil)/, on: /grill|broil/ },
  { name: "dehydrate", goal: /\bdehydrat/, on: /dehydrat/ },
  { name: "turbo", goal: /\bturbo\b/, on: /turbo|boost/ },
];

/** Everything a control is called or does, lower case. */
function texts(c: Control): string[] {
  return [
    c.label,
    c.meaning ?? "",
    c.printedText ?? "",
    c.icon ?? "",
    c.function,
    c.holdFunction ?? "",
    ...c.options,
  ].map((t) => t.toLowerCase());
}

/** The function the goal names ("keep warm"), if it is one of the functions with their own button. */
export function namedFunction(goal: string): NamedFunction | null {
  const g = goal.toLowerCase();
  return FUNCTIONS.find((f) => f.goal.test(g)) ?? null;
}

/** The controls that are the named function (status lights never count). */
export function functionControls(map: PanelMap, f: NamedFunction): Control[] {
  return map.controls.filter((c) => !c.statusLight && texts(c).some((t) => f.on.test(t)));
}

/** "keep warm" when the goal names it and nothing on this appliance is it; else null. */
export function missingFunction(map: PanelMap, goal: string): string | null {
  const f = namedFunction(goal);
  return f && functionControls(map, f).length === 0 ? f.name : null;
}

/**
 * After the rules: the steps never stand in for a named function. Missing → no steps. Present but
 * not pressed (the answer pressed Power or Start instead) → press that one button, when there is
 * exactly one.
 */
export function noSubstitute(
  map: PanelMap,
  goal: string,
  steps: readonly Step[],
): { steps: Step[]; missing: string | null; fired: string[] } {
  const f = namedFunction(goal);
  if (!f) return { steps: [...steps], missing: null, fired: [] };
  const own = functionControls(map, f);
  if (!own.length)
    return { steps: [], missing: f.name, fired: ["no control for the named function"] };
  if (steps.some((s) => own.some((c) => c.id === s.controlId)))
    return { steps: [...steps], missing: null, fired: [] };
  const [only] = own;
  if (own.length === 1 && only)
    return {
      steps: [{ controlId: only.id, action: only.pressMode === "hold" ? "hold" : "press" }],
      missing: null,
      fired: ["named function: its own button, no substitute"],
    };
  return { steps: [], missing: null, fired: ["named function: no step pressed it"] };
}

/** The one-time look at a tapped spot: only a crop of the photo is sent. */
export function spotPrompt(fn: string, appliance: string): string {
  return [
    MAP_PROMPT,
    "",
    `This photo is a close crop around one spot on a ${appliance}'s buttons. The person thinks the button in the centre is the "${fn}" button.`,
    "Return exactly one control: the button in the centre of this crop, with what it really does (don't just repeat the guess). Same fields. If there is no button there, return an empty controls list.",
  ].join("\n");
}

/**
 * The crop sent for a tapped spot (0–1 of the photo): a square about 30% of the photo's shorter
 * side, centred on the tap and kept inside the photo. Only this area is ever sent.
 */
export function spotCrop(spot: { x: number; y: number }, width: number, height: number): Box {
  const side = 0.3 * Math.min(width, height);
  const w = Math.min(1, side / width);
  const h = Math.min(1, side / height);
  const clamp = (v: number, size: number) => Math.max(0, Math.min(1 - size, v - size / 2));
  return { x: clamp(spot.x, w), y: clamp(spot.y, h), w, h };
}

/**
 * Add the looked-at button (boxes relative to the crop) to the map, at its place in the whole
 * photo, confirmed (the person pointed at it). The person pointed at it as the `fn` button, so when
 * the look describes it in other words ("circle with heat waves"), `fn` becomes its meaning (the
 * look's own words stay in its icon and job). A button already on the map at that spot is updated
 * instead of doubled. Null when the look found no button.
 */
export function addSpotControl(
  map: PanelMap,
  look: PanelMap,
  crop: Box,
  fn?: string,
): { map: PanelMap; control: Control } | null {
  // The look's control nearest the centre of the crop (where the person tapped).
  const dist = (c: Control) => Math.hypot(c.box.x + c.box.w / 2 - 0.5, c.box.y + c.box.h / 2 - 0.5);
  const [seen] = [...look.controls].sort((a, b) => dist(a) - dist(b));
  if (!seen) return null;
  const ids = new Set(map.controls.map((c) => c.id));
  const base = seen.id || "spot";
  let id = base;
  for (let n = 2; ids.has(id); n++) id = `${base}_${n}`;
  const box: Box = {
    x: crop.x + seen.box.x * crop.w,
    y: crop.y + seen.box.y * crop.h,
    w: seen.box.w * crop.w,
    h: seen.box.h * crop.h,
  };
  // A button already on the map at that spot (its centre inside the new box) is the one the person
  // pointed at: it is updated, never doubled.
  const inside = (c: Control) => {
    const cx = c.box.x + c.box.w / 2;
    const cy = c.box.y + c.box.h / 2;
    return cx >= box.x && cx <= box.x + box.w && cy >= box.y && cy <= box.y + box.h;
  };
  const centre = (c: Control) =>
    Math.hypot(
      c.box.x + c.box.w / 2 - (box.x + box.w / 2),
      c.box.y + c.box.h / 2 - (box.y + box.h / 2),
    );
  const [there] = map.controls
    .filter((c) => !c.statusLight && inside(c))
    .sort((a, b) => centre(a) - centre(b));
  let control: Control = there
    ? { ...there, confirmed: true, confidence: 1, mergedOrUncertain: false }
    : { ...seen, id, box, confirmed: true, confidence: 1, mergedOrUncertain: false };
  const f = fn ? namedFunction(fn) : null;
  if (fn && f && !texts(control).some((x) => f.on.test(x)))
    control = {
      ...control,
      meaning: fn,
      label: control.label.trim() ? control.label : fn.charAt(0).toUpperCase() + fn.slice(1),
    };
  const controls = there
    ? map.controls.map((c) => (c.id === there.id ? control : c))
    : [...map.controls, control];
  return { map: { ...map, controls }, control };
}
