/**
 * Display only, as Android `ui/Suggestions.kt`: the words a person sees on a suggestion chip, the
 * echo of their goal, and a question's choices. What is asked never changes: a chip still asks
 * with the saved how-to's own goal, so the answer is the same; only the words shown are plainer.
 */
import { startsWithVerb, type PanelMap } from "@panel/core";

/** A suggestion chip: the plain words shown, and the goal that is asked. */
export interface Suggestion {
  readonly label: string;
  readonly goal: string;
}

const WS = /\s+/g;
/** Words that describe the machine rather than what a person wants, dropped from a chip. */
const MACHINE_WORDS = /\b(indicator|function|feature)\b/g;
/** "toggle X", "enable X", "turn X on or off" → X: the thing a person names. */
const LEADS = [
  /^(?:toggle|enable|activate|select|choose|use|turn on|switch on)\s+(?:the\s+)?(.+)$/,
  /^(?:turn|switch)\s+(.+?)\s+on\s+or\s+off$/,
  /^(?:turn|switch)\s+on\s+or\s+off\s+(?:the\s+)?(.+)$/,
  /^(.+?)\s+on\s+or\s+off$/,
];
/** "lock or unlock X" → "lock the X"; "open or close X" → "open the X". */
const EITHER = /^(\w+)\s+or\s+(?:un\1|\w+)\s+(?:the\s+)?(.+)$/;

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/**
 * A saved how-to's goal in plain words for a chip: "toggle gentle drying" → "Gentle drying",
 * "lock or unlock controls" → "Lock the buttons", "reset water filter indicator" → "Reset water
 * filter". Never empty: falls back to the goal as written.
 */
export function chipLabel(goal: string): string {
  let s = goal.trim().replace(WS, " ").toLowerCase();
  if (!s) return goal.trim();
  s = s.replace(MACHINE_WORDS, " ").replace(WS, " ").trim();
  for (const r of LEADS) {
    const m = r.exec(s);
    if (!m) continue;
    s = (m[1] ?? s).trim();
    break;
  }
  const e = EITHER.exec(s);
  if (e) s = `${e[1]} the ${e[2]}`;
  s = s
    .replace(/\bcontrols\b/g, "buttons")
    .replace(/\bthe the\b/g, "the")
    .trim();
  if (!s) s = goal.trim().toLowerCase();
  return cap(s);
}

/**
 * Up to `max` chips: the person's own tasks first (their words, as typed), then the saved how-tos
 * (without blanks to fill), in plain words, with near-duplicates ("toggle X" and "enable X") once.
 */
export function suggestionChips(map: PanelMap, tasks: readonly string[], max = 4): Suggestion[] {
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  const add = (label: string, goal: string) => {
    const key = label
      .toLowerCase()
      .replace(/[^\p{L}\p{N} ]/gu, "")
      .replace(WS, " ")
      .trim();
    if (!key || seen.has(key) || out.length >= max) return;
    seen.add(key);
    out.push({ label, goal });
  };
  for (const t of tasks) add(cap(t.trim()), t.trim());
  for (const r of map.recipes) if (!/[{}]/.test(r.goal)) add(chipLabel(r.goal), r.goal);
  return out;
}

/** The goal to ask for words a person typed or tapped: a chip's own goal when they match one. */
export function goalFor(words: string, chips: readonly Suggestion[]): string {
  const w = words.trim().toLowerCase();
  return chips.find((c) => c.label.toLowerCase() === w)?.goal ?? words;
}

/**
 * The goal in the person's own words, for "To {goal}" or "3 steps for “{goal}”": a typed goal as
 * typed (first letter lower, unless it starts an acronym); a chip as its plain words.
 */
export function shownGoal(goal: string, shown: string): string {
  if (shown !== goal) return shown;
  const g = goal.trim().replace(/[.!?]+$/, "");
  // "TV volume" keeps its capital; "Set the fridge…" becomes "set the fridge…".
  return /^.\p{Lu}/u.test(g) ? g : g.charAt(0).toLowerCase() + g.slice(1);
}

/**
 * A question's choice as the English first and the printed words smaller below: "kastdroog extra
 * (Easy-Care Extra Dry)" → ["Easy-Care Extra Dry", "kastdroog extra"]. English-only: [choice, null].
 */
export function choiceParts(choice: string): [string, string | null] {
  const m = /^(.+?)\s*\(([^()]+)\)\s*$/.exec(choice.trim());
  if (!m) return [choice.trim(), null];
  const printed = (m[1] ?? "").trim();
  const english = (m[2] ?? "").trim();
  return english.toLowerCase() === printed.toLowerCase() ? [printed, null] : [english, printed];
}

/**
 * The goal echoed back in the person's own words, as Android `echoGoal`: a typed goal fills
 * `template` ("To {goal}" → "To set the fridge to 36 degrees"); a chip is its plain words.
 */
export function echoGoal(goal: string, shown: string, template: string): string {
  // A chip's plain words (always capitalised) stand alone; a typed goal that starts with a verb
  // reads "To …", also after a choice is added ("To dry my clothes, Easy-Care Extra Dry"); any
  // other goal is shown as typed, capitalised ("Highest fan speed").
  if (shown !== goal && /^\p{Lu}/u.test(shown)) return shown;
  const g = shownGoal(shown, shown);
  return startsWithVerb(g) ? template.replace("{goal}", g) : g.charAt(0).toUpperCase() + g.slice(1);
}
