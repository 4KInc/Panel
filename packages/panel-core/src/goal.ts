/** Reading the goal: content words, numbers, counts and times. No appliance-specific logic. */
import type { Control, PanelMap } from "./types";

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
/**
 * Which way a goal moves a stepper, for any stepper (temperature, volume, speed, brightness):
 * general English direction words, not appliance words.
 */
export const UP_WORDS =
  /\b(up|more|higher|raise|increase|warmer|hotter|louder|faster|brighter|stronger|longer)\b/i;
export const DOWN_WORDS =
  /\b(down|less|lower|reduce|decrease|colder|cooler|quieter|softer|slower|dimmer|weaker|shorter)\b/i;
export const isDirectionWord = (w: string) => UP_WORDS.test(w) || DOWN_WORDS.test(w);

/** A label without its printed hold hint: "Display On/Off Hold 3 Sec" → "Display On/Off". */
export function printedName(label: string): string {
  const l = label.replace(/\s+/g, " ").trim();
  return l.replace(/\s*\bhold\s*\d+\s*s(?:ec(?:ond)?s?)?\b.*$/i, "").trim() || l;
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
    // With "degrees" or "°" any number is a temperature (a freezer at 0, a fridge at 4 °C, -18).
    /(?<![\d.])(-?\d{1,3})\s*(?:degrees?|°)/.exec(g);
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
  // A separate printed hold job ("Start", "Hold 3 Sec To Cancel") means the main job is a press,
  // even when the Scan called it hold-to-use; only "Hold to …" in the name says otherwise.
  if (c.pressMode === "hold") return !ownHoldJob(c) || HOLD_TO.test(c.label);
  if (c.holdSeconds === null || c.holdSeconds === undefined) return false;
  if (!c.holdFunction) return true;
  return !ownHoldJob(c);
}

const HOLD_TO = /^\s*hold to\b/i;

/**
 * What pressing does, without any hold clause the Scan wrote into the function ("Starts the cycle
 * or hold to cancel", "start the cycle or cancel if held" → "Starts the cycle"), so the hold job is
 * compared with the press job only.
 */
export function pressJobWords(c: Control): Set<string> {
  return contentWords(
    c.function
      .replace(
        /\b(?:or|and|;)\s+[^,;]*?\b(?:if|when|while)\s+(?:held|pressed\s+and\s+held)\b.*$/i,
        "",
      )
      .replace(/\b(?:or\s+|and\s+|;\s*)?(?:press\s+and\s+)?hold\b.*$/i, ""),
  );
}

/** Holding does something pressing doesn't (a word of the hold job the press job lacks). */
export function ownHoldJob(c: Control): boolean {
  if (!c.holdFunction?.trim()) return false;
  // Compared with the press job only: a label may carry the second printed name
  // ("Set Clock Lock Control Hold 3 Sec").
  const own = pressJobWords(c);
  return [...contentWords(c.holdFunction)].some((w) => !own.has(w));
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
  const own = pressJobWords(c);
  const g = contentWords(goal);
  return [...contentWords(c.holdFunction)].some((w) => !own.has(w) && g.has(w));
}

/** A button whose name says it adds time ("Add 30 Sec", "+30s", "Extra minute"). */
export function addsTime(c: Control): boolean {
  if (c.addsSeconds !== undefined && c.addsSeconds !== null) return true;
  if (c.kind !== "button") return false;
  // The Scan's addsTime role; maps without roles read "+30 s" / "Add 30 Sec" in its words.
  if (c.roles) return c.roles.includes("addsTime");
  const t = `${c.label} ${c.function}`.toLowerCase();
  return (
    /\+\s*\d+\s*(s|sec|secs|seconds?|m|min|mins|minutes?)\b/.test(t) ||
    (/\b(add|adds|plus|extra|more)\b/.test(t) &&
      /\b(sec|secs|seconds?|min|mins|minutes?|time)\b/.test(t))
  );
}

/** Seconds one press adds, from the confirm step or the printed label ("Add 30 Sec" → 30). */
export function stepSeconds(c: Control): number | null {
  if (c.addsSeconds !== undefined && c.addsSeconds !== null) return c.addsSeconds;
  const m = /(\d+)\s*(s|sec|secs|seconds?|m|min|mins|minutes?)\b/i.exec(printedName(c.label));
  if (!m) return /\bminute\b/i.test(c.label) ? 60 : null;
  const n = Number(m[1]);
  return /^m/i.test(m[2] ?? "") ? n * 60 : n;
}

/** "1:30" for 90 seconds, "45 seconds" under a minute, "40 minutes" for whole minutes. */
export function clockText(seconds: number): string {
  if (seconds < 60) return `${seconds} seconds`;
  if (seconds % 60 === 0) return seconds === 60 ? "1 minute" : `${seconds / 60} minutes`;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Content words with a looser stem, so "timed" and "time" meet ("timed dry" ~ "Time Dry"). */
function looseWords(s: string): Set<string> {
  return new Set([...contentWords(s)].map((w) => w.replace(/e$/, "")));
}

/**
 * Does the goal name this option of control x? Not when the words belong to another control the
 * goal names (and the answer uses): in "timed dry for 40 minutes", "dry" is part of Time Dry,
 * not Level's "Dry".
 */
export function optionNamed(
  map: PanelMap,
  goal: string,
  x: Control,
  option: string,
  /** Ids the answer uses: only those controls can take the option's words. */
  used?: ReadonlySet<string>,
): boolean {
  if (!goalNamesOption(goal, option)) return false;
  const ow = [...looseWords(option)];
  if (ow.length === 0) return true;
  const tokens = looseTokens(goal);
  const inGoal = Math.min(...ow.map((w) => tokens.filter((t) => t === w).length));
  const g = new Set(tokens);
  // Uses of those words taken by other controls the answer uses: the control's label has the
  // words and the goal shares another word of that label ("timed dry" → Time Dry).
  const byControls = map.controls
    .filter((y) => y.id !== x.id && (!used || used.has(y.id)))
    .filter((y) => {
      const yw = looseTokens(printedName(y.label));
      return ow.every((w) => yw.includes(w)) && yw.some((w) => !ow.includes(w) && g.has(w));
    }).length;
  // The appliance's own verb takes one use: "dry" on a dryer, "wash" on a washer.
  const one = ow.length === 1 ? (ow[0] as string) : null;
  const byVerb =
    one && looseTokens(map.appliance).some((w) => w !== one && w.startsWith(one)) ? 1 : 0;
  return inGoal > byControls + byVerb;
}

function looseTokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w.length >= 3 && !STOP.has(w))
    .map((w) => stem(w).replace(/e$/, ""));
}

/** An answer in plain words: "1 hour" isn't parsed here; minutes and seconds are. */
export function secondsFromAnswer(text: string): number | null {
  const t = text.toLowerCase();
  const n = /(\d+(?:\.\d+)?)/.exec(t);
  const v = n ? Number(n[1]) : /\b(a|one)\s+minute\b/.test(t) ? 1 : null;
  if (v === null) return null;
  return Math.round(/\bmin/.test(t) ? v * 60 : v);
}

/** Words a goal can start with when it's an instruction ("turn on auto mode", "heat for 1:30"). */
const VERBS = new Set(
  (
    "add adjust air bake begin blend boil boost brew broil cancel change chill clean clear close " +
    "cook cool crisp defrost delay dim disable do dry drain enable fill finish freeze fry get give " +
    "grill heat hold increase decrease keep let light lock lower make melt microwave mute open " +
    "pause pick pop power program put raise reheat remove reset resume rinse roast run schedule " +
    "select set show soak spin start steam stop switch toast turn unlock unmute use warm wash"
  ).split(" "),
);

/** True when the goal starts with a verb ("Turn on auto mode"), not a thing ("highest fan speed"). */
export function startsWithVerb(goal: string): boolean {
  const first = /^\s*([A-Za-z]+)/.exec(goal)?.[1]?.toLowerCase();
  return Boolean(first && VERBS.has(first));
}
