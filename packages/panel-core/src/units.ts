/**
 * Units (2e): the panel keeps its own units (°C/°F, kg/lb, 24-hour/12-hour clock), never changed.
 * When a goal states a value in the other unit, it is converted to the panel's unit before the
 * answer is worked out, and the answer says so ("20 °C (68 °F)").
 */
import type { PanelMap, Step } from "./types";

export type TempUnit = "°C" | "°F";
export type WeightUnit = "kg" | "lb";
export type ClockKind = "24h" | "12h";

export interface UnitNote {
  /** The value in the panel's unit, as it appears in the steps ("20 °C"). */
  shown: string;
  /** The value as the goal said it ("68 °F"). */
  asked: string;
}

/** Every piece of text the panel shows: printed labels and options, the display, saved tasks. */
function panelText(map: PanelMap): string {
  return [
    map.display.unit ?? "",
    map.display.text ?? "",
    ...map.controls.flatMap((c) => [
      c.label,
      c.printedText ?? "",
      c.function,
      ...c.options,
      ...(c.printedOptions ?? []),
    ]),
    ...map.recipes.map((r) => r.goal),
  ].join(" \n ");
}

/** The panel's temperature unit, when it shows exactly one (a °C/°F switch alone says nothing). */
export function panelTempUnit(map: PanelMap): TempUnit | null {
  const d = (map.display.unit ?? "").toUpperCase();
  if (/^°?C$/.test(d)) return "°C";
  if (/^°?F$/.test(d)) return "°F";
  const t = panelText(map);
  const c = /°\s*C\b|\bcelsius\b|\d\s*º\s*C\b/i.test(t.replace(/°\s*C\s*\/\s*°?\s*F/gi, ""));
  const f = /°\s*F\b|\bfahrenheit\b/i.test(t.replace(/°\s*C\s*\/\s*°?\s*F/gi, ""));
  if (c && !f) return "°C";
  if (f && !c) return "°F";
  return null;
}

export function panelWeightUnit(map: PanelMap): WeightUnit | null {
  const t = panelText(map);
  const kg = /\bkg\b|\bkilo/i.test(t);
  const lb = /\blbs?\b|\bpounds?\b/i.test(t);
  if (kg && !lb) return "kg";
  if (lb && !kg) return "lb";
  return null;
}

export function panelClock(map: PanelMap): ClockKind | null {
  const t = panelText(map);
  const h24 = /\b24\s*h\b|\b(1[3-9]|2[0-3]):[0-5]\d\b/i.test(t);
  const h12 = /\b\d{1,2}(:[0-5]\d)?\s*(am|pm)\b|\bAM\b|\bPM\b/.test(t);
  if (h24 && !h12) return "24h";
  if (h12 && !h24) return "12h";
  return null;
}

const round = (n: number, step: number) => Math.round(n / step) * step;
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ""));

/** "68 degrees Fahrenheit", "68°F", "68 F", "20 °C", "20 degrees celsius". */
const TEMP =
  /(\d+(?:[.,]\d+)?)\s*(?:°\s*|º\s*|degrees?\s+|deg\s+)?(celsius|centigrade|fahrenheit|c|f)\b(?![a-z])/i;
/** "1 pound", "2 lbs", "0.5 kg", "500 g". */
const WEIGHT = /(\d+(?:[.,]\d+)?)\s*(pounds?|lbs?|kilograms?|kilos?|kg|grams?|g)\b/i;
/** "3 pm", "3:30 pm", "15:00". */
const CLOCK12 = /\b(\d{1,2})(?::([0-5]\d))?\s*(am|pm|a\.m\.|p\.m\.)/i;
const CLOCK24 = /\b(1[3-9]|2[0-3]|0\d):([0-5]\d)\b/;

/**
 * The goal with any value in the other unit converted to the panel's own, and what was converted.
 * Unknown panel units: unchanged (never guess a conversion).
 */
export function convertGoalUnits(map: PanelMap, goal: string): { goal: string; notes: UnitNote[] } {
  let g = goal;
  const notes: UnitNote[] = [];
  const temp = panelTempUnit(map);
  const t = TEMP.exec(g);
  if (temp && t) {
    const v = Number(t[1]?.replace(",", "."));
    const said = /^f/i.test(t[2] ?? "") ? "°F" : "°C";
    if (said !== temp) {
      const to = said === "°F" ? round(((v - 32) * 5) / 9, 1) : round((v * 9) / 5 + 32, 1);
      notes.push({ shown: `${num(to)} ${temp}`, asked: `${num(v)} ${said}` });
      g = g.slice(0, t.index) + `${num(to)} degrees` + g.slice(t.index + t[0].length);
    }
  }
  const weight = panelWeightUnit(map);
  const w = WEIGHT.exec(g);
  if (weight && w) {
    const v = Number(w[1]?.replace(",", "."));
    const u = (w[2] ?? "").toLowerCase();
    const kg = /^k/.test(u) ? v : /^g/.test(u) ? v / 1000 : null;
    const lb = /^(p|l)/.test(u) ? v : null;
    if (weight === "kg" && lb !== null) {
      const to = round(lb * 0.4536, 0.1);
      notes.push({ shown: `${num(to)} kg`, asked: `${num(v)} lb` });
      g = g.slice(0, w.index) + `${num(to)} kg` + g.slice(w.index + w[0].length);
    } else if (weight === "lb" && kg !== null) {
      const to = round(kg / 0.4536, 0.1);
      notes.push({ shown: `${num(to)} lb`, asked: `${num(v)} ${/^g/.test(u) ? "g" : "kg"}` });
      g = g.slice(0, w.index) + `${num(to)} lb` + g.slice(w.index + w[0].length);
    }
  }
  const clock = panelClock(map);
  const c12 = CLOCK12.exec(g);
  if (clock === "24h" && c12) {
    let h = Number(c12[1]) % 12;
    if (/^p/i.test(c12[3] ?? "")) h += 12;
    const to = `${String(h).padStart(2, "0")}:${c12[2] ?? "00"}`;
    notes.push({ shown: to, asked: c12[0].trim() });
    g = g.slice(0, c12.index) + to + g.slice(c12.index + c12[0].length);
  }
  const c24 = CLOCK24.exec(g);
  if (clock === "12h" && c24 && !c12) {
    const h = Number(c24[1]);
    const to = `${h % 12 || 12}:${c24[2]} ${h >= 12 ? "PM" : "AM"}`;
    notes.push({ shown: to, asked: c24[0] });
    g = g.slice(0, c24.index) + to + g.slice(c24.index + c24[0].length);
  }
  return { goal: g, notes };
}

/**
 * Say the conversion where the value appears: a step that ends at "20°C" ends at "20 °C (68 °F)".
 * Returns the steps and the notes no step carries (said on their own line).
 */
export function noteUnits(
  steps: readonly Step[],
  notes: readonly UnitNote[],
): { steps: Step[]; unplaced: UnitNote[] } {
  const unplaced: UnitNote[] = [];
  const out = steps.map((s) => ({ ...s }));
  for (const n of notes) {
    const value = n.shown.split(" ")[0] ?? n.shown;
    const re = new RegExp(
      `(^|[^\\d.])${value.replace(/[.]/g, "\\.")}(\\s*(°\\s*[CF]|kg|lb)?)?(?![\\d.])`,
      "i",
    );
    const s = out.find((x) => x.until && re.test(x.until));
    if (s?.until) s.until = `${s.until.trim()} (${n.asked})`;
    else unplaced.push(n);
  }
  return { steps: out, unplaced };
}

/** The line for a conversion no step shows: "68 °F is 20 °C on this panel." */
export const unitLine = (n: UnitNote) => `${n.asked} is ${n.shown} on this panel.`;
