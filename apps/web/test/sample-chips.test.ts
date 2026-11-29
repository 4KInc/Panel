// The bundled samples' suggestion chips in every answer language, with no translator at all (as in
// airplane mode): each chip is in that language, its numbers, times and units exactly as written,
// and English words only where they are printed on the appliance. The samples are git-ignored
// (apps/web/public/samples, bundled by tools/judge-panels/bundle.py); without them this is skipped.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { chipWords, type Lang, type PanelMap } from "@panel/core";
import { goalFor, suggestionChips } from "../src/ui/suggest";

const DIR = resolve(__dirname, "../public/samples");
const LANGS: Exclude<Lang, "en">[] = ["nl", "es", "de", "fr", "zh", "ja", "hi"];
/** Words a language shares with English ("Popcorn maken", "Signal de fin de cycle"). */
const SAME: Partial<Record<Lang, string[]>> = {
  nl: ["popcorn"],
  es: ["panel", "control"],
  de: ["popcorn", "signal", "thermostat"],
  fr: ["air", "pause", "signal", "thermostat", "cycle"],
};
const SCRIPT: Partial<Record<Lang, RegExp>> = {
  zh: /\p{Script=Han}/u,
  ja: /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u,
  hi: /\p{Script=Devanagari}/u,
};
const words = (t: string) => t.toLowerCase().match(/[a-z]+/g) ?? [];
/** Numbers with their minutes mark ("40'"), degrees and times: as written in every language. */
const kept = (t: string) => [...(t.match(/\d+'?|[°:]/g) ?? [])].sort().join(" ");

interface Sample {
  file: string;
  map: PanelMap;
  tasks: string[];
}
const samples: Sample[] = existsSync(DIR)
  ? readdirSync(DIR)
      .filter((f) => f.endsWith(".panel.json"))
      .map((file) => {
        const e = JSON.parse(readFileSync(`${DIR}/${file}`, "utf8"));
        return { file, map: e.map as PanelMap, tasks: (e.tasks ?? []) as string[] };
      })
  : [];

/** English names printed on the appliance (its buttons and programs), kept as printed. */
function printedWords(map: PanelMap): Set<string> {
  const out = new Set<string>();
  for (const c of map.controls)
    for (const t of [c.label, c.printedText ?? "", ...c.options, ...(c.printedOptions ?? [])])
      for (const w of words(t)) out.add(w);
  return out;
}

describe.skipIf(!samples.length)("the samples' chips in every language, offline", () => {
  it("every sample ships its chips in every language", () => {
    for (const s of samples)
      for (const lang of LANGS)
        for (const c of suggestionChips(s.map, s.tasks))
          expect(s.map.chipText?.[lang]?.[c.label], `${s.file} ${lang} ${c.label}`).toBeTruthy();
  });

  for (const lang of LANGS)
    it(`${lang}: in that language, numbers and units as written`, () => {
      for (const s of samples) {
        const printed = printedWords(s.map);
        for (const c of suggestionChips(s.map, s.tasks)) {
          // No translator: what airplane mode on a phone that never downloaded one shows.
          const shown = chipWords(s.map, c.label, { lang, tr: (w) => w }, () => false);
          const where = `${s.file} ${lang} "${c.label}" → "${shown}"`;
          expect(shown, where).not.toBe(c.label);
          expect(kept(shown), where).toBe(kept(c.label));
          const script = SCRIPT[lang];
          if (script) expect(script.test(shown), where).toBe(true);
          else {
            const english = new Set(words(c.label));
            const stray = words(shown).filter(
              (w) => english.has(w) && !printed.has(w) && !SAME[lang]?.includes(w),
            );
            expect(stray, where).toEqual([]);
          }
          // Tapping it asks the English goal: the same buttons as the English chip.
          const chips = suggestionChips(s.map, s.tasks);
          const localized = chips.map((x) => ({
            ...x,
            label: chipWords(s.map, x.label, { lang, tr: (w) => w }, () => false),
          }));
          expect(goalFor(shown, [...chips, ...localized]), where).toBe(c.goal);
        }
      }
    });

  it("a Dutch panel in Nederlands uses its printed names", () => {
    const dryer = samples.find((s) => s.file === "0-dryer-dutch.panel.json");
    if (!dryer) return;
    expect(chipWords(dryer.map, "Gentle drying", { lang: "nl", tr: (w) => w }, () => false)).toBe(
      "Voorzichtig drogen",
    );
  });
});
