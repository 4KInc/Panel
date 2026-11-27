/**
 * Never substitute a control. A goal that names one of this appliance's usual jobs (written by the
 * Scan per appliance, e.g. "keep warm" on an air fryer) is answered with that job's own button or
 * not at all: when no control's names, job or options cover it, there is no answer ("I couldn't
 * find a keep warm button"), never Power or Start as a stand-in. The person can then tap the button
 * on the photo (see spotPrompt / addSpotControl).
 *
 * Hybrid: the appliance's own usual jobs decide first. When none of them is named, a small built-in
 * backstop of functions many appliances give their own button (keep warm, defrost, child lock…)
 * still applies, so a Scan that leaves one out (or wrote no semantics) never lets Start stand in.
 */
import type { Box, Control, PanelMap, Step } from "./types";
import { MAP_PROMPT } from "./map";
import { contentWords } from "./goal";
import { controlWords, jobControls, usualJob } from "./semantics";

interface Backstop {
  readonly name: string;
  /** The goal names it. */
  readonly goal: RegExp;
  /** A control is it, by its own words. */
  readonly on: RegExp;
}

/** The backstop: functions many appliances give their own button. Used only after the usual jobs. */
const BACKSTOP: readonly Backstop[] = [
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

/** Everything a control is called or does, lower case (for the backstop's words). */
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

/**
 * The function the goal names and the controls that are it: the appliance's own usual job first;
 * else the backstop, where a control is it by the backstop's words or by the job's words (which
 * include the Scan's aliases).
 */
export function namedJob(
  map: PanelMap,
  goal: string,
): { name: string; controls: Control[]; backstop: boolean } | null {
  const job = usualJob(map, goal);
  if (job) return { name: job, controls: jobControls(map, job), backstop: false };
  const g = goal.toLowerCase();
  const f = BACKSTOP.find((b) => b.goal.test(g));
  if (!f) return null;
  const byWords = new Set(jobControls(map, f.name).map((c) => c.id));
  const controls = map.controls.filter(
    (c) => !c.statusLight && (byWords.has(c.id) || texts(c).some((t) => f.on.test(t))),
  );
  return { name: f.name, controls, backstop: true };
}

/** The function the goal names when nothing on this appliance is it ("keep warm"); else null. */
export function missingFunction(map: PanelMap, goal: string): string | null {
  const job = namedJob(map, goal);
  return job && job.controls.length === 0 ? job.name : null;
}

/**
 * After the rules: the steps never stand in for a named usual job. Missing → no steps. Present but
 * not pressed (the answer pressed Power or Start instead) → press that one button, when there is
 * exactly one; with two or more, the steps are kept.
 */
export function noSubstitute(
  map: PanelMap,
  goal: string,
  steps: readonly Step[],
): { steps: Step[]; missing: string | null; fired: string[] } {
  const job = namedJob(map, goal);
  if (!job) return { steps: [...steps], missing: null, fired: [] };
  const own = job.controls;
  const via = job.backstop ? " (backstop)" : "";
  if (!own.length)
    return { steps: [], missing: job.name, fired: [`no control for the named function${via}`] };
  if (steps.some((s) => own.some((c) => c.id === s.controlId)))
    return { steps: [...steps], missing: null, fired: [] };
  const [only] = own;
  if (own.length === 1 && only)
    return {
      steps: [{ controlId: only.id, action: only.pressMode === "hold" ? "hold" : "press" }],
      missing: null,
      fired: [`named function: its own button, no substitute${via}`],
    };
  return {
    steps: [...steps],
    missing: null,
    fired: [`named function: two buttons, steps kept${via}`],
  };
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
