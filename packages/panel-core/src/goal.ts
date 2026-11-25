/** Reading the goal: content words, numbers, counts and times. No appliance-specific logic. */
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
