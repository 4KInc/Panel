/**
 * Suggestion chips in the answer language. Display only: a chip keeps its saved how-to's English
 * goal, so tapping it in Nederlands, 中文 or 日本語 asks exactly what the English chip asks and the
 * buttons are the same. Words come from the on-device translator (a fixed dictionary here);
 * numbers, times and units stay as printed; a panel printed in the answer language keeps its
 * printed names ("Extra Snel 40'"); a word not translated yet leaves the whole chip English.
 * Writes shared/panel-vectors/chips.json for Kotlin and the web/Android chip tests.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  answerGoal,
  chipParts,
  chipWords,
  type AskJson,
  type Lang,
  type PanelMap,
  type Recipe,
} from "../src";
import { ctl, map } from "./helpers";

const OUT = resolve(__dirname, "../../../shared/panel-vectors/chips.json");
const at = (x: number, y: number) => ({ x, y, w: 0.1, h: 0.1 });
const recipe = (id: string, goal: string, steps: Recipe["steps"]): Recipe => ({
  id,
  goal,
  params: [],
  options: [],
  steps,
});

/** A Dutch dryer: Dutch printed dial and button, an English Start. */
const dryerNl: PanelMap = map(
  [
    ctl("program", "Off", {
      kind: "dial",
      group: "cycle",
      printedText: "Uit",
      language: "Dutch",
      meaning: "Off",
      noun: "dial",
      options: ["Off", "Super Quick 40'", "Iron Dry"],
      printedOptions: ["Uit", "Extra Snel 40'", "Strijkdroog"],
      offOptions: ["Off"],
      box: at(0.1, 0.4),
    }),
    ctl("gentle", "Gentle", {
      printedText: "Voorzichtig",
      language: "Dutch",
      meaning: "Gentle",
      box: at(0.5, 0.4),
    }),
    ctl("start", "Start Stop", {
      group: "start",
      printedText: "Start Stop",
      language: "English",
      meaning: "Start Stop",
      roles: ["start"],
      box: at(0.8, 0.4),
    }),
  ],
  {
    appliance: "dryer",
    recipes: [
      {
        ...recipe("quick", "dry with super quick 40'", [
          { action: "choose", controlId: "program", param: "option" },
          { action: "press", controlId: "start" },
        ]),
        params: ["option"],
        options: [{ label: "Super Quick 40'", controlId: "program" }],
      },
      recipe("pause", "pause drying", [{ action: "press", controlId: "start" }]),
      recipe("gentle", "toggle gentle drying", [{ action: "press", controlId: "gentle" }]),
    ],
  },
);

/** A microwave with Chinese labels. */
const microwaveZh: PanelMap = map(
  [
    ctl("popcorn", "Popcorn", {
      group: "cycle",
      printedText: "爆米花",
      language: "Chinese",
      meaning: "Popcorn",
      box: at(0.2, 0.2),
    }),
    ctl("start", "Start", {
      group: "start",
      printedText: "开始",
      language: "Chinese",
      meaning: "Start",
      roles: ["start"],
      box: at(0.8, 0.2),
    }),
  ],
  {
    appliance: "microwave",
    recipes: [
      recipe("popcorn", "make popcorn", [
        { action: "press", controlId: "popcorn" },
        { action: "press", controlId: "start" },
      ]),
    ],
  },
);

/** An English oven: every chip word comes from the translator; "25 min" stays as written. */
const ovenEn: PanelMap = map(
  [
    ctl("bake", "Bake", {
      group: "cycle",
      printedText: "Bake",
      language: "English",
      box: at(0.2, 0.2),
    }),
    ctl("start", "Start", {
      group: "start",
      printedText: "Start",
      language: "English",
      roles: ["start"],
      box: at(0.8, 0.2),
    }),
  ],
  {
    appliance: "oven",
    recipes: [
      recipe("bake", "bake for 25 min", [
        { action: "press", controlId: "bake" },
        { action: "press", controlId: "start" },
      ]),
      recipe("warm", "warm for 30 seconds", [{ action: "press", controlId: "start" }]),
    ],
  },
);

/** The same oven as a bundled sample: its chips ship in other languages (no download needed). */
const ovenShipped: PanelMap = {
  ...ovenEn,
  chipText: {
    nl: { "Warm for 30 seconds": "30 seconden opwarmen" },
    zh: { "Warm for 30 seconds": "加热 30 秒" },
    ja: { "Warm for 30 seconds": "30秒温める" },
  },
};

const MAPS = { dryerNl, microwaveZh, ovenEn, ovenShipped } as const;
/** What the on-device translator gives back (fixed here), per language. */
const DICT: Record<Exclude<Lang, "en">, Record<string, string>> = {
  nl: {
    "dry with": "Drogen met",
    "dry with super quick": "Drogen met supersnel",
    "pause drying": "Drogen pauzeren",
    drying: "drogen",
    "make popcorn": "Popcorn maken",
    make: "Maak",
    "bake for": "Bakken voor",
    "warm for": "Opwarmen voor",
    seconds: "seconden",
  },
  zh: {
    "dry with super quick": "超快速烘干",
    "pause drying": "暂停烘干",
    "gentle drying": "轻柔烘干",
    make: "制作",
    "bake for": "烘烤",
  },
  ja: {
    "dry with super quick": "スーパークイック乾燥",
    "pause drying": "乾燥を一時停止",
    "gentle drying": "やさしく乾燥",
    "make popcorn": "ポップコーンを作る",
    // Translated whole, so the number can move: kept, its digits come back exactly as written.
    "warm for 30 seconds": "30秒間温める",
    // A whole translation that changes a number or unit is never used: the words around it are.
    "dry with super quick 40'": "スーパークイック40フィートで乾燥",
    // "Bake for" missing on purpose: that chip stays English, never half translated.
  },
  es: {},
  de: {},
  fr: {},
  hi: {},
};
const LANGS = ["nl", "zh", "ja"] as const;
/** The chips as web suggest.ts and Android Suggestions.kt write them (checked there). */
const CASES: { map: keyof typeof MAPS; recipeId: string; label: string }[] = [
  { map: "dryerNl", recipeId: "quick", label: "Dry with super quick 40'" },
  { map: "dryerNl", recipeId: "pause", label: "Pause drying" },
  { map: "dryerNl", recipeId: "gentle", label: "Gentle drying" },
  { map: "microwaveZh", recipeId: "popcorn", label: "Make popcorn" },
  { map: "ovenEn", recipeId: "bake", label: "Bake for 25 min" },
  { map: "ovenEn", recipeId: "warm", label: "Warm for 30 seconds" },
  { map: "ovenShipped", recipeId: "warm", label: "Warm for 30 seconds" },
];

const FILL: Record<string, object> = { quick: { option: "Super Quick 40'" } };
const fakeAsk =
  (recipeId: string): AskJson =>
  async () =>
    JSON.stringify({ recipeId, ...FILL[recipeId] });

async function build() {
  const cases = [];
  for (const c of CASES) {
    const m = MAPS[c.map];
    const goal = m.recipes.find((r) => r.id === c.recipeId)?.goal ?? "";
    // The answer to the chip's own goal: the same whatever language the chip is shown in.
    const a = await answerGoal(m, goal, fakeAsk(c.recipeId));
    cases.push({
      ...c,
      goal,
      steps: a.steps,
      byLang: Object.fromEntries(
        LANGS.map((lang) => {
          const d = DICT[lang];
          const v = { lang, tr: (w: string) => d[w] ?? w };
          return [
            lang,
            {
              parts: chipParts(m, c.label, lang),
              shown: chipWords(m, c.label, v, (w) => w in d),
              // Nothing downloaded yet: English.
              before: chipWords(m, c.label, { lang, tr: (w) => w }, () => false),
            },
          ];
        }),
      ),
    });
  }
  return {
    _about:
      "Suggestion chips in the answer language: display words only; a tapped chip asks its English goal, so the steps are the same. Generated by packages/panel-core/test/chips.test.ts.",
    maps: MAPS,
    dict: Object.fromEntries(LANGS.map((l) => [l, DICT[l]])),
    cases,
  };
}

describe("suggestion chips in the answer language", () => {
  const shown = (label: string, mapKey: keyof typeof MAPS, lang: (typeof LANGS)[number]) => {
    const d = DICT[lang];
    return chipWords(MAPS[mapKey], label, { lang, tr: (w) => d[w] ?? w }, (w) => w in d);
  };

  it("a Dutch panel in Nederlands uses its printed names; numbers stay as printed", () => {
    expect(shown("Dry with super quick 40'", "dryerNl", "nl")).toBe("Drogen met Extra Snel 40'");
    expect(shown("Gentle drying", "dryerNl", "nl")).toBe("Voorzichtig drogen");
    expect(shown("Pause drying", "dryerNl", "nl")).toBe("Drogen pauzeren");
    // Printed names are never given to the translator.
    expect(chipParts(dryerNl, "Dry with super quick 40'", "nl")).toEqual(["dry with"]);
  });

  it("in another language the words are translated, never the numbers or units", () => {
    expect(shown("Dry with super quick 40'", "dryerNl", "ja")).toBe("スーパークイック乾燥 40'");
    expect(shown("Bake for 25 min", "ovenEn", "nl")).toBe("Bakken voor 25 min");
    expect(shown("Make popcorn", "microwaveZh", "zh")).toBe("制作爆米花");
    // Japanese word order: the whole part translated, its number exactly as written.
    expect(shown("Warm for 30 seconds", "ovenEn", "ja")).toBe("30秒間温める");
    expect(shown("Warm for 30 seconds", "ovenEn", "nl")).toBe("Opwarmen voor 30 seconden");
    expect(chipParts(ovenEn, "Warm for 30 seconds", "ja")).toEqual([
      "warm for 30 seconds",
      "warm for",
      "seconds",
    ]);
  });

  it("not translated yet: the whole chip stays English", () => {
    expect(shown("Bake for 25 min", "ovenEn", "ja")).toBe("Bake for 25 min");
    expect(chipWords(ovenEn, "Bake for 25 min", { lang: "nl", tr: (w) => w }, () => false)).toBe(
      "Bake for 25 min",
    );
    // English: as written.
    expect(chipWords(dryerNl, "Pause drying", { lang: "en", tr: () => "x" }, () => true)).toBe(
      "Pause drying",
    );
  });

  it("shipped chip text is used at once, with nothing to download", () => {
    const none = { lang: "zh" as const, tr: (w: string) => w };
    expect(chipWords(ovenShipped, "Warm for 30 seconds", none, () => false)).toBe("加热 30 秒");
    expect(chipParts(ovenShipped, "Warm for 30 seconds", "zh")).toEqual([]);
    // A language it doesn't ship: the translator, as for any appliance.
    expect(chipParts(ovenShipped, "Warm for 30 seconds", "de")).not.toEqual([]);
    expect(
      chipWords(ovenShipped, "Warm for 30 seconds", { lang: "en", tr: (w) => w }, () => true),
    ).toBe("Warm for 30 seconds");
  });

  it("a shipped chip and its English chip give identical steps", async () => {
    const { cases } = await build();
    const [a, b] = [cases.at(-2), cases.at(-1)];
    expect(a?.goal).toBe(b?.goal);
    expect(b?.steps).toEqual(a?.steps);
  });

  it("the chip's goal (what is asked) gives the same steps in every language", async () => {
    const { cases } = await build();
    for (const c of cases) expect(c.steps.length, JSON.stringify(c)).toBeGreaterThan(0);
    expect(cases[0]?.steps.map((s) => s.controlId)).toEqual(["program", "start"]);
  });

  it("shared/panel-vectors/chips.json is current", async () => {
    const text = `${JSON.stringify(await build(), null, 2)}\n`;
    if (process.env["WRITE_VECTORS"] === "1" || !existsSync(OUT)) writeFileSync(OUT, text);
    expect(readFileSync(OUT, "utf8")).toBe(text);
  });
});
