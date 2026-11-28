/**
 * Never substitute a control. A goal that names a function with its own button is answered with
 * that button or not at all: when nothing on the appliance is it, there is no answer ("I couldn't
 * find a keep warm button"), never Power or Start as a stand-in. The person can then tap the button
 * on the photo (see spotPrompt / addSpotControl).
 *
 * The functions come from two places, joined, so learning can only add: the appliance's own usual
 * jobs (learned from its Scan) and a small built-in safety floor of functions many appliances give
 * their own button (the same list the shipped app uses). A control is the function when either
 * one's words find it. "Missing" needs both to find nothing. When the floor changes the answer
 * the learned words alone would give, the `fired` log says "safety floor".
 */
import type { Box, Control, PanelMap, Step } from "./types";
import { MAP_PROMPT } from "./map";
import { contentWords } from "./goal";
import { controlWords, jobControls, usualJob } from "./semantics";

interface FloorFunction {
  readonly name: string;
  /** The goal names it. */
  readonly goal: RegExp;
  /** A control is it. */
  readonly on: RegExp;
}

/** The safety floor: functions many appliances give their own button. */
const FLOOR: readonly FloorFunction[] = [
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

/** Everything a control is called or does, lower case (the floor's words). */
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

/** The floor function the goal names, if any. */
function floorFunction(goal: string): FloorFunction | null {
  const g = goal.toLowerCase();
  return FLOOR.find((f) => f.goal.test(g)) ?? null;
}

/** The function a goal names, and the controls that are it. */
export interface NamedFunction {
  /** As said in "I couldn't find a … button": the floor's name when it names it, else the job. */
  readonly name: string;
  /** Joined: the learned job's controls and the floor's. */
  readonly controls: readonly Control[];
  /** The learned words alone: the job's name and controls (null when no usual job is named). */
  readonly learned: { readonly name: string; readonly controls: readonly Control[] } | null;
}

/** The function the goal names (learned usual job or the floor), or null when it names none. */
export function namedFunction(map: PanelMap, goal: string): NamedFunction | null {
  const job = usualJob(map, goal);
  const f = floorFunction(goal);
  if (!job && !f) return null;
  const learned = job ? { name: job, controls: jobControls(map, job) } : null;
  const ids = new Set(learned?.controls.map((c) => c.id));
  if (f) {
    for (const c of jobControls(map, f.name)) ids.add(c.id);
    for (const c of map.controls)
      if (!c.statusLight && texts(c).some((t) => f.on.test(t))) ids.add(c.id);
  }
  return {
    name: f?.name ?? (job as string),
    controls: map.controls.filter((c) => ids.has(c.id)),
    learned,
  };
}

/** "keep warm" when the goal names a function and nothing on this appliance is it; else null. */
export function missingFunction(map: PanelMap, goal: string): string | null {
  const n = namedFunction(map, goal);
  return n && n.controls.length === 0 ? n.name : null;
}

/** What the learned words alone would say is missing (to count the floor's changes). */
export function missingByLearned(map: PanelMap, goal: string): string | null {
  const l = namedFunction(map, goal)?.learned;
  return l && l.controls.length === 0 ? l.name : null;
}

interface Kept {
  steps: Step[];
  missing: string | null;
  fired: string[];
}

function keepOwn(name: string, own: readonly Control[], steps: readonly Step[]): Kept {
  if (!own.length)
    return { steps: [], missing: name, fired: ["no control for the named function"] };
  if (steps.some((s) => own.some((c) => c.id === s.controlId)))
    return { steps: [...steps], missing: null, fired: [] };
  const [only] = own;
  if (own.length === 1 && only)
    return {
      steps: [{ controlId: only.id, action: only.pressMode === "hold" ? "hold" : "press" }],
      missing: null,
      fired: ["named function: its own button, no substitute"],
    };
  return { steps: [...steps], missing: null, fired: ["named function: two buttons, steps kept"] };
}

const sameSteps = (a: readonly Step[], b: readonly Step[]) =>
  a.length === b.length &&
  a.every((s, i) => s.controlId === b[i]?.controlId && s.action === b[i]?.action);

/**
 * After the rules: the steps never stand in for a named function. Missing → no steps. Present but
 * not pressed (the answer pressed Power or Start instead) → press that one button, when there is
 * exactly one; with two or more, the steps are kept. "safety floor" is logged when the joined
 * functions give a different answer than the learned words alone.
 */
export function noSubstitute(map: PanelMap, goal: string, steps: readonly Step[]): Kept {
  const n = namedFunction(map, goal);
  if (!n) return { steps: [...steps], missing: null, fired: [] };
  const out = keepOwn(n.name, n.controls, steps);
  const alone = n.learned
    ? keepOwn(n.learned.name, n.learned.controls, steps)
    : { steps: [...steps], missing: null, fired: [] };
  if (!sameSteps(out.steps, alone.steps) || Boolean(out.missing) !== Boolean(alone.missing))
    out.fired.push("safety floor: no stand-in");
  return out;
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
  // The person's words for it become its meaning when the look said something else, and are
  // always one of its everyday names, so the goal finds it next time.
  const fw = [...contentWords(fn ?? "")];
  if (fn && fw.length) {
    const have = controlWords(control);
    const aliases = [...new Set([...(control.aliases ?? []), fn])];
    control = fw.every((w) => have.has(w))
      ? { ...control, aliases }
      : {
          ...control,
          meaning: fn,
          aliases,
          label: control.label.trim() ? control.label : fn.charAt(0).toUpperCase() + fn.slice(1),
        };
  }
  const controls = there
    ? map.controls.map((c) => (c.id === there.id ? control : c))
    : [...map.controls, control];
  return { map: { ...map, controls }, control };
}
