/** Teach 1 (cloud, photo): the map prompt and schema, parsing, stable ids, and the confirm step. */
import { addsTime, holdOnly, ownHoldJob, stepSeconds } from "./goal";
import { linkHoldPairs } from "./holds";
import { uprightFromTextTop, uprightOf } from "./orient";
import { displayFromText, halfWidth, iconName, isLatinScript } from "./printed";
import type { Box, Control, Corrections, PanelMap } from "./types";
import { GROUPS, KINDS, ROLES } from "./types";
import { cleanRoles, cleanTarget } from "./semantics";

export const MAP_PROMPT = [
  "This photo shows the control panel of a home appliance or device. Build a control map for an accessibility app that will highlight which controls to press.",
  "appliance: what it is, generic words only (no brand), e.g. bread maker.",
  "cutOff: true if some of the panel's controls are cut off at the edge of the photo (part of the panel is outside it); otherwise false.",
  "textTop: which edge of the photo the tops of the printed letters on the panel point to: top if the text reads normally; right or left if the photo is sideways; bottom if it is upside down. Boxes are always for the photo exactly as sent.",
  "display: if a screen shows a number (a set temperature, a time), currentValue is that number and unit its unit (e.g. 180, °C); otherwise null for both. If no number is shown but a temperature unit is printed for it (e.g. Set 350°F), unit is that unit. Use the SET value if a set value is shown separately from a measured one. text: everything the display shows, exactly as printed in any script (e.g. 22℃, 0:00, 解凍), or null if it is blank or there is no display.",
  "The panel may be printed in any language or script. Copy printed text exactly as printed; give meanings and options in English.",
  "controls: EVERY physical control a person can press, turn or slide. One entry per physical control: never one entry for two buttons. Do not include controls you cannot see. Status lights that only show a state (e.g. Ready, Done) are not controls: leave them out.",
  "- id: short unique snake_case id.",
  "- printedText: the text printed on or next to it, exactly as printed, in its own script (e.g. Start, 加热, スタート). Empty string if it has only an icon.",
  "- language: the language of printedText in English words (English, Chinese, Japanese, …). Empty string if it has no words (icons only: no language).",
  "- meaning: what printedText means, in short English (1–3 words, e.g. Bake, Knead, Start). If printedText is English, copy it. For arrows or +/− buttons with no words of their own, name what they adjust from the nearest printed label and the heading over them (e.g. Left zone heat up, Right zone heat down).",
  "- icon: if it has only an icon, describe the icon in a few words (e.g. speaker icon, sun icon, bell icon); otherwise null.",
  "- kind: button | toggle (each press switches between two states, e.g. °C/°F, sound on/off) | arrow_up | arrow_down | dial (a knob) | dial_position (a printed position around a knob; set dial to the knob's id) | keypad_digit | slider.",
  "- group: power | cycle (picks a program) | option (adds to a program) | temperature | time | keypad | start | cancel | navigation | volume | channel | mode | other.",
  "- function: what pressing it does, plain words, at most 10 words.",
  '- printedText: never include printed hold text ("Hold 3 Sec") or a second printed name; those go in holdSeconds and holdFunction.',
  '- pressMode: hold if the control must be held to do its main job (e.g. "Hold to Start"), or if "Hold N Sec" is printed on or under it and no second name is printed for the hold; otherwise press.',
  '- holdSeconds: seconds printed on, under or next to it ("Hold 3 Sec" → 3); otherwise null. Printed "Hold N Sec" text always sets this.',
  '- holdFunction: what holding it does, if a second name or icon is printed for the hold (e.g. "Lock" printed under "Timer" → "lock the buttons"; quick preheat); otherwise null. Use the printed words, so a person can ask for either name.',
  '- holdWith: if the hold needs two buttons held together (a bracket, line or key symbol printed across both, e.g. a key icon with "3 sec." spanning two buttons), the id of the other button, and set holdSeconds and holdFunction on both; otherwise null.',
  "- options: for a button, the printed options it steps through or selects (lights or words next to it), in order; for a mode button, the modes it steps through (e.g. Bake, Dough, Jam); for a dial (knob) or slider, its printed positions in order (words or numbers, e.g. Low, Medium, High or 10, 20, 40); otherwise []. In English: translate options printed in another language.",
  "- printedOptions: the same options exactly as printed, same order (e.g. 高, 中, 低); [] if there are none.",
  "- roles: every one that applies, else []: start (starts or resumes the main job), cancel (stops, pauses or clears), off (switches the appliance off), setsTime (sets a time or timer, then digits or arrows), setsPower (sets a power or heat level), setsAmount (sets an amount, weight or size), addsTime (each press adds a fixed time), hasHold (holding it does something), dial (turned, not pressed), programSelector (picks the main program or mode), optionSelector (adds or changes an option of a program).",
  "- target: what it acts on, 1–4 words (e.g. crust colour, left zone temperature, timer). For arrows or +/− under a shared heading: the nearest label plus the heading.",
  "- isIconOnly: true if no printed word on or next to it says what it is.",
  "- confidence: 0–1, how sure you are of its label and function.",
  "- mergedOrUncertain: true if your box may cover two or more physical buttons, or you are unsure it is one control.",
  "- box_2d: [ymin, xmin, ymax, xmax] normalized to 0–1000.",
].join("\n");

const BOX2D = { type: "array", items: { type: "integer" }, minItems: 4, maxItems: 4 };

export const MAP_SCHEMA = {
  type: "object",
  properties: {
    appliance: { type: "string" },
    textTop: { type: "string", enum: ["top", "right", "bottom", "left"] },
    cutOff: { type: "boolean" },
    display: {
      type: "object",
      properties: {
        currentValue: { type: ["number", "null"] },
        unit: { type: ["string", "null"] },
        text: { type: ["string", "null"] },
      },
      required: ["currentValue", "unit", "text"],
    },
    controls: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          printedText: { type: "string" },
          language: { type: "string" },
          meaning: { type: "string" },
          icon: { type: ["string", "null"] },
          kind: { type: "string", enum: [...KINDS] },
          group: { type: "string", enum: [...GROUPS] },
          function: { type: "string" },
          pressMode: { type: "string", enum: ["press", "hold"] },
          holdSeconds: { type: ["integer", "null"] },
          holdFunction: { type: ["string", "null"] },
          holdWith: { type: ["string", "null"] },
          options: { type: "array", items: { type: "string" } },
          printedOptions: { type: "array", items: { type: "string" } },
          isIconOnly: { type: "boolean" },
          confidence: { type: "number" },
          mergedOrUncertain: { type: "boolean" },
          dial: { type: "string" },
          roles: { type: "array", items: { type: "string", enum: [...ROLES] } },
          target: { type: "string" },
          box_2d: BOX2D,
        },
        required: [
          "id",
          "printedText",
          "language",
          "meaning",
          "icon",
          "kind",
          "group",
          "function",
          "pressMode",
          "holdSeconds",
          "holdFunction",
          "holdWith",
          "options",
          "printedOptions",
          "isIconOnly",
          "confidence",
          "mergedOrUncertain",
          "roles",
          "target",
          "box_2d",
        ],
      },
    },
  },
  required: ["appliance", "textTop", "display", "controls"],
};

/** A control as the Scan model writes it; maps read before printed text existed have `label`. */
type RawControl = Omit<Control, "box" | "label" | "icon" | "roles" | "target"> & {
  box_2d: number[];
  label?: string;
  icon?: string | null;
  roles?: unknown;
  target?: unknown;
};

const ENGLISH = /^(english|en)\b/i;

/**
 * The English working name the rules use: the printed text when it's English, else its English
 * meaning; icon-only controls: the icon in brackets ("[snowflake icon]"), as before.
 */
/** The name of a button with nothing printed on it, no icon and no meaning. */
export const BLANK_NAME = "Blank button";

export function workingLabel(c: {
  label?: string;
  printedText?: string;
  language?: string;
  meaning?: string;
  icon?: string | null;
  isIconOnly?: boolean;
  id?: string;
}): string {
  if (c.label !== undefined) return c.label;
  const printed = halfWidth(c.printedText ?? "")
    .replace(/\s+/g, " ")
    .trim();
  const icon = c.icon?.trim().replace(/^\[|\]$/g, "");
  // Icons only: what it does (from the icon), never a bracketed placeholder.
  if (icon && (!printed || c.isIconOnly)) {
    const m = c.meaning?.trim();
    return m ? m.charAt(0).toUpperCase() + m.slice(1) : iconName(icon);
  }
  const english = !c.language || ENGLISH.test(c.language.trim());
  if (printed && english && isLatinScript(printed)) return printed;
  // Nothing printed, no icon, no meaning: a blank button, never its raw id ("button_unknown").
  return c.meaning?.trim() || printed || BLANK_NAME;
}

/** The printed-text fields a Scan adds, kept only when the model gave them. */
function printedFields(c: Omit<RawControl, "box_2d">): Partial<Control> {
  const out: Partial<Control> = {};
  if (c.printedText !== undefined) out.printedText = c.printedText;
  // Icons only: no words, so no language (never "English").
  if (c.language && (c.printedText === undefined || c.printedText.trim()))
    out.language = c.language;
  if (c.meaning) out.meaning = c.meaning;
  // Icons only: the meaning always comes from the icon when the model gave none.
  else if (c.icon?.trim() && (c.isIconOnly || !c.printedText?.trim()))
    out.meaning = iconName(c.icon).toLowerCase();
  if (c.icon) out.icon = c.icon;
  const po = c.printedOptions ?? [];
  const opts = c.options ?? [];
  if (
    po.length &&
    po.some((p, i) => p.trim().toLowerCase() !== (opts[i] ?? "").trim().toLowerCase())
  )
    out.printedOptions = po;
  return out;
}

/** "Hold 3 sec" / "hold 5 seconds" in a label → 3 / 5. */
export function holdSecondsFromLabel(label: string): number | null {
  const m = /\bhold\s*(\d+)\s*s(?:ec(?:ond)?s?)?\b/i.exec(label);
  return m ? Number(m[1]) : null;
}

/** Parse the cloud's raw map: box_2d → 0–1 boxes, hold seconds re-read from labels by code, unique ids. */
export function fromRawMap(raw: {
  appliance: string;
  upright?: number | null;
  textTop?: string | null;
  cutOff?: boolean | null;
  display?: { currentValue: number | null; unit: string | null; text?: string | null } | null;
  controls: RawControl[];
}): PanelMap {
  const seen = new Set<string>();
  const controls = raw.controls.map(({ box_2d, ...rc }) => {
    // The printed-text fields are added back below only when the model gave them.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { printedText, language, meaning, icon, printedOptions, roles, target, ...rest } = rc;
    // Roles and target from the Scan: known roles only; absent on maps read before they existed.
    const sem: Partial<Control> = {};
    if (roles !== undefined) sem.roles = cleanRoles(roles);
    const t = cleanTarget(target);
    if (t) sem.target = t;
    const c = { ...rest, ...sem, label: workingLabel(rc) };
    let id = c.id || "control";
    for (let n = 2; seen.has(id); n++) id = `${c.id}_${n}`;
    seen.add(id);
    const [y0 = 0, x0 = 0, y1 = 0, x1 = 0] = box_2d;
    const fromLabel = holdSecondsFromLabel(c.label);
    const holdSeconds = c.holdSeconds ?? fromLabel;
    // Printed hold text with no second name for the hold: holding is how it does its main job.
    // (Never for one half of a two-button hold: holding it alone does nothing.)
    const printedHoldOnly =
      holdSeconds !== null &&
      !c.holdWith &&
      holdOnly({ ...c, holdSeconds, pressMode: c.pressMode } as Control);
    const adds = addsTime({ ...c, holdSeconds } as Control)
      ? { addsSeconds: stepSeconds({ ...c } as Control) }
      : {};
    return {
      ...c,
      ...printedFields(rc),
      ...adds,
      id,
      options: c.options ?? [],
      holdSeconds,
      // A separate printed hold job ("Hold 3 Sec To Cancel" on Start): the main job is a press.
      pressMode:
        /^\s*hold to\b/i.test(c.label) || printedHoldOnly
          ? ("hold" as const)
          : ownHoldJob({ ...c, holdSeconds } as Control)
            ? ("press" as const)
            : c.pressMode,
      box: { x: x0 / 1000, y: y0 / 1000, w: (x1 - x0) / 1000, h: (y1 - y0) / 1000 },
    };
  });
  // A dial's positions become its options when the model listed them as separate dial_position
  // controls but not on the dial itself (so "turn the dial to <position>" can be computed).
  const withPositions = controls.map((c) => {
    if (c.kind !== "dial" || c.options.length > 0) return c;
    const positions = controls.filter((p) => p.kind === "dial_position" && p.dial === c.id);
    return positions.length ? { ...c, options: positions.map((p) => p.label) } : c;
  });
  const linked = linkHoldPairs(withPositions as Control[]);
  // Which way a sideways photo turns is checked once more by the app (UPRIGHT_PICK_PROMPT).
  const upright = raw.textTop ? uprightFromTextTop(raw.textTop) : uprightOf(raw.upright);
  return {
    appliance: raw.appliance,
    display: readDisplay(raw.display),
    controls: linked,
    recipes: [],
    ...(upright ? { upright } : {}),
    ...(raw.cutOff === true ? { cutOff: true } : {}),
  };
}

/** The display as read: a number the model gave, else one read from the printed text (any script). */
function readDisplay(
  d: { currentValue: number | null; unit: string | null; text?: string | null } | null | undefined,
): PanelMap["display"] {
  if (!d) return { currentValue: null, unit: null };
  const text = d.text?.trim() ? d.text : null;
  if (d.currentValue !== null || !text)
    return { currentValue: d.currentValue, unit: d.unit, ...(text ? { text } : {}) };
  const read = displayFromText(text);
  // A clock ("1:30") is not a setting the arrows count to: keep it as text only.
  return read.unit === "time"
    ? { currentValue: null, unit: d.unit, text }
    : { currentValue: read.currentValue, unit: d.unit ?? read.unit, text };
}

/** Keypad digits get stable ids digit_0…digit_9 (the expansion code relies on them). */
export function canonicalizeMap(map: PanelMap): PanelMap {
  const rename = new Map<string, string>();
  const used = new Set<string>();
  const controls = map.controls.map((c) => {
    const d = c.label.trim();
    let id = c.id;
    if (c.kind === "keypad_digit" && /^\d$/.test(d)) id = `digit_${d}`;
    for (let n = 2; used.has(id); n++) id = `${c.id}_${n}`;
    used.add(id);
    rename.set(c.id, id);
    return { ...c, id, ...(c.dial ? { dial: c.dial } : {}) };
  });
  const r = (id: string): string => rename.get(id) ?? id;
  return {
    ...map,
    controls: controls.map((c) => (c.dial ? { ...c, dial: r(c.dial) } : c)),
    recipes: map.recipes.map((rc) => ({
      ...rc,
      options: rc.options.map((o) => ({ ...o, controlId: r(o.controlId) })),
      steps: rc.steps.map((s) => ({
        ...s,
        ...(s.controlId ? { controlId: r(s.controlId) } : {}),
        ...(s.upId ? { upId: r(s.upId) } : {}),
        ...(s.downId ? { downId: r(s.downId) } : {}),
      })),
    })),
  };
}

/** The questions the confirm step asks: icon-only, merged/uncertain or low-confidence controls. */
/** A button that steps through settings: group mode, or a setting button (cycle, option, temperature…) whose function says it selects or steps through them. */
export function isStepper(c: Control): boolean {
  if (c.group === "mode") return true;
  return (
    c.kind === "button" &&
    !["power", "start", "cancel", "keypad", "navigation", "volume", "channel"].includes(c.group) &&
    /\b(selects?|chooses?|steps?|modes?)\b|\b(cycles?|toggles?|goes) (through|between)\b/i.test(
      c.function,
    )
  );
}

/** Printed hold text, a printed second name, or a name that suggests a second job. */
function hasHoldText(c: Control): boolean {
  return (
    (c.holdSeconds !== null && c.holdSeconds !== undefined) ||
    Boolean(c.holdFunction) ||
    (c.roles ? c.roles.includes("hasHold") : /\b(hold|lock)\b/i.test(`${c.label} ${c.function}`))
  );
}

/**
 * Ask what holding does for a button or toggle with printed hold text or a second name, and for
 * icon-only buttons on a panel that prints hold text anywhere: small "Hold 3 sec" print under an
 * icon is easy to miss in a photo, and that is where second jobs (fast cool, lock) hide.
 */
export function asksHold(map: PanelMap, c: Control): boolean {
  if (c.kind !== "button" && c.kind !== "toggle") return false;
  // Already answered by a person (this read or a saved correction): don't ask again.
  if (c.holdUnknown || (c.confirmed && c.holdFunction)) return false;
  if (hasHoldText(c)) return true;
  return (
    c.isIconOnly && map.controls.some((o) => o.holdSeconds !== null && o.holdSeconds !== undefined)
  );
}

/** Choices from printed words only: this control's printed hold name, then other printed ones. */
export function holdChoices(map: PanelMap, c: Control): string[] {
  const all = [c.holdFunction, ...map.controls.map((o) => o.holdFunction)]
    .filter((x): x is string => Boolean(x?.trim()))
    .map((x) => x.trim());
  return [...new Set(all)];
}

export function confirmQuestions(
  map: PanelMap,
): { id: string; question: string; choices?: string[] }[] {
  const list = {
    id: "_all",
    question: `I found ${map.controls.length} controls: ${map.controls.map((c) => c.label).join(", ")}. Did I miss any, or count two buttons as one?`,
  };
  // A mode or stepping button with no options listed: ask what it steps through (stored as options).
  const stepsThrough = map.controls
    .filter((c) => c.kind === "button" && c.options.length === 0 && isStepper(c))
    .map((c) => ({
      id: `${c.id}:options`,
      question: `What does ${c.label} step through? (for example: Heat, Cool, Off)`,
    }));
  // A button that adds time: ask how much each press adds (the guess comes from its label).
  const adds = map.controls
    .filter((c) => addsTime(c))
    .map((c) => {
      const per = stepSeconds(c);
      return {
        id: `${c.id}:adds`,
        question: `Each press of ${c.label} adds how much?${per ? ` (my guess: ${per < 60 ? `${per} seconds` : `${per / 60} minute${per === 60 ? "" : "s"}`})` : ""}`,
      };
    });
  // Holding may do a second job: ask, with the printed words as choices (5e).
  const holds = map.controls
    .filter((c) => asksHold(map, c))
    .map((c) => ({
      id: `${c.id}:hold`,
      question: `What does holding ${c.label} do?`,
      choices: holdChoices(map, c),
    }));
  return [
    list,
    ...stepsThrough,
    ...adds,
    ...holds,
    ...map.controls
      .filter((c) => c.isIconOnly || c.mergedOrUncertain || c.confidence < 0.6)
      .map((c) => ({
        id: c.id,
        question: c.mergedOrUncertain
          ? `Is "${c.label}" one button, or several? (my guess: ${c.function})`
          : `What does the ${c.label} button do? (my guess: ${c.function}${c.holdFunction ? `; holding it: ${c.holdFunction}` : ""})`,
      })),
  ];
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

export function applyCorrections(map: PanelMap, corr: Corrections | undefined): PanelMap {
  if (!corr) return map;
  const out: Control[] = [];
  const removed = new Set(corr.remove ?? []);
  for (const c of map.controls) {
    if (removed.has(c.id)) continue;
    const parts = corr.split?.[c.id];
    if (parts?.length) {
      const horizontal = c.box.w >= c.box.h;
      parts.forEach((p, i) => {
        const n = parts.length;
        // Ids from the names the person gave ("heat_dry"), unique on the map; else "<id>_<n>".
        const named = p.label ? slug(p.label) : "";
        let id = p.id ?? (named || `${c.id}_${i + 1}`);
        const taken = (x: string) =>
          out.some((o) => o.id === x) || map.controls.some((o) => o.id === x && o.id !== c.id);
        for (let k = 2; !p.id && taken(id); k++) id = `${named || c.id}_${k}`;
        const box = horizontal
          ? { x: c.box.x + (c.box.w * i) / n, y: c.box.y, w: c.box.w / n, h: c.box.h }
          : { x: c.box.x, y: c.box.y + (c.box.h * i) / n, w: c.box.w, h: c.box.h / n };
        out.push({
          ...c,
          ...p,
          id,
          box,
          mergedOrUncertain: false,
          confirmed: true,
        } as Control);
      });
      continue;
    }
    const ren = corr.rename?.[c.id];
    out.push(ren ? { ...c, ...ren, isIconOnly: c.isIconOnly, confirmed: true } : c);
  }
  for (const a of corr.add ?? []) {
    const base = a.id ?? (slug(a.label) || "button");
    let id = base;
    for (let n = 2; out.some((c) => c.id === id); n++) id = `${base}_${n}`;
    out.push({
      kind: "button",
      group: "other",
      function: a.label,
      pressMode: "press",
      holdSeconds: null,
      holdFunction: null,
      options: [],
      isIconOnly: false,
      confidence: 1,
      mergedOrUncertain: false,
      ...a,
      id,
      confirmed: true,
    });
  }
  return { ...map, controls: out };
}

/**
 * A control's printed label, normalized for matching across reads of the same photo:
 * "START Resume", "Start/Resume" and "start resume" are one key.
 */
export function labelKey(label: string): string {
  return label
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

/**
 * Each control's key: its label key, with "#2", "#3"… for later controls that print the same label
 * (left to right, then top to bottom), so two "Options" buttons stay apart.
 */
export function controlKeys(map: PanelMap): Map<string, string> {
  const byKey = new Map<string, Control[]>();
  for (const c of map.controls) {
    const k = labelKey(c.label) || c.id;
    byKey.set(k, [...(byKey.get(k) ?? []), c]);
  }
  const out = new Map<string, string>();
  for (const [k, cs] of byKey) {
    [...cs]
      .sort((a, b) => a.box.x - b.box.x || a.box.y - b.box.y)
      .forEach((c, i) => out.set(c.id, i === 0 ? k : `${k}#${i + 1}`));
  }
  return out;
}

/** Saved corrections: keyed by printed label (not id), with the label to show if one goes missing. */
export interface SavedCorrections extends Corrections {
  labels?: Record<string, string>;
  /** Where each corrected button was on the photo: the fallback match when its label reads differently. */
  boxes?: Record<string, Box>;
}

/**
 * Corrections keyed by control id (as the confirm step makes them) → keyed by printed label, so they
 * survive a re-Teach whose ids differ. Ids that aren't on `raw` (a split part, an added button) are
 * looked up on the corrected map.
 */
export function keyCorrections(raw: PanelMap, corr: Corrections): SavedCorrections {
  const keys = controlKeys(raw);
  const fixed = applyCorrections(raw, corr);
  const fixedKeys = controlKeys(fixed);
  const labels: Record<string, string> = {};
  const boxes: Record<string, Box> = {};
  const key = (id: string) => {
    const k = keys.get(id) ?? fixedKeys.get(id) ?? id;
    const shown = fixed.controls.find((c) => c.id === id) ?? raw.controls.find((c) => c.id === id);
    labels[k] = shown?.label ?? id;
    const at = raw.controls.find((c) => c.id === id)?.box ?? shown?.box;
    if (at) boxes[k] = at;
    return k;
  };
  const out: SavedCorrections = {};
  if (corr.rename && Object.keys(corr.rename).length)
    out.rename = Object.fromEntries(Object.entries(corr.rename).map(([id, p]) => [key(id), p]));
  if (corr.split && Object.keys(corr.split).length)
    out.split = Object.fromEntries(Object.entries(corr.split).map(([id, p]) => [key(id), p]));
  if (corr.remove?.length) out.remove = corr.remove.map(key);
  if (corr.add?.length) out.add = [...corr.add];
  if (Object.keys(labels).length) out.labels = labels;
  if (Object.keys(boxes).length) out.boxes = boxes;
  return out;
}

/** A saved part or added button as a rename patch: everything but its id and box. */
function patchOf(p: Partial<Control>): NonNullable<Corrections["rename"]>[string] {
  const out: Partial<Control> = { ...p };
  delete out.id;
  delete out.box;
  return out as NonNullable<Corrections["rename"]>[string];
}

export interface MissingCorrection {
  /** The saved key ("sound", "options#2"). */
  key: string;
  /** What to call it: "I couldn't find Sound on this new read." */
  label: string;
  kind: "rename" | "split";
}

/**
 * Saved corrections → corrections for a new read of the same photo (id-keyed). Each saved button is
 * found by its printed label (or the name the person gave it), else by where it was on the photo.
 * A split whose buttons the new read already found apart becomes renames of those buttons; renames
 * saved for buttons the new read merged into one box split that box. An added button the new read
 * found becomes a rename. Renames and splits that match nothing come back in `missing` (never
 * dropped silently) with `leftover`, the part still to place. Removals that match nothing are done.
 */
export function matchCorrections(
  raw: PanelMap,
  saved: SavedCorrections | undefined,
): { corr: Corrections; missing: MissingCorrection[]; leftover: SavedCorrections } {
  const corr: Corrections = {};
  const missing: MissingCorrection[] = [];
  const leftover: SavedCorrections = {};
  if (!saved) return { corr, missing, leftover };
  const keys = controlKeys(raw);
  const idOf = new Map([...keys].map(([id, k]) => [k, id]));
  const used = new Set<string>();
  const free = (id: string | undefined) => (id && !used.has(id) ? id : undefined);
  const byLabel = (...ks: (string | undefined)[]) =>
    ks.map((k) => free(k ? idOf.get(k) : undefined)).find(Boolean);
  const boxOf = (k: string) => saved.boxes?.[k];
  /** The unused control that overlaps the saved box most (at least 40% intersection over union). */
  const byBox = (k: string) => {
    const b = boxOf(k);
    if (!b) return undefined;
    let best: string | undefined;
    let score = 0.4;
    for (const c of raw.controls) {
      if (used.has(c.id)) continue;
      const o = iou(b, c.box);
      if (o >= score) [best, score] = [c.id, o];
    }
    return best;
  };
  /** Unused controls whose centres lie inside the saved box, left to right then top to bottom. */
  const within = (k: string) => {
    const b = boxOf(k);
    if (!b) return [];
    return raw.controls
      .filter((c) => !used.has(c.id) && contains(b, centre(c.box)))
      .sort((x, y) => x.box.x - y.box.x || x.box.y - y.box.y)
      .map((c) => c.id);
  };
  const base = (k: string) => k.replace(/#\d+$/, "");
  const order = (k: string) => Number(k.split("#")[1] ?? 1);
  /** The new read's unused controls printing this label, in key order ("options", "options#2"). */
  const sameLabel = (b: string) =>
    [...idOf.keys()]
      .filter((k) => base(k) === b)
      .sort((x, y) => order(x) - order(y))
      .map((k) => idOf.get(k) as string)
      .filter((id) => !used.has(id));
  const shown = (k: string) => saved.labels?.[k] ?? k;
  const rename = (id: string, p: NonNullable<Corrections["rename"]>[string]) => {
    used.add(id);
    corr.rename = { ...corr.rename, [id]: { ...corr.rename?.[id], ...p } };
  };
  const split = (id: string, parts: Partial<Control>[]) => {
    used.add(id);
    corr.split = { ...corr.split, [id]: parts };
  };

  const pending = Object.keys(saved.rename ?? {});
  // 1. Renames saved for several buttons the new read merged into one box (their centres fall in
  //    it, or they print one label the new read has once): split that box.
  const asPart = (k: string): Partial<Control> => ({
    ...saved.rename?.[k],
    label: saved.rename?.[k]?.label ?? shown(k),
  });
  for (const c of raw.controls) {
    if (used.has(c.id)) continue;
    const inBox = pending.filter((k) => {
      const b = boxOf(k);
      return b ? contains(c.box, centre(b)) : false;
    });
    const sameName =
      sameLabel(keys.get(c.id) ?? "").length === 1
        ? pending.filter((k) => base(k) === keys.get(c.id))
        : [];
    const group = inBox.length >= 2 ? inBox : sameName.length >= 2 ? sameName : [];
    if (!group.length) continue;
    const sorted = [...group].sort(
      (x, y) => (boxOf(x)?.x ?? 0) - (boxOf(y)?.x ?? 0) || order(x) - order(y),
    );
    split(c.id, sorted.map(asPart));
    for (const k of sorted) pending.splice(pending.indexOf(k), 1);
  }
  // 2. Renames, by label, then by the name the person gave, then by position.
  for (const k of [...pending]) {
    const p = saved.rename?.[k] ?? {};
    const id = byLabel(k, p.label ? labelKey(p.label) : undefined) ?? byBox(k);
    if (id) {
      rename(id, p);
      pending.splice(pending.indexOf(k), 1);
    }
  }
  for (const k of pending) {
    const p = saved.rename?.[k] ?? {};
    missing.push({ key: k, label: shown(k), kind: "rename" });
    leftover.rename = { ...leftover.rename, [k]: p };
  }
  // 3. Splits: already apart on the new read (by position, then by label) → renames in order;
  //    else split the box found by label or position.
  for (const [k, parts] of Object.entries(saved.split ?? {})) {
    const apartHere = within(k);
    const apart = apartHere.length >= parts.length ? apartHere : sameLabel(base(k));
    if (parts.length > 1 && apart.length >= parts.length) {
      parts.forEach((p, i) => rename(apart[i] as string, patchOf(p)));
      continue;
    }
    const byParts = parts.map((p) => (p.label ? free(idOf.get(labelKey(p.label))) : undefined));
    if (parts.length > 1 && byParts.every(Boolean) && new Set(byParts).size === parts.length) {
      parts.forEach((p, i) => rename(byParts[i] as string, patchOf(p)));
      continue;
    }
    const id = byLabel(k) ?? byBox(k);
    if (id) {
      split(id, parts);
      continue;
    }
    missing.push({ key: k, label: shown(k), kind: "split" });
    leftover.split = { ...leftover.split, [k]: parts };
  }
  for (const k of saved.remove ?? []) {
    const id = byLabel(k) ?? byBox(k);
    if (id) {
      used.add(id);
      corr.remove = [...(corr.remove ?? []), id];
    }
  }
  for (const a of saved.add ?? []) {
    const id = byLabel(labelKey(a.label));
    if (id) rename(id, patchOf(a));
    else corr.add = [...(corr.add ?? []), a];
  }
  if (missing.length) {
    if (saved.labels)
      leftover.labels = Object.fromEntries(missing.map((m) => [m.key, shown(m.key)]));
    const boxes = Object.fromEntries(
      missing.flatMap((m) => (boxOf(m.key) ? [[m.key, boxOf(m.key) as Box]] : [])),
    );
    if (Object.keys(boxes).length) leftover.boxes = boxes;
  }
  return { corr, missing, leftover };
}

const centre = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const contains = (b: Box, p: { x: number; y: number }) =>
  p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
function iou(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const i = w * h;
  return i / (a.w * a.h + b.w * b.h - i);
}

/**
 * The confirm-step answer to "What does holding X do?" as a correction. A named job becomes the
 * hold function (so "fast cool" matches it) and pressing stays the main job; "Nothing / not sure"
 * (null) marks the hold unknown, so Ask never suggests holding it.
 */
export function holdPatch(answer: string | null): NonNullable<Corrections["rename"]>[string] {
  const job = answer?.trim();
  return job
    ? { holdFunction: job, holdUnknown: false, pressMode: "press" }
    : { holdFunction: null, holdUnknown: true };
}

/** Iconish: nothing printed that says what it is (an icon, or a bracketed icon name). */
const iconOnly = (c: Control) =>
  c.isIconOnly || (!(c.printedText ?? "").trim() && !!c.icon) || /^\[.*\]$/.test(c.label);

/**
 * Scan completeness: a dense panel (10 or more controls) or an icon-heavy one (at least half its
 * controls icons only, 3 or more) gets a second cloud look for controls the first one missed.
 */
export function needsSecondPass(map: PanelMap): boolean {
  const n = map.controls.length;
  if (n >= 10) return true;
  return n >= 3 && map.controls.filter(iconOnly).length * 2 >= n;
}

const box2d = (b: Box) =>
  [b.y, b.x, b.y + b.h, b.x + b.w].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 1000));

/** The second look: the same photo, the map so far, and "list only what's missing". */
export function missingPrompt(map: PanelMap): string {
  const known = map.controls
    .map((c) => {
      const what = (c.printedText ?? "").trim() || c.icon || c.label;
      return `- ${c.id}: ${what} (${c.kind}) box_2d ${JSON.stringify(box2d(c.box))}`;
    })
    .join("\n");
  return [
    MAP_PROMPT,
    "",
    "A first look already found these controls:",
    known,
    "",
    "List only physical controls in the photo that are NOT in that list: for example small icon buttons, preset or programme icons around a display, or keys at the edge. Use the same fields. Never repeat a control from the list. If none are missing, return an empty controls list.",
  ].join("\n");
}

const overlap = (a: Box, b: Box) => {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const inter = ix * iy;
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
};
const centreIn = (a: Box, b: Box) => {
  const cx = a.x + a.w / 2;
  const cy = a.y + a.h / 2;
  return cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h;
};

/**
 * Add the second look's controls that are really new: none on top of a known control (centre inside
 * it, or boxes overlapping 30% or more), ids kept unique. The first map's display and appliance stay.
 */
export function mergeMissing(map: PanelMap, extra: PanelMap): { map: PanelMap; added: number } {
  const ids = new Set(map.controls.map((c) => c.id));
  const kept: Control[] = [];
  for (const c of extra.controls) {
    if (c.statusLight) continue;
    const all = [...map.controls, ...kept];
    if (
      all.some(
        (k) => centreIn(c.box, k.box) || centreIn(k.box, c.box) || overlap(c.box, k.box) >= 0.3,
      )
    )
      continue;
    let id = c.id;
    for (let n = 2; ids.has(id); n++) id = `${c.id}_${n}`;
    ids.add(id);
    kept.push({ ...c, id });
  }
  return kept.length
    ? { map: { ...map, controls: [...map.controls, ...kept] }, added: kept.length }
    : { map, added: 0 };
}
