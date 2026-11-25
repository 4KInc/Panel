/** Steps in plain words for the screen and read-aloud. */
import { printedName } from "./goal";
import { byId } from "./steps";
import type { PanelMap, Step } from "./types";

export const SAFETY_LINE = "Check the display before pressing Start.";

export function stepWords(map: PanelMap, s: Step): string {
  const x = byId(map, s.controlId);
  // Printed hints are not part of the name: "°C/°F Hold 3 sec" → "°C/°F".
  const label = x ? x.label : s.controlId;
  const name = printedName(label);
  switch (s.action) {
    case "hold": {
      // "Hold to Start" → "Hold Start …" (the printed word a person looks for is "Start").
      const what = name.replace(/\bhold to\s+/i, "").trim() || name;
      return `Hold ${what}${s.seconds ? ` for ${s.seconds} seconds` : " until it starts"}`;
    }
    case "turn_to":
      return s.until ? `Turn ${name} to ${s.until}` : `Turn the dial to ${name}`;
    case "press_until": {
      const alt = s.altId ? byId(map, s.altId)?.label : undefined;
      const until = /^\d+$/.test(s.until ?? "")
        ? `the display shows ${s.until}`
        : x?.group === "mode"
          ? `${s.until} shows`
          : `${s.until} is lit`;
      return `Press ${name}${alt ? ` or ${alt}` : ""} until ${until}`;
    }
    case "enter":
      return `Enter ${s.until ?? "the amount"} on the number pad`;
    case "slide":
      return s.until ? `Slide ${name} to ${s.until}` : `Slide ${name}`;
    default:
      return `Press ${name}${(s.times ?? 1) > 1 ? ` ${s.times} times` : ""}`;
  }
}
