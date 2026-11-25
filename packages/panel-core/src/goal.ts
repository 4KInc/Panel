/** Reading the goal: content words, numbers, counts and times. No appliance-specific logic. */
import type { Control } from "./types";

const STOP = new Set(
  "a an the to and or on at in of for with my it its this that set make turn switch please up down then is be".split(
    " ",
  ),
);
const stem = (w: string) => w.replace(/(ing|ed|es|s)$/, "");
export function contentWords(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      .filter((w) => w.length >= 3 && !STOP.has(w))
      .map(stem),
  );
}
/** A label without its printed hold hint: "Display On/Off Hold 3 Sec" → "Display On/Off". */
export function printedName(label: string): string {
  return label.replace(/\s*\bhold\s*\d+\s*s(?:ec(?:ond)?s?)?\b.*$/i, "").trim() || label;
}

/** Does the goal name this label/phrase? Every content word of the phrase must appear in the goal. */
export function goalMentions(goal: string, phrase: string): boolean {
  const p = contentWords(phrase);
  if (p.size === 0) return false;
  const g = contentWords(goal);
  return [...p].every((w) => g.has(w));
}
/** Does the goal name this option? Numbers ("40") match as whole numbers; words as in goalMentions. */
export function goalNamesOption(goal: string, option: string): boolean {
  const o = option.trim();
  if (/^\d+$/.test(o)) return new RegExp(`(^|[^\\d])${o}([^\\d]|$)`).test(goal);
  return goalMentions(goal, o);
}

/** Any content word shared (for hold functions: "lock the controls" ~ "control lock"). */
export function goalOverlaps(goal: string, phrase: string): boolean {
  const g = contentWords(goal);
  return [...contentWords(phrase)].some((w) => g.has(w));
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

/** A target value the goal sets ("set it to 73", "72 degrees"); not times, power levels or counts. */
export function numberTarget(goal: string): number | null {
  const g = goal.toLowerCase();
  const m =
    /\b(?:to|at)\s+(\d{2,3})\b(?!\s*(?:min|sec|second|minute|hour|time|%))/.exec(g) ??
    /\b(\d{2,3})\s*(?:degrees?|°)/.exec(g);
  return m ? Number(m[1]) : null;
}

/** "two channels", "3 times", "up 2" → 2/3/2. */
export function countFromGoal(goal: string): number | null {
  const g = goal.toLowerCase();
  const m =
    /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:times|channels?|steps?|notches?|levels?)\b/.exec(
      g,
    );
  if (!m?.[1]) return null;
  return NUMBER_WORDS[m[1]] ?? Number(m[1]);
}

export function timeDigitsOf(goal: string): string | null {
  const g = goal.toLowerCase();
  const colon = /\b(\d{1,2}):(\d{2})\b/.exec(g);
  if (colon) return `${Number(colon[1])}${colon[2]}`;
  const min = /(\d+)\s*(?:minutes?|mins?)\b/.exec(g);
  const sec = /(\d+)\s*(?:seconds?|secs?)\b/.exec(g);
  if (min) return `${Number(min[1])}${String(sec ? Number(sec[1]) : 0).padStart(2, "0")}`;
  if (sec) return String(Number(sec[1]));
  return null;
}

/** Verbs that start a new instruction after ", " ("open settings, go back"). */
const STEP_VERBS =
  "open close go press push turn set switch start stop cook run wash dry add select choose change lock unlock hold return pause resume heat cool raise lower increase decrease mute show".split(
    " ",
  );
const SPLIT_RE = new RegExp(
  [
    "\\s*,?\\s*\\band then\\b\\s*",
    "\\s*,?\\s*\\bafter that\\b,?\\s*",
    "\\s*,?\\s*\\bthen\\b\\s*",
    "\\s*;\\s*",
    `\\s*,\\s*(?=(?:${STEP_VERBS.join("|")})\\b)`,
  ].join("|"),
  "i",
);

/**
 * Split a goal with several instructions into ordered sub-goals, in code (no model call):
 * "then", "and then", "after that", "; ", or ", " followed by a verb. At most 3 parts (the rest
 * stays in the last part). Plain "and" does not split ("switch to heat and set it to 68").
 */
export function splitGoal(goal: string, max = 3): string[] {
  const parts = goal
    .split(SPLIT_RE)
    .map((p) => p.trim().replace(/^(?:and|,)\s+/i, ""))
    .filter((p) => contentWords(p).size > 0 || /\d/.test(p));
  if (parts.length <= max) return parts.length ? parts : [goal.trim()];
  return [...parts.slice(0, max - 1), parts.slice(max - 1).join(", then ")];
}

/**
 * A power level the goal states, on a 1–10 scale: "power 7", "power level 7", "70% power" → 7;
 * "half power" → 5; "full / high power" → 10. Null when the goal names no power.
 */
export function powerFromGoal(goal: string): number | null {
  const g = goal.toLowerCase();
  if (/\bhalf\s*(?:-\s*)?power\b/.test(g)) return 5;
  if (/\b(?:full|high|max(?:imum)?)\s+power\b/.test(g)) return 10;
  const pct =
    /\b(\d{1,3})\s*%\s*power\b/.exec(g) ?? /\bpower\s*(?:level\s*)?(?:of\s*)?(\d{1,3})\s*%/.exec(g);
  if (pct?.[1]) {
    const v = Math.round(Number(pct[1]) / 10);
    return v >= 1 && v <= 10 ? v : null;
  }
  const lvl =
    /\bpower\s*(?:level\s*)?(?:of\s*|to\s*|at\s*)?(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b/.exec(
      g,
    ) ?? /\b(?:level|power)\s+(\d{1,2})\b/.exec(g);
  if (lvl?.[1]) {
    const v = NUMBER_WORDS[lvl[1]] ?? Number(lvl[1]);
    return v >= 1 && v <= 10 ? v : null;
  }
  return null;
}

/** Does the goal ask for a time? Total seconds, from timeDigitsOf ("1:30", "2 minutes", "45 seconds"). */
export function goalSeconds(goal: string): number | null {
  const d = timeDigitsOf(goal);
  if (!d) return null;
  if (d.length <= 2) return Number(d);
  return Number(d.slice(0, -2)) * 60 + Number(d.slice(-2));
}

/** Every whole number written in the goal, as digits or number words ("2 minutes", "three times"). */
export function goalNumbers(goal: string): number[] {
  const g = goal.toLowerCase();
  const out = [...g.matchAll(/\d+/g)].map((m) => Number(m[0]));
  for (const w of g.split(/[^a-z]+/)) if (NUMBER_WORDS[w] !== undefined) out.push(NUMBER_WORDS[w]);
  return out;
}

/**
 * The digit strings a goal allows on a keypad: its time ("2 minutes" → "200"), its power level
 * ("half power" → "5") and any other number it writes. Digits that aren't one of these are invented.
 */
export function goalDigitStrings(goal: string): Set<string> {
  const out = new Set<string>(goalNumbers(goal).map(String));
  const t = timeDigitsOf(goal);
  if (t) out.add(t);
  const p = powerFromGoal(goal);
  if (p !== null) out.add(String(p));
  return out;
}

/**
 * A printed hold ("Hold 3 Sec") with no separate hold job: holding IS how this control does its
 * main job (Display On/Off, Reset Filter). Its hold function, if any, says nothing beyond its label
 * and function.
 */
export function holdOnly(c: Control): boolean {
  if (c.holdUnknown) return false;
  if (c.pressMode === "hold") return true;
  if (c.holdSeconds === null || c.holdSeconds === undefined) return false;
  if (!c.holdFunction) return true;
  // Compared with the press job only: a label may carry the second printed name
  // ("Set Clock Lock Control Hold 3 Sec").
  const own = contentWords(c.function);
  return [...contentWords(c.holdFunction)].every((w) => own.has(w));
}

/**
 * Does the goal ask for what holding this control does? For a hold-only control, any goal that
 * names it. Otherwise the goal must use a word of the hold job that its press job (function) doesn't have
 * ("lock the controls" → Set Clock's "lock control panel"; "set the clock" stays a press).
 */
export function goalWantsHold(goal: string, c: Control): boolean {
  if (c.holdUnknown) return false;
  if (holdOnly(c)) return true;
  if (!c.holdFunction) return false;
  const own = contentWords(c.function);
  const g = contentWords(goal);
  return [...contentWords(c.holdFunction)].some((w) => !own.has(w) && g.has(w));
}
