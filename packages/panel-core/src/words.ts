/** Steps in plain words for the screen and read-aloud. */
import { printedName } from "./goal";
import {
  iconName,
  dialNamedByPosition,
  dialNoun,
  PHRASES,
  shownName,
  shownOption,
  spokenName,
  spokenOption,
  type AnswerLanguage,
} from "./printed";
import { byId } from "./steps";
import type { Control, PanelMap, Step } from "./types";

export const SAFETY_LINE = "Check the display before pressing Start.";
/** The safety line for an answer with no Start-type step: its last step is the check. */
export const SAFETY_CHANGE = "Check the display shows the change.";

/** Start by its English name or meaning: only for maps where no control has the start role. */
const startByWords = (c: Control) => /\bstart\b/i.test(`${c.label} ${c.meaning ?? ""}`);

/**
 * True when the control is a Start-type control: the Scan's start role. The word check is the
 * fallback only when no control on the map has that role, so the safety line never disappears.
 */
export function isStartControl(map: PanelMap, id: string): boolean {
  const c = byId(map, id);
  if (!c) return false;
  return map.controls.some((x) => x.roles?.includes("start"))
    ? Boolean(c.roles?.includes("start"))
    : startByWords(c);
}

/**
 * The safety line an answer ends with: "Check the display before pressing Start." when a step
 * presses a Start-type control (or there are no steps), else "Check the display shows the change."
 */
export function safetyLine(map: PanelMap, steps: readonly Step[]): string {
  if (!steps.length) return SAFETY_LINE;
  return steps.some((s) => isStartControl(map, s.controlId)) ? SAFETY_LINE : SAFETY_CHANGE;
}

/**
 * One step in plain words. "screen" shows printed text that isn't English next to the English
 * ("Press 加热 (Heat)"); "speech" says the English and where to look ("Press Heat (the button
 * marked with Chinese characters)").
 */
export function stepWords(
  map: PanelMap,
  s: Step,
  voice: "screen" | "speech" = "screen",
  lang: AnswerLanguage = "en",
): string {
  const P = PHRASES[lang];
  const x = byId(map, s.controlId);
  const named = (id: string | undefined, name: string) => {
    const c = byId(map, id);
    return voice === "speech" ? spokenName(c, name, lang) : shownName(c, name);
  };
  const opt = (v: string) => (voice === "speech" ? spokenOption(x, v, lang) : shownOption(x, v));
  // Printed hints are not part of the name: "°C/°F Hold 3 sec" → "°C/°F".
  const label = x ? x.label : s.controlId;
  // An older map's "[snowflake icon]" name is said as the icon in plain words, never in brackets.
  const plain = /^\[[^\]]+\]$/.test(label.trim()) ? iconName(label) : printedName(label);
  // A dial named after one of its own positions ("Uit") is "the dial".
  const isDial = x?.kind === "dial";
  const anon = isDial && dialNamedByPosition(x);
  const name = anon ? `the ${dialNoun(x)}` : named(s.controlId, plain);
  const until = /^\d/.test(s.until ?? "")
    ? P.displayShows(s.until ?? "")
    : x?.group === "mode"
      ? P.modeShows(opt(s.until ?? ""))
      : P.isLit(opt(s.until ?? ""));
  switch (s.action) {
    case "hold": {
      // Two buttons held together: "Hold Spin and Ready in together for 3 seconds".
      const other = s.withId ? byId(map, s.withId) : undefined;
      if (other) return P.holdTogether(name, named(other.id, printedName(other.label)), s.seconds);
      // "Hold to Start" → "Hold Start …" (the printed word a person looks for is "Start").
      const what = plain.replace(/\bhold to\s+/i, "").trim() || plain;
      return P.hold(named(s.controlId, what), s.seconds);
    }
    case "turn_to":
      if (!s.until) return P.turnDialTo(name);
      return anon && name === "the dial"
        ? P.turnDialTo(opt(s.until))
        : P.turnTo(name, opt(s.until));
    case "press_until": {
      // A dial is turned, never pressed.
      if (isDial) return P.turnUntil(name, until);
      const altC = s.altId ? byId(map, s.altId) : undefined;
      const alt = altC ? named(altC.id, altC.label) : null;
      return P.pressUntil(name, alt, until);
    }
    case "enter":
      return P.enter(s.until);
    case "slide":
      return P.slide(name, s.until ? opt(s.until) : undefined);
    default:
      return isDial ? P.turn(name) : P.press(name, s.times ?? 1);
  }
}
