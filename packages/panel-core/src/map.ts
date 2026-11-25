/** Teach 1 (cloud, photo): the map prompt and schema, parsing, stable ids, and the confirm step. */
import { addsTime, holdOnly, stepSeconds } from "./goal";
import type { Control, Corrections, PanelMap } from "./types";
import { GROUPS, KINDS } from "./types";

export const MAP_PROMPT = [
  "This photo shows the control panel of a home appliance or device. Build a control map for an accessibility app that will highlight which controls to press.",
  "appliance: what it is, generic words only (no brand), e.g. front-load washer.",
  "display: if a screen shows a number (a set temperature, a time), currentValue is that number and unit its unit (e.g. 70, °F); otherwise null for both. Use the SET value if a set value is shown separately from a measured one.",
  "controls: EVERY physical control a person can press, turn or slide. One entry per physical control: never one entry for two buttons. Do not include controls you cannot see. Status lights that only show a state (e.g. Clean, Sanitized) are not controls: leave them out.",
  "- id: short unique snake_case id.",
  "- label: the text printed on or next to it, verbatim. If it has only an icon, describe the icon in brackets, e.g. [speaker icon], [two tall doors icon].",
  "- kind: button | toggle (each press switches between two states, e.g. °C/°F, fan on/auto) | arrow_up | arrow_down | dial (a knob) | dial_position (a printed position around a knob; set dial to the knob's id) | keypad_digit | slider.",
  "- group: power | cycle (picks a wash/dry/cook program) | option (adds to a program) | temperature | time | keypad | start | cancel | navigation | volume | channel | mode | other.",
  "- function: what pressing it does, plain words, at most 10 words.",
  '- label: never include printed hold text ("Hold 3 Sec") or a second printed name in the label; those go in holdSeconds and holdFunction.',
  '- pressMode: hold if the control must be held to do its main job (e.g. "Hold to Start"), or if "Hold N Sec" is printed on or under it and no second name is printed for the hold; otherwise press.',
  '- holdSeconds: seconds printed on, under or next to it ("Hold 3 Sec" → 3); otherwise null. Printed "Hold N Sec" text always sets this.',
  '- holdFunction: what holding it does, if a second name or icon is printed for the hold (e.g. "Lock Control" printed under "Set Clock" → "lock control panel"; fast freeze); otherwise null. Use the printed words, so a person can ask for either name.',
  "- options: for a button, the printed options it steps through or selects (lights or words next to it), in order; for a mode button, the modes it steps through (e.g. Heat, Cool, Off); for a dial (knob) or slider, its printed positions in order (words or numbers, e.g. Low, Medium, High or 10, 20, 40); otherwise [].",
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
    display: {
      type: "object",
      properties: {
        currentValue: { type: ["number", "null"] },
        unit: { type: ["string", "null"] },
      },
      required: ["currentValue", "unit"],
    },
    controls: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          label: { type: "string" },
          kind: { type: "string", enum: [...KINDS] },
          group: { type: "string", enum: [...GROUPS] },
          function: { type: "string" },
          pressMode: { type: "string", enum: ["press", "hold"] },
          holdSeconds: { type: ["integer", "null"] },
          holdFunction: { type: ["string", "null"] },
          options: { type: "array", items: { type: "string" } },
          isIconOnly: { type: "boolean" },
          confidence: { type: "number" },
          mergedOrUncertain: { type: "boolean" },
          dial: { type: "string" },
          box_2d: BOX2D,
        },
        required: [
          "id",
          "label",
          "kind",
          "group",
          "function",
          "pressMode",
          "holdSeconds",
          "holdFunction",
          "options",
          "isIconOnly",
          "confidence",
          "mergedOrUncertain",
          "box_2d",
        ],
      },
    },
  },
  required: ["appliance", "display", "controls"],
};

type RawControl = Omit<Control, "box"> & { box_2d: number[] };

/** "Hold 3 sec" / "hold 5 seconds" in a label → 3 / 5. */
export function holdSecondsFromLabel(label: string): number | null {
  const m = /\bhold\s*(\d+)\s*s(?:ec(?:ond)?s?)?\b/i.exec(label);
  return m ? Number(m[1]) : null;
}

/** Parse the cloud's raw map: box_2d → 0–1 boxes, hold seconds re-read from labels by code, unique ids. */
export function fromRawMap(raw: {
  appliance: string;
  display?: { currentValue: number | null; unit: string | null } | null;
  controls: RawControl[];
}): PanelMap {
  const seen = new Set<string>();
  const controls = raw.controls.map(({ box_2d, ...c }) => {
    let id = c.id || "control";
    for (let n = 2; seen.has(id); n++) id = `${c.id}_${n}`;
    seen.add(id);
    const [y0 = 0, x0 = 0, y1 = 0, x1 = 0] = box_2d;
    const fromLabel = holdSecondsFromLabel(c.label);
    const holdSeconds = c.holdSeconds ?? fromLabel;
    // Printed hold text with no second name for the hold: holding is how it does its main job.
    const printedHoldOnly =
      holdSeconds !== null && holdOnly({ ...c, holdSeconds, pressMode: c.pressMode } as Control);
    const adds = addsTime({ ...c, holdSeconds } as Control)
      ? { addsSeconds: stepSeconds({ ...c } as Control) }
      : {};
    return {
      ...c,
      ...adds,
      id,
      options: c.options ?? [],
      holdSeconds,
      pressMode:
        /^\s*hold to\b/i.test(c.label) || printedHoldOnly ? ("hold" as const) : c.pressMode,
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
  return {
    appliance: raw.appliance,
    display: raw.display ?? { currentValue: null, unit: null },
    controls: withPositions,
    recipes: [],
  };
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

export function confirmQuestions(map: PanelMap): { id: string; question: string }[] {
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
  return [
    list,
    ...stepsThrough,
    ...adds,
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
        const box = horizontal
          ? { x: c.box.x + (c.box.w * i) / n, y: c.box.y, w: c.box.w / n, h: c.box.h }
          : { x: c.box.x, y: c.box.y + (c.box.h * i) / n, w: c.box.w, h: c.box.h / n };
        out.push({
          ...c,
          ...p,
          id: p.id ?? `${c.id}_${i + 1}`,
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
