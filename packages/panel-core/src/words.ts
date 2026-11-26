/** Steps in plain words for the screen and read-aloud. */
import { printedName } from "./goal";
import { PHRASES, shownName, shownOption, spokenName, type AnswerLanguage } from "./printed";
import { byId } from "./steps";
import type { PanelMap, Step } from "./types";

export const SAFETY_LINE = "Check the display before pressing Start.";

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
  const opt = (v: string) => (voice === "speech" ? v : shownOption(x, v));
  // Printed hints are not part of the name: "°C/°F Hold 3 sec" → "°C/°F".
  const label = x ? x.label : s.controlId;
  const plain = printedName(label);
  const name = named(s.controlId, plain);
  switch (s.action) {
    case "hold": {
      // "Hold to Start" → "Hold Start …" (the printed word a person looks for is "Start").
      const what = plain.replace(/\bhold to\s+/i, "").trim() || plain;
      return P.hold(named(s.controlId, what), s.seconds);
    }
    case "turn_to":
      return s.until ? P.turnTo(name, opt(s.until)) : P.turnDialTo(name);
    case "press_until": {
      const altC = s.altId ? byId(map, s.altId) : undefined;
      const alt = altC ? named(altC.id, altC.label) : null;
      const until = /^\d/.test(s.until ?? "")
        ? P.displayShows(s.until ?? "")
        : x?.group === "mode"
          ? P.modeShows(opt(s.until ?? ""))
          : P.isLit(opt(s.until ?? ""));
      return P.pressUntil(name, alt, until);
    }
    case "enter":
      return P.enter(s.until);
    case "slide":
      return P.slide(name, s.until ? opt(s.until) : undefined);
    default:
      return P.press(name, s.times ?? 1);
  }
}
