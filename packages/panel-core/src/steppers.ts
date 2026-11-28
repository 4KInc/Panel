/**
 * Arrow pairs (▲/▼) that each set one thing on a panel with several ("Temperature" with Freezer
 * ▲/▼ and Refrigerator ▲/▼). Each arrow takes its target from its own meaning (the Scan names
 * it from the nearest printed label and heading: "Freezer temperature up"), so:
 * - it is shown as "Freezer ▲" (read aloud "Freezer up"),
 * - a goal that names the target and a value is answered in code: "Press Refrigerator ▲ or
 *   Refrigerator ▼ until the display shows 36 °F" (one way when the display's value is known),
 * - "colder" / "warmer" on a named target is one press of ▼ / ▲,
 * - and a goal that names a target is never "can't do".
 * Decided in code, before any model call, so it is the same on the device and in the cloud.
 */
import { DOWN_WORDS, UP_WORDS, contentWords, isDirectionWord, numberTarget } from "./goal";
import { displayValue, unitFor } from "./printed";
import type { Control, PanelMap, Step } from "./types";

const isArrow = (c: Control) => c.kind === "arrow_up" || c.kind === "arrow_down";

/** Words that say how an arrow moves or what kind of thing it is, never which thing it sets. */
const MOVE = new Set(
  (
    "up down arrow arrows increase increases decrease decreases raise raises lower lowers higher " +
    "plus minus temp temperature temperatures setting settings set sets adjust adjusts level " +
    "button key icon triangle pointing control"
  ).split(" "),
);

const key = (w: string) => w.replace(/s$/, "");

/** What the arrow sets ("Freezer"), from its meaning, label or function; null if it doesn't say. */
export function stepperTarget(c: Control): string | null {
  if (!isArrow(c)) return null;
  for (const s of [c.meaning, c.label, c.function]) {
    const words = (s ?? "")
      .replace(/[[\]▲▼↑↓+−]/g, " ")
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w && !MOVE.has(w.toLowerCase()) && contentWords(w).size > 0);
    if (words.length) {
      const t = words.join(" ");
      return t.charAt(0).toUpperCase() + t.slice(1);
    }
  }
  return null;
}

const targetKeys = (t: string) => [...contentWords(t)].map(key);

export interface Stepper {
  /** What the pair sets, as shown ("Refrigerator"). */
  target: string;
  up?: Control;
  down?: Control;
}

/** The panel's arrow pairs that name what they set, one per target. */
export function steppers(map: PanelMap): Stepper[] {
  const byKey = new Map<string, Stepper>();
  for (const c of map.controls.filter(isArrow)) {
    const t = stepperTarget(c);
    if (!t) continue;
    const k = `${c.group}|${targetKeys(t).join(" ")}`;
    const s = byKey.get(k) ?? { target: t };
    byKey.set(k, s);
    if (c.kind === "arrow_up") s.up ??= c;
    else s.down ??= c;
  }
  return [...byKey.values()];
}

/**
 * The words a person might use for one pair: its target, and the Scan's target and everyday words
 * for each arrow ("fridge" for Refrigerator ▲/▼), without the words that say which way.
 */
function pairWords(s: Stepper): Set<string> {
  const texts = [s.up, s.down].flatMap((c) => (c ? [c.target ?? "", ...(c.aliases ?? [])] : []));
  return new Set(
    texts
      .flatMap((t) => [...contentWords(t)].map(key))
      .filter((w) => !MOVE.has(w) && !isDirectionWord(w)),
  );
}

/**
 * The safety floor: the shipped app's lookup, the pair whose target every word of the goal names,
 * with its one built-in plain word ("fridge" is the refrigerator). Used only when the learned words
 * find no pair, so learning can add matches but never lose one.
 */
const FLOOR_SAME: Record<string, string> = { fridge: "refrigerator", fridges: "refrigerator" };
const floorKey = (w: string) => FLOOR_SAME[w] ?? w.replace(/s$/, "");

function floorStepper(all: readonly Stepper[], goal: string): Stepper | null {
  const g = new Set([...contentWords(goal)].map(floorKey));
  const hit = all.filter((s) => [...contentWords(s.target)].map(floorKey).every((w) => g.has(w)));
  return hit.length === 1 ? (hit[0] ?? null) : null;
}

/**
 * The one pair whose target the goal names ("the fridge" → Refrigerator), and whether the safety
 * floor found it (the learned words did not); null if none or two.
 */
export function stepperMatch(
  map: PanelMap,
  goal: string,
): { stepper: Stepper; floor: boolean } | null {
  const g = new Set([...contentWords(goal)].map(key));
  const all = steppers(map);
  let hit = all.filter((s) => targetKeys(s.target).every((w) => g.has(w)));
  if (hit.length !== 1) {
    // The Scan's words for each pair, less the words every pair shares ("temperature", "colder").
    const words = all.map(pairWords);
    const shared = (w: string) => words.every((ws) => ws.has(w));
    hit = all.filter((_, i) => [...(words[i] ?? [])].some((w) => g.has(w) && !shared(w)));
  }
  if (hit.length === 1 && hit[0]) return { stepper: hit[0], floor: false };
  const f = floorStepper(all, goal);
  return f ? { stepper: f, floor: true } : null;
}

/** The one pair whose target the goal names ("the fridge" → Refrigerator); null if none or two. */
export function stepperFor(map: PanelMap, goal: string): Stepper | null {
  return stepperMatch(map, goal)?.stepper ?? null;
}

/** "Freezer ▲": an arrow named after what it sets (old saved maps too). Others unchanged. */
export function namedArrows(map: PanelMap): PanelMap {
  // Only where it tells pairs apart (Freezer and Refrigerator): one pair keeps its own name.
  if (steppers(map).length < 2) return map;
  return {
    ...map,
    controls: map.controls.map((c) => {
      const t = stepperTarget(c);
      if (!t || (c.printedText && !c.isIconOnly && !/^[\s▲▼↑↓+−-]*$/.test(c.printedText))) return c;
      const label = `${t} ${c.kind === "arrow_up" ? "▲" : "▼"}`;
      // No icon shown in front: the name says it ("Up arrow (Freezer ▲)" → "Freezer ▲").
      const named: Control = { ...c, label };
      delete named.icon;
      return named;
    }),
  };
}

/**
 * Steps for a goal on a named arrow pair: a stated number ("set the fridge to 36 degrees") or a
 * direction ("make the freezer colder"). Null when the goal names no pair or says neither.
 */
export function stepperAnswer(map: PanelMap, goal: string): Step[] | null {
  const s = stepperFor(map, goal);
  if (!s || (s.up ?? s.down)?.group !== "temperature") return null;
  const n = numberTarget(goal);
  if (n !== null) {
    const first = (s.up ?? s.down) as Control;
    const until = `${n}${unitFor(map, first)}`;
    // The display's value says which way, but only when it shows one thing (one pair).
    const cur = steppers(map).length === 1 ? displayValue(map) : null;
    if (cur !== null && cur !== n) {
      const one = (n > cur ? s.up : s.down) ?? first;
      return [{ controlId: one.id, action: "press_until", until }];
    }
    return [
      {
        controlId: first.id,
        action: "press_until",
        until,
        ...(s.up && s.down ? { altId: s.down.id } : {}),
      },
    ];
  }
  const down = DOWN_WORDS.test(goal);
  const up = UP_WORDS.test(goal);
  if (down === up) return null;
  const c = down ? s.down : s.up;
  return c ? [{ controlId: c.id, action: "press" }] : null;
}
