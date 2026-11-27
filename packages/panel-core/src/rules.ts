/** Deterministic answer rules R0–R8 over every answer. General: no appliance-specific logic. */
import {
  addsTime,
  clockText,
  contentWords,
  countFromGoal,
  goalSeconds,
  stepSeconds,
  goalMentions,
  goalNamesOption,
  goalOverlaps,
  goalWantsHold,
  holdOnly,
  numberTarget,
  optionNamed,
  printedName,
} from "./goal";
import { isStepper } from "./map";
import { blankButton, printedOption } from "./printed";
import { byId, setNumber } from "./steps";
import type { AskQuestion, Control, PanelMap, Step } from "./types";

/** Remote Config `code_checks`: each rule can be switched off. R0 (unknown ids) is always on. */
export const RULE_IDS = ["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8"] as const;
export type RuleId = (typeof RULE_IDS)[number];
export type RuleToggles = Partial<Record<RuleId, boolean>>;

/** Read the Remote Config JSON ({"R1_powerFirst": true, …}); unknown or bad values keep a rule on. */
export function parseRuleToggles(json: string): RuleToggles {
  const out: RuleToggles = {};
  try {
    const o = JSON.parse(json) as Record<string, unknown>;
    for (const [k, v] of Object.entries(o)) {
      const id = RULE_IDS.find((r) => k === r || k.startsWith(`${r}_`));
      if (id && v === false) out[id] = false;
    }
  } catch {
    // keep every rule on
  }
  return out;
}

export interface RulesResult {
  steps: Step[];
  fired: string[];
  /** One short question per step the rules dropped instead of guessing (a dial with no position). */
  questions?: AskQuestion[];
}

/** A setting button: steps through printed choices (Level, Temp) or picks a mode. Not a cycle. */
const isSetting = (x: Control) =>
  !["cycle", "start", "cancel", "power", "keypad"].includes(x.group) &&
  ((x.kind === "button" && x.options.length > 0) ||
    isStepper(x) ||
    x.group === "mode" ||
    // An on/off extra described as toggling something (Signal, Ext Tumble, eDry): a setting the
    // goal has to ask for. (Toggle-kind controls like °C/°F keep R7's press-once handling.)
    (x.kind === "button" && /^toggles?\b/i.test(x.function)) ||
    // 5g: a plain button in a settings group (Power Level, Extra Rinse, Temp) with no printed
    // options is a setting too.
    (x.kind === "button" && ["option", "mode", "temperature"].includes(x.group)));

/** 5g: a setting is "asked" when the goal names it (or one of its options, or a word of its label). */
const plainSetting = (x: Control) => x.kind === "button" && x.options.length === 0;

/**
 * Plain fabric words → the dial position made for them, when exactly one position fits
 * ("towels" → "Cottons", "silk" → "Delicates"). General laundry words only.
 */
const FABRIC: readonly (readonly [RegExp, RegExp])[] = [
  [/\b(towels?|sheets?|bedding|jeans|denim|cottons?|heavy)\b/i, /cotton|heavy|towel|bulky/i],
  [
    /\b(delicates?|lingerie|silks?|wool(?:ens|lens)?|gentle)\b/i,
    /delicate|gentle|hand ?wash|wool/i,
  ],
  [/\b(everyday|mixed|normal)\b/i, /normal|mixed/i],
];
function fabricOption(x: Control, goal: string): string | undefined {
  for (const [said, fits] of FABRIC) {
    if (!said.test(goal)) continue;
    const hits = x.options.filter((o) => fits.test(o));
    if (hits.length === 1) return hits[0];
  }
  return undefined;
}

/**
 * A time the goal states picks the one position printed with that time ("the 15 minute wash" →
 * "Super 15/30 min", printed "Extra snel 15'/30'"). Matched on the English or the printed position.
 */
function timeOption(x: Control, goal: string): string | undefined {
  const m = /(\d+)\s*(?:-\s*)?(?:minutes?|mins?|'|′)/i.exec(goal);
  if (!m?.[1]) return undefined;
  const num = new RegExp(`(^|[^\\d])${m[1]}(?!\\d)`);
  const timed = /'|′|\bmin/i;
  const hits = x.options.filter((o, i) =>
    [o, x.printedOptions?.[i] ?? ""].some((t) => num.test(t) && timed.test(t)),
  );
  return hits.length === 1 ? hits[0] : undefined;
}

/** The question for a dial left without a position, with its printed positions as tap choices. */
function dialQuestion(x: Control): AskQuestion {
  return {
    text:
      x.group === "cycle"
        ? "Which cycle should the dial be on?"
        : `Which setting should ${printedName(x.label)} be turned to?`,
    controlId: x.id,
    ...(x.options.length ? { choices: [...x.options] } : {}),
  };
}

/** Where a cycle dial step goes: right after Power, or first when Power isn't pressed. */
export function dialSpot(map: PanelMap, steps: readonly Step[]): number {
  const p = steps.findIndex((s) => byId(map, s.controlId)?.group === "power");
  return p + 1;
}

/** "add 30 seconds" in a goal: the add-time button's own name, not part of the time wanted. */
const ADD_PHRASE = /\b(?:add|plus|\+)\s*\d+\s*(?:s|sec|secs|seconds?|m|min|mins|minutes?)\b/i;

/**
 * One dial position picked out by its first word, when no other position starts with it
 * ("normal" → "Normal Mixed Load"). Only the first word: "low heat" must not pick "Air Fluff No
 * Heat". The appliance's own verb ("dry" on a dryer) never picks a position.
 */
function partialOption(map: PanelMap, x: Control, text: string): string | undefined {
  const t = contentWords(text);
  const verb = [...contentWords(map.appliance)];
  const head = (o: string) => [...contentWords(o)][0];
  const hits = x.options.filter((o) => {
    const h = head(o);
    return (
      h !== undefined &&
      t.has(h) &&
      x.options.filter((p) => head(p) === h).length === 1 &&
      !verb.some((v) => v !== h && v.startsWith(h))
    );
  });
  return hits.length === 1 ? hits[0] : undefined;
}

/** The appliance's own verb in the goal: "dry …" on a dryer, "wash …" on a washer. */
function usesApplianceVerb(map: PanelMap, goal: string): boolean {
  const verb = [...contentWords(map.appliance)];
  // "dry" on a dryer; "wash" inside "dishwasher" (4 letters or more inside a word).
  return [...contentWords(goal)].some(
    (w) =>
      w.length >= 3 &&
      verb.some((v) => v !== w && (v.startsWith(w) || (w.length >= 4 && v.includes(w)))),
  );
}

/**
 * Programme before options: between Power and Start, the steps that pick the programme (a cycle
 * button or dial) come first, then the options and settings in the answer's order.
 */
function programmeFirst(steps: Step[], c: (s: Step) => Control): Step[] {
  // A number pad's digits belong to the key before them ("Power Level, 5"): leave those as they are.
  if (steps.some((s) => s.action === "enter" || c(s).kind === "keypad_digit")) return steps;
  const isProgramme = (s: Step) => c(s).group === "cycle";
  const fixed = (s: Step) => ["power", "start"].includes(c(s).group);
  const lead = steps.findIndex((s) => !fixed(s));
  if (lead === -1) return steps;
  const end = steps.findIndex((s, i) => i >= lead && c(s).group === "start");
  const stop = end === -1 ? steps.length : end;
  const mid = steps.slice(lead, stop);
  const sorted = [...mid.filter(isProgramme), ...mid.filter((s) => !isProgramme(s))];
  return [...steps.slice(0, lead), ...sorted, ...steps.slice(stop)];
}

// A clock-style time ("1:30", "0:45") is a time too: "heat for 1:30" keeps Cook Time.
const TIME_WORDS =
  /\b(\d+\s*(mins?|secs?|hours?|hrs?)|\d{1,2}:\d{2}|minutes?|seconds?|hours?|timer|delay|time)\b/i;
/** Goals that mean "and start it": run a wash, start a cycle, begin drying. */
const TEMP_WORDS = /\b(degrees?|temp(?:erature)?)\b|°/i;

/** The panel's temperature unit: the display's, else printed on the control, else "°". Never converted. */
function unitFor(map: PanelMap, c: Control): string {
  const u = map.display?.unit?.trim();
  if (u && /°|℃|℉/.test(u)) return u.replace("℃", "°C").replace("℉", "°F");
  const printed = `${c.printedText ?? ""} ${c.label}`;
  if (/°\s*C\b|℃/i.test(printed)) return "°C";
  if (/°\s*F\b|℉/i.test(printed)) return "°F";
  return "°";
}

/** A value the goal states, and how the panel's display would show it. */
interface Stated {
  kind: "temperature" | "time" | "amount";
  /** The number as the goal says it ("15"), to tell a setting from a programme's name. */
  num: string;
  /** The display text for a control (temperature takes the panel's unit). */
  text: (map: PanelMap, c: Control) => string;
}

const AMOUNT =
  /(\d+(?:[.,]\d+)?)\s*(kg|kilos?|kilograms?|g|grams?|ml|millilit(?:re|er)s?|l|lit(?:re|er)s?)\b/i;
const AMOUNT_UNIT: readonly (readonly [RegExp, string])[] = [
  [/^k/i, "kg"],
  [/^g/i, "g"],
  [/^m/i, "ml"],
  [/^l/i, "l"],
];
const isArrow = (x: Control) => x.kind === "arrow_up" || x.kind === "arrow_down";
const pad2 = (n: number) => String(n).padStart(2, "0");

/** Temperatures, times and amounts the goal states, each as the display would show it. */
export function statedValues(goal: string): Stated[] {
  const out: Stated[] = [];
  const g = goal.toLowerCase();
  const temp = numberTarget(goal);
  if (temp !== null && TEMP_WORDS.test(goal))
    out.push({ kind: "temperature", num: String(temp), text: (m, c) => `${temp}${unitFor(m, c)}` });
  const a = AMOUNT.exec(g);
  if (a?.[1] && a[2]) {
    const unit = AMOUNT_UNIT.find(([re]) => re.test(a[2] as string))?.[1] ?? a[2];
    const n = a[1];
    out.push({ kind: "amount", num: n.replace(/[.,].*/, ""), text: () => `${n} ${unit}` });
  }
  const colon = /\b(\d{1,2}):(\d{2})\b/.exec(g);
  const h = /(\d+)\s*(?:hours?|hrs?)\b/.exec(g);
  const m = /(\d+)\s*(?:-\s*)?(?:minutes?|mins?)\b/.exec(g);
  const s = /(\d+)\s*(?:-\s*)?(?:seconds?|secs?)\b/.exec(g);
  let time: string | null = null;
  let num = "";
  if (colon?.[1] && colon[2]) {
    time = `${Number(colon[1])}:${colon[2]}`;
    num = String(Number(colon[1]));
  } else if (h?.[1]) {
    time = `${Number(h[1])}:${pad2(m?.[1] ? Number(m[1]) : 0)} h`;
    num = String(Number(h[1]));
  } else if (m?.[1] || s?.[1]) {
    time = `${m?.[1] ? Number(m[1]) : 0}:${pad2(s?.[1] ? Number(s[1]) : 0)}`;
    num = String(Number(m?.[1] ?? s?.[1]));
  }
  if (time) {
    const shown = time;
    out.push({ kind: "time", num, text: () => shown });
  }
  return out;
}

/** The controls made for a kind of value: its group, or (amounts) a weight or amount control. */
function forKind(x: Control, kind: Stated["kind"]): boolean {
  if (x.statusLight || x.kind === "keypad_digit" || x.kind === "dial_position") return false;
  if (kind === "amount")
    return /\b(weight|amount|quantity)\b/i.test(`${x.label} ${x.meaning ?? ""}`);
  return x.group === kind;
}

interface Plan {
  /** A function button pressed first (a timer key before the ring), if any. */
  fn?: string;
  /** The control turned or pressed until the display shows the value. */
  set: Step;
  ids: string[];
}

/** Which control sets the value, and how. Null when no single control is clearly made for it. */
function valuePlan(
  map: PanelMap,
  goal: string,
  v: Stated,
  steps: readonly Step[],
  c: (s: Step) => Control,
): Plan | null {
  // A number pad enters times and amounts itself (the keypad rules); arrows set temperatures.
  if (v.kind !== "temperature" && map.controls.some((x) => x.kind === "keypad_digit")) return null;
  const mine = map.controls.filter((x) => forKind(x, v.kind));
  const rings = map.controls.filter(
    (x) =>
      x.kind === "dial" &&
      x.options.length === 0 &&
      !x.statusLight &&
      ["navigation", "other", "mode"].includes(x.group),
  );
  const until = (x: Control): Step => ({
    controlId: x.id,
    action: "press_until",
    until: v.text(map, x),
  });
  // 1. A dial for this value with no printed settings: turn it.
  const dials = mine.filter((x) => x.kind === "dial" && x.options.length === 0);
  if (dials.length === 1 && dials[0]) return { set: until(dials[0]), ids: [dials[0].id] };
  // Nothing on the panel is made for a temperature, but its display shows one (°C/°F) and it has one
  // plain dial (a thermostat whose dial the Scan called a selection dial): that dial sets it.
  if (
    v.kind === "temperature" &&
    mine.length === 0 &&
    /°|℃|℉/.test(map.display?.unit ?? "") &&
    rings.length === 1 &&
    rings[0]
  )
    return { set: until(rings[0]), ids: [rings[0].id] };
  // 2. Up/down arrows for it (a stepper), when the display rule didn't already set them.
  const up = mine.find((x) => x.kind === "arrow_up");
  if (up) {
    if (v.kind === "temperature") return null;
    const set: Step = { controlId: up.id, action: "press_until", until: v.text(map, up) };
    if (steps.some((s) => c(s).group === up.group && isArrow(c(s)) && s.action === "press_until"))
      return null;
    return { set, ids: mine.filter(isArrow).map((x) => x.id) };
  }
  // 3. A button for it: the only one, else the one the goal names.
  const buttons = mine.filter(
    (x) =>
      x.kind === "button" && x.options.length === 0 && !blankButton(x) && x.pressMode !== "hold",
  );
  const named = buttons.filter(
    (x) => goalMentions(goal, x.meaning ?? "") || goalMentions(goal, printedName(x.label)),
  );
  const fn = buttons.length === 1 ? buttons[0] : named.length === 1 ? named[0] : undefined;
  if (!fn) return null;
  // With one plain ring or dial on the panel (no printed settings), the button picks the job and the
  // ring sets the value; otherwise the button itself steps until the display shows it.
  if (rings.length === 1 && rings[0])
    return { fn: fn.id, set: until(rings[0]), ids: [fn.id, rings[0].id] };
  // A time or amount on a button alone is R7's ("press until the time shows", in the goal's words).
  if (v.kind !== "temperature") return null;
  return { set: until(fn), ids: [fn.id] };
}

/** Put the plan into the steps: replace the control's step, else go before Start. */
function applyPlan(steps: Step[], plan: Plan, c: (s: Step) => Control): Step[] {
  const setId = plan.set.controlId;
  const startAt = (xs: Step[]) => {
    const i = xs.findIndex((s) => c(s).group === "start");
    return i >= 0 ? i : xs.length;
  };
  const sameGroup = (s: Step) => {
    const a = c(s);
    const b = c(plan.set);
    return isArrow(a) && isArrow(b) && a.group === b.group;
  };
  let out = steps.filter((s) => s.controlId !== setId && !sameGroup(s));
  if (plan.fn) {
    let fi = out.findIndex((s) => s.controlId === plan.fn);
    if (fi < 0) {
      const k = startAt(out);
      out = [...out.slice(0, k), { controlId: plan.fn, action: "press" }, ...out.slice(k)];
      fi = k;
    } else if ((out[fi] as Step).action !== "press") {
      out = out.map((s, i) => (i === fi ? { controlId: plan.fn as string, action: "press" } : s));
    }
    return [...out.slice(0, fi + 1), plan.set, ...out.slice(fi + 1)];
  }
  const at = steps.findIndex((s) => s.controlId === setId || sameGroup(s));
  if (at >= 0) {
    const k = steps.slice(0, at).filter((s) => s.controlId !== setId && !sameGroup(s)).length;
    return [...out.slice(0, k), plan.set, ...out.slice(k)];
  }
  const k = startAt(out);
  return [...out.slice(0, k), plan.set, ...out.slice(k)];
}

const RUN_WORDS = /\b(run|start|begin|go)\b/i;
const CANCEL_WORDS = /\b(reset|cancel|clear|stop|off|turn off)\b/i;

/**
 * Deterministic checks, in order. Each is general (no appliance-specific logic):
 * R0 drop unknown ids and status lights; R1 power first; R2 no unasked timed/cancel controls (or
 * buttons whose hold is unknown); R3 cycle choices
 * the goal didn't name are dropped; R4 options buttons → "press until <option>"; R5 hold vs press (a printed hold wins);
 * R6 numeric targets from the display; R7 toggles once, no needless repeats, counts from the goal
 * (and presses of an add-time button from the goal's time);
 * R8 Start goes last (and is added when a "run …" goal picks a cycle but never presses it).
 */
export function applyRules(
  map: PanelMap,
  goal: string,
  input: readonly Step[],
  toggles: RuleToggles = {},
): RulesResult {
  const on = (r: RuleId) => toggles[r] !== false;
  const fired: string[] = [];
  const fire = (r: string) => {
    if (!fired.includes(r)) fired.push(r);
  };
  const c = (s: Step) => byId(map, s.controlId) as Control;
  let steps = input.filter((s) => byId(map, s.controlId));
  const usedIds = () => new Set(steps.map((s) => s.controlId));
  if (steps.length < input.length) fire("R0 unknown ids dropped");
  // R0 status lights ("Clean", "Sanitized") are never pressed.
  const lit = steps.length;
  steps = steps.filter((s) => !c(s).statusLight);
  if (steps.length < lit) fire("R0 status light dropped");

  // R0 kinds: "turn" only on dials; a slider slides; anything else is pressed. Never invent a dial.
  steps = steps.map((s) => {
    const x = c(s);
    const isDial = x.kind === "dial" || x.kind === "dial_position";
    if (s.action === "turn_to" && !isDial) {
      fire("R0 turn only on dials");
      return x.kind === "slider"
        ? { controlId: s.controlId, action: "slide", ...(s.until ? { until: s.until } : {}) }
        : { controlId: s.controlId, action: "press" };
    }
    if (s.action === "slide" && x.kind !== "slider") {
      fire("R0 slide only on sliders");
      return isDial
        ? { controlId: s.controlId, action: "turn_to", ...(s.until ? { until: s.until } : {}) }
        : { controlId: s.controlId, action: "press" };
    }
    return s;
  });

  // R1 power first: when most multi-step recipes start with the power control.
  const power = map.controls.find((x) => x.group === "power" && x.kind !== "dial_position");
  if (on("R1") && power && steps.length > 1) {
    const multi = map.recipes.filter((r) => r.steps.length > 1);
    const startsWith = multi.filter((r) => r.steps[0]?.controlId === power.id).length;
    if (multi.length && startsWith / multi.length >= 0.8 && steps[0]?.controlId !== power.id) {
      steps = [
        { controlId: power.id, action: "press" },
        ...steps.filter((s) => s.controlId !== power.id),
      ];
      fire("R1 power first");
    }
  }

  // R2 unasked timed / cancel controls.
  const before2 = steps.length;
  // The "Enter …" step right after a dropped setting belongs to it (Power Level → enter the level).
  let droppedSetting = false;
  steps = steps.filter((s) => {
    if (!on("R2")) return true;
    const x = c(s);
    const after = droppedSetting;
    droppedSetting = false;
    if (after && s.action === "enter") return false;
    // A control whose hold job the goal asks for is asked, whatever its group (Set Clock → lock).
    if (x.holdFunction && !holdOnly(x) && goalWantsHold(goal, x)) return true;
    // A button the person couldn't explain, or a blank one (nothing printed, no icon: what it does
    // is a guess), is pressed only when the goal names it.
    if (x.holdUnknown || blankButton(x))
      return goalMentions(goal, printedName(x.label)) || goalMentions(goal, x.function);
    if (
      x.group === "time" &&
      !TIME_WORDS.test(goal) &&
      !goalMentions(goal, printedName(x.label)) &&
      !goalMentions(goal, x.function)
    )
      return false;
    if (x.group === "cancel" && !CANCEL_WORDS.test(goal)) return false;
    // A setting button (Level, Temp, Power Level, a mode button) the goal doesn't ask about, even
    // when a recipe includes it; kept only when the recipe marks it required AND a person confirmed
    // that control in the confirm step (5g: a fresh, unchecked read can't force a setting).
    if (
      isSetting(x) &&
      !(s.required && x.confirmed) &&
      !goalMentions(goal, printedName(x.label)) &&
      !(plainSetting(x) && goalOverlaps(goal, printedName(x.label))) &&
      !x.options.some((o) => optionNamed(map, goal, x, o, usedIds()))
    ) {
      droppedSetting = true;
      return false;
    }
    return true;
  });
  if (steps.length < before2) fire("R2 unasked timed/cancel/setting/unknown dropped");

  // R3 cycle choices the goal didn't name (keep the named ones; if none named, keep the first).
  const isCycle = (x: Control) =>
    x.group === "cycle" &&
    (x.kind === "button" || x.kind === "dial_position") &&
    x.options.length === 0;
  const cycleSteps = steps.filter((s) => isCycle(c(s)));
  if (on("R3") && cycleSteps.length > 0) {
    const named = cycleSteps.filter((s) => goalMentions(goal, c(s).label));
    const keep = new Set((named.length ? named : cycleSteps.slice(0, 1)).map((s) => s.controlId));
    const before3 = steps.length;
    steps = steps.filter((s) => !isCycle(c(s)) || keep.has(s.controlId));
    if (steps.length < before3) fire("R3 unasked cycle choices dropped");
  }

  // R4 a button that steps through printed options → "press until <option> is lit";
  //    a dial with printed positions → "turn to <position>".
  const questions: AskQuestion[] = [];
  steps = steps.flatMap((s): Step[] => {
    const x = c(s);
    // A dial turn needs a real position: the one the step names, else the one the goal names,
    // else drop the step and ask (never "Turn the dial to Cycle").
    if (on("R4") && x.kind === "dial" && s.action === "turn_to") {
      const valid =
        x.options.find((o) => o.toLowerCase() === (s.until ?? "").toLowerCase()) ??
        (s.until ? partialOption(map, x, s.until) : undefined);
      if (valid) return [{ ...s, until: valid }];
      // The most specific named option wins ("More Dry" over "Dry").
      const named = x.options
        .filter((o) => optionNamed(map, goal, x, o, usedIds()))
        .sort((a, b) => b.length - a.length)[0];
      const picked =
        named ?? partialOption(map, x, goal) ?? fabricOption(x, goal) ?? timeOption(x, goal);
      if (picked) {
        fire("R4 dial position from the goal");
        return [{ ...s, until: picked }];
      }
      fire("R4 dial with no position: ask");
      // One question per control, even when the answer turned the same dial twice.
      if (!questions.some((q) => q.controlId === x.id)) questions.push(dialQuestion(x));
      return [];
    }
    return [s];
  });
  steps = steps.map((s) => {
    const x = c(s);
    // A hold the goal doesn't ask for becomes a press (R5), so it gets the option too.
    if (!on("R4") || x.options.length === 0) return s;
    if (s.action === "hold" && goalWantsHold(goal, x)) return s;
    if (x.kind !== "button" && x.kind !== "dial" && x.kind !== "slider") return s;
    const opt = x.options
      .filter((o) => optionNamed(map, goal, x, o, usedIds()))
      .sort((a, b) => b.length - a.length)[0];
    if (!opt) {
      // Never a press count on a button whose options have their own lights: the starting
      // light varies. With no option named, press until the wanted one is lit.
      if (x.kind === "button" && s.action === "press" && (s.times ?? 1) > 1) {
        fire("R4 press count → press until lit");
        return { controlId: s.controlId, action: "press_until", until: "the one you want" };
      }
      return s;
    }
    const action = x.kind === "dial" ? "turn_to" : x.kind === "slider" ? "slide" : "press_until";
    if (s.action === action && s.until === opt) return s;
    fire(
      x.kind === "dial"
        ? "R4 turn dial to position"
        : x.kind === "slider"
          ? "R4 slide to position"
          : x.group === "mode"
            ? "R4 press until mode shows"
            : "R4 press until option is lit",
    );
    return { controlId: s.controlId, action, until: opt };
  });

  // R5 hold vs press.
  steps = steps.map((s) => {
    const x = c(s);
    if (!on("R5")) return s;
    // Hold when the panel prints a hold for this job: a hold-only control ("Hold 3 Sec" under
    // Display On/Off), or a goal that asks for the hold job ("lock the controls" on Set Clock).
    if (goalWantsHold(goal, x)) {
      if (s.action !== "hold" || s.seconds !== (x.holdSeconds ?? null)) {
        fire("R5 hold N seconds");
        return { controlId: s.controlId, action: "hold", seconds: x.holdSeconds ?? null };
      }
      return s;
    }
    if (s.action === "hold") {
      fire("R5 hold → press (hold is a different function)");
      return { controlId: s.controlId, action: "press" };
    }
    return s;
  });

  // R6 numeric target from the display (arrows only).
  const target = numberTarget(goal);
  const arrowIdx = steps.findIndex((s) => ["arrow_up", "arrow_down"].includes(c(s).kind));
  if (on("R6") && target !== null && arrowIdx !== -1) {
    const ref = c(steps[arrowIdx] as Step);
    const pair = map.controls.filter(
      (x) => (x.kind === "arrow_up" || x.kind === "arrow_down") && x.group === ref.group,
    );
    const up = pair.find((x) => x.kind === "arrow_up")?.id;
    const down = pair.find((x) => x.kind === "arrow_down")?.id;
    const computed = setNumber(map, up, down, target);
    const others = steps.filter(
      (s) => !["arrow_up", "arrow_down"].includes(c(s).kind) || c(s).group !== ref.group,
    );
    const next = [...others.slice(0, arrowIdx), ...computed, ...others.slice(arrowIdx)];
    if (JSON.stringify(next) !== JSON.stringify(steps))
      fire("R6 direction and count from the display");
    steps = next;
  }

  // R6 a value the goal states (a temperature, a time, an amount): set it on the control made for it,
  //    "until the display shows …", in the panel's own units, before Start (never converted).
  if (on("R6")) {
    for (const v of statedValues(goal)) {
      // The number names a programme the answer already picked ("the 15 minute wash"): not a setting.
      const inChoice = steps.some((s) => {
        const x = c(s);
        if (!s.until || /^\d/.test(s.until)) return false;
        const shown = `${s.until} ${printedOption(x, s.until) ?? ""}`;
        return new RegExp(`(^|[^\\d])${v.num}([^\\d]|$)`).test(shown);
      });
      if (inChoice) continue;
      const plan = valuePlan(map, goal, v, steps, c);
      if (!plan) continue;
      // Still asking about another control (which cycle?): answer that first.
      if (questions.some((q) => !plan.ids.includes(q.controlId ?? ""))) continue;
      // The answer already sets it to this number in its own words ("until 40 minutes"): keep it.
      const own = steps.find((s) => s.controlId === plan.set.controlId);
      if (
        own?.action === "press_until" &&
        own.until &&
        new RegExp(`(^|[^\\d])${v.num}([^\\d]|$)`).test(own.until)
      )
        continue;
      const before = JSON.stringify(steps);
      steps = applyPlan(steps, plan, c);
      for (const id of plan.ids) {
        const qi = questions.findIndex((q) => q.controlId === id);
        if (qi >= 0) questions.splice(qi, 1);
      }
      if (JSON.stringify(steps) !== before) fire(`R6 ${v.kind} from the goal`);
    }
  }

  // R7 toggles once; merge repeats of the same control; counts from the goal for arrows.
  if (on("R7")) steps = r7(steps);
  if (on("R8")) {
    steps = cycleDial(r8(steps));
    const ordered = programmeFirst(steps, c);
    if (JSON.stringify(ordered) !== JSON.stringify(steps)) {
      fire("R8 programme before options");
      steps = ordered;
    }
  }
  return { steps, fired, ...(questions.length ? { questions } : {}) };

  function r7(input7: Step[]): Step[] {
    let steps = input7;
    const merged: Step[] = [];
    for (const s of steps) {
      const x = c(s);
      const prev = merged.find((m) => m.controlId === s.controlId);
      const isDigit = x.kind === "keypad_digit";
      if (prev && !isDigit) {
        if (x.kind === "arrow_up" || x.kind === "arrow_down") {
          if (
            prev.action === "press" &&
            s.action === "press" &&
            merged[merged.length - 1] === prev
          ) {
            prev.times = (prev.times ?? 1) + (s.times ?? 1);
            continue;
          }
        }
        fire(x.kind === "toggle" ? "R7 toggle pressed once" : "R7 repeated control removed");
        continue;
      }
      merged.push({ ...s });
    }
    steps = merged;
    for (const s of steps) {
      const x = c(s);
      if (x.kind === "toggle" && (s.times ?? 1) !== 1) {
        s.times = 1;
        fire("R7 toggle pressed once");
      }
      if (
        x.kind !== "toggle" &&
        x.kind !== "keypad_digit" &&
        s.action === "press" &&
        (s.times ?? 1) > 1 &&
        !["arrow_up", "arrow_down"].includes(x.kind)
      ) {
        const n = countFromGoal(goal);
        if (n === null) {
          s.times = 1;
          fire("R7 repeated presses removed");
        }
      }
    }
    // A button that adds a fixed time per press ("Add 30 Sec"): the number of presses comes from
    // the goal's time and the step size (1:30 → 3 presses); unknown step or a time it can't reach
    // in whole presses → "press until the display shows 1:30".
    // "cook for 2 minutes using add 30 seconds": the button's name isn't part of the time, and
    // the named add-time button is how the time gets set (other time entry is dropped).
    const namesAdd = ADD_PHRASE.test(goal);
    const want = goalSeconds(goal.replace(ADD_PHRASE, " "));
    const n = countFromGoal(goal);
    const isAdd = (s: Step) => s.action === "press" && addsTime(c(s));
    if (steps.some(isAdd)) {
      steps = steps.map((s) => {
        const x = c(s);
        if (!isAdd(s)) return s;
        if (n !== null) {
          if ((s.times ?? 1) !== n) fire("R7 count from the goal");
          return n > 1 ? { ...s, times: n } : { controlId: s.controlId, action: "press" };
        }
        if (want === null || want <= 0) return s;
        const per = stepSeconds(x);
        if (per && want % per === 0) {
          const times = want / per;
          if ((s.times ?? 1) !== times) fire("R7 presses from the time per press");
          return times > 1 ? { ...s, times } : { controlId: s.controlId, action: "press" };
        }
        fire("R7 press until the time shows");
        return { controlId: s.controlId, action: "press_until", until: clockText(want) };
      });
      if (namesAdd) {
        const before = steps.length;
        steps = steps.filter(
          (s) => addsTime(c(s)) || (c(s).group !== "time" && c(s).kind !== "keypad_digit"),
        );
        if (steps.length < before) fire("R7 other time entry dropped (add-time button named)");
      }
    }
    const count = countFromGoal(goal);
    if (count !== null && target === null) {
      const arrows = steps.filter(
        (s) => ["arrow_up", "arrow_down"].includes(c(s).kind) && s.action === "press",
      );
      if (arrows.length === 1 && (arrows[0] as Step).times !== count) {
        (arrows[0] as Step).times = count;
        fire("R7 count from the goal");
      }
    }
    return steps;
  }

  /**
   * R8 the cycle dial is set right after Power, and a run on a panel whose cycle is picked on a
   * dial always sets it: from the goal ("towels" → Cottons), or one short question with choices.
   */
  function cycleDial(input: Step[]): Step[] {
    const dials = map.controls.filter(
      (x) => x.kind === "dial" && x.group === "cycle" && x.options.length > 0 && !x.statusLight,
    );
    if (dials.length !== 1) return input;
    const d = dials[0] as Control;
    const at = input.findIndex((s) => s.controlId === d.id);
    if (at !== -1) {
      const rest = input.filter((_, i) => i !== at);
      const spot = dialSpot(map, rest);
      if (spot === at) return input;
      fire("R8 cycle dial set right after Power");
      return [...rest.slice(0, spot), input[at] as Step, ...rest.slice(spot)];
    }
    const runs = input.some((s) => c(s).group === "start");
    const otherCycle = input.some((s) => c(s).group === "cycle");
    if (!runs || otherCycle || questions.some((q) => q.controlId === d.id)) return input;
    const pos =
      d.options
        .filter((o) => optionNamed(map, goal, d, o, usedIds()))
        .sort((a, b) => b.length - a.length)[0] ??
      partialOption(map, d, goal) ??
      fabricOption(d, goal) ??
      timeOption(d, goal);
    if (!pos) {
      fire("R8 cycle dial not set: ask");
      questions.push(dialQuestion(d));
      return input;
    }
    fire("R8 cycle dial set from the goal");
    const spot = dialSpot(map, input);
    return [
      ...input.slice(0, spot),
      { controlId: d.id, action: "turn_to", until: pos },
      ...input.slice(spot),
    ];
  }

  /**
   * R8 Start goes last: Start / Resume / Hold-to-Start moves to the final step. A step after it that
   * the goal named moves before it; a step after it the goal didn't name is dropped.
   */
  function r8(input8: Step[]): Step[] {
    const isStart = (x: Control) => x.group === "start";
    const first = input8.findIndex((s) => isStart(c(s)));
    if (first === -1) {
      // A goal that says to run something ("run a heavy wash") and an answer that picks a cycle
      // but never presses Start: add the panel's one Start button at the end.
      const start = map.controls.filter((x) => isStart(x) && !x.statusLight);
      // Something set up to run (a cycle, a time, a temperature, an option), not just power.
      const setsUp = input8.some((s) =>
        ["cycle", "time", "temperature", "option"].includes(c(s).group),
      );
      if (start.length === 1 && setsUp && (RUN_WORDS.test(goal) || usesApplianceVerb(map, goal))) {
        fire("R8 Start added for a run goal");
        const st = start[0] as Control;
        return [
          ...input8,
          st.pressMode === "hold"
            ? { controlId: st.id, action: "hold", seconds: st.holdSeconds ?? null }
            : { controlId: st.id, action: "press" },
        ];
      }
      return input8;
    }
    const starts = input8.filter((s) => isStart(c(s)));
    const before = input8.slice(0, first).filter((s) => !isStart(c(s)));
    const after = input8.slice(first + 1).filter((s) => !isStart(c(s)));
    const named = (s: Step) => {
      const x = c(s);
      return goalMentions(goal, x.label) || (s.until ? goalNamesOption(goal, s.until) : false);
    };
    const keep = after.filter(named);
    if (keep.length) fire("R8 named step moved before Start");
    if (keep.length < after.length) fire("R8 unasked step after Start dropped");
    return [...before, ...keep, ...starts];
  }
}
