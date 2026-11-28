/**
 * Answers in the person's language: every template in every locale, the bracket rules, and the
 * shared vectors Kotlin must reproduce (shared/panel-vectors/languages.json). Synthetic maps only.
 * Set WRITE_VECTORS=1 to rewrite the vectors file (and WRITE_LOCALES=1 for docs/LOCALES.md).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  choiceWords,
  guidedSteps,
  LANG_INFO,
  LANGS,
  localeKeys,
  panelLang,
  questionWords,
  safetyLine,
  stepDetail,
  stepUtterance,
  stepWords,
  template,
  wordsToTranslate,
  type Lang,
  type PanelMap,
  type Step,
  type Voice,
} from "../src";
import { ctl, map, microwave } from "./helpers";

const OUT = resolve(__dirname, "../../../shared/panel-vectors/languages.json");
const TABLE = resolve(__dirname, "../../../shared/panel-locales/answers.json");
const DOC = resolve(__dirname, "../../../docs/LOCALES.md");

const at = (x: number, y: number) => ({ x, y, w: 0.1, h: 0.1 });

/** A Dutch dryer: a dial named after its Off position, Dutch and English printed buttons. */
const dryerNl: PanelMap = map(
  [
    ctl("program", "Off", {
      kind: "dial",
      group: "cycle",
      printedText: "Uit",
      language: "Dutch",
      meaning: "Off",
      noun: "dial",
      options: ["Off", "Super Quick 40'", "Iron Dry", "Cupboard Dry"],
      printedOptions: ["Uit", "Extra Snel 40'", "Strijkdroog", "Kastdroog"],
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
  { appliance: "dryer" },
);

/** A microwave with Chinese labels and a number pad. */
const microwaveZh: PanelMap = map(
  [
    ...["0", "1", "3"].map((d, i) =>
      ctl(`digit_${d}`, d, {
        kind: "keypad_digit",
        group: "keypad",
        printedText: d,
        box: at(0.1 * i, 0.8),
      }),
    ),
    ctl("cook_time", "Cook Time", {
      group: "time",
      printedText: "烹调时间",
      language: "Chinese",
      meaning: "Cook Time",
      box: at(0.1, 0.2),
    }),
    ctl("popcorn", "Popcorn", {
      group: "cycle",
      printedText: "爆米花",
      language: "Chinese",
      meaning: "Popcorn",
      box: at(0.5, 0.2),
    }),
    ctl("start", "Start", {
      group: "start",
      printedText: "开始",
      language: "Chinese",
      meaning: "Start",
      box: at(0.8, 0.2),
    }),
  ],
  { appliance: "microwave" },
);

/** A US fridge: arrows with nothing printed on them, named after what they set. */
const fridgeUs: PanelMap = map(
  [
    ctl("fridge_up", "Refrigerator ▲", {
      kind: "arrow_up",
      group: "temperature",
      printedText: "",
      meaning: "Refrigerator temperature up",
      box: at(0.1, 0.3),
    }),
    ctl("fridge_down", "Refrigerator ▼", {
      kind: "arrow_down",
      group: "temperature",
      printedText: "",
      meaning: "Refrigerator temperature down",
      box: at(0.2, 0.3),
    }),
    ctl("light", "Light", {
      printedText: "Light",
      language: "English",
      meaning: "Light",
      box: at(0.6, 0.3),
    }),
    ctl("lock", "Lock Controls", {
      printedText: "Lock Controls",
      language: "English",
      meaning: "Lock Controls",
      holdSeconds: 3,
      box: at(0.8, 0.3),
    }),
  ],
  { appliance: "refrigerator" },
);

const MAPS = { dryerNl, microwaveZh, fridgeUs, microwave } as const;
type MapName = keyof typeof MAPS;

/** Fixed stand-ins for the on-device translator (the apps use Chrome's or ML Kit's). */
const TR: Readonly<Record<Lang, Readonly<Record<string, string>>>> = {
  en: {},
  nl: {
    "Start Stop": "Start Stop",
    "Super Quick": "Supersnel",
    Gentle: "Voorzichtig",
    "Cook Time": "Kooktijd",
    Start: "Start",
    Popcorn: "Popcorn",
    Refrigerator: "Koelkast",
    Light: "Licht",
    "Lock Controls": "Bediening vergrendelen",
    "Start Pause": "Start Pauze",
  },
  ja: {
    "Start Stop": "スタート ストップ",
    "Super Quick": "超高速",
    "Iron Dry": "アイロン乾燥",
    "Cupboard Dry": "収納乾燥",
    Gentle: "デリケート",
    "Cook Time": "調理時間",
    Start: "スタート",
    Popcorn: "ポップコーン",
    Refrigerator: "冷蔵庫",
    Light: "ライト",
    "Lock Controls": "操作ロック",
    "Start Pause": "スタート 一時停止",
    dial: "ダイヤル",
  },
  zh: { "Cook Time": "烹调时间", Start: "开始", Popcorn: "爆米花" },
  es: {},
  de: {},
  fr: {},
  hi: {},
};
const voice = (lang: Lang): Voice => ({ lang, tr: (s) => TR[lang][s] ?? s });

const CASES: { map: MapName; lang: Lang; steps: Step[] }[] = [
  // The Dutch dryer: "quick dry, 40 minutes" in Dutch (no brackets) and in Japanese (brackets).
  ...(["nl", "ja", "de"] as Lang[]).map((lang) => ({
    map: "dryerNl" as const,
    lang,
    steps: [
      { controlId: "program", action: "turn_to", until: "Super Quick 40'" },
      { controlId: "gentle", action: "press" },
      { controlId: "start", action: "press" },
    ] as Step[],
  })),
  // The Chinese-label microwave: "heat for 1:30" in Chinese (printed labels, no bracket), in Dutch.
  ...(["zh", "nl", "hi"] as Lang[]).map((lang) => ({
    map: "microwaveZh" as const,
    lang,
    steps: [
      { controlId: "cook_time", action: "press" },
      { controlId: "digit_1", action: "press" },
      { controlId: "digit_3", action: "press" },
      { controlId: "digit_0", action: "press" },
      { controlId: "start", action: "press" },
    ] as Step[],
  })),
  // The US fridge in Japanese and French: arrows by their meaning, a hold, "until it shows".
  ...(["ja", "fr", "es"] as Lang[]).map((lang) => ({
    map: "fridgeUs" as const,
    lang,
    steps: [
      { controlId: "fridge_up", action: "press_until", until: "36", altId: "fridge_down" },
      { controlId: "lock", action: "hold", seconds: 3 },
      { controlId: "light", action: "press", times: 2 },
    ] as Step[],
  })),
  // An English microwave in Dutch: an "Enter the time" step and printed hints left out.
  {
    map: "microwave",
    lang: "nl",
    steps: [
      { controlId: "cook_time", action: "press" },
      { controlId: "digit_1", action: "enter", until: "the time" },
      { controlId: "start_pause", action: "press" },
    ],
  },
];

function build() {
  return {
    _about:
      "Answers in other languages (Kotlin must match): step words on screen and read aloud, guided cards, safety line, questions. `tr` stands in for the on-device translator. Generated by packages/panel-core/test/languages.test.ts.",
    maps: MAPS,
    tr: TR,
    cases: CASES.map((c) => {
      const m = MAPS[c.map];
      const v = voice(c.lang);
      const views = guidedSteps(m, c.steps, { lang: v });
      return {
        ...c,
        expected: {
          screen: c.steps.map((s) => stepWords(m, s, "screen", v)),
          speech: c.steps.map((s) => stepWords(m, s, "speech", v)),
          safety: safetyLine(m, c.steps, c.lang),
          guided: views.map((g, i) => ({
            verbWord: g.verbWord,
            words: g.words,
            keycap: g.keycap,
            meaning: g.meaning,
            hint: g.hint,
            detail: stepDetail(m, g, v),
            utterance: stepUtterance(g, i, views.length, c.lang),
          })),
          toTranslate: wordsToTranslate(m, c.steps, c.lang),
        },
      };
    }),
    questions: (["nl", "ja"] as Lang[]).flatMap((lang) =>
      [
        { text: "Which cycle should the dial be on?", controlId: "program" },
        { text: "Which setting should Gentle be turned to?", controlId: "gentle" },
        { text: "Which program?" },
        { text: "Which one?" },
      ].map((q) => ({
        map: "dryerNl",
        lang,
        q,
        expected: {
          text: questionWords(dryerNl, q, voice(lang)),
          choices: q.controlId
            ? ["Super Quick 40'", "Iron Dry"].map((o) => choiceWords(dryerNl, q, o, voice(lang)))
            : [],
        },
      })),
    ),
  };
}

describe("answer languages", () => {
  it("every template exists in every locale, with the same placeholders", () => {
    const missing: string[] = [];
    for (const lang of LANGS)
      for (const key of localeKeys()) {
        if (/^ord\.\d+$/.test(key)) continue; // English ordinals; others use ord.n
        const t = template(lang, key);
        if (t === undefined || !t.trim()) {
          missing.push(`${lang}:${key}`);
          continue;
        }
        const en = new Set(template("en", key)?.match(/\{\w+\}/g) ?? []);
        // "{n}" may stand in for an ordinal in languages that count with numbers.
        if (key.startsWith("loc.from")) en.add("{n}");
        for (const p of t.match(/\{\w+\}/g) ?? [])
          if (!en.has(p)) missing.push(`${lang}:${key} uses ${p}`);
      }
    expect(missing).toEqual([]);
    expect(Object.keys(LANG_INFO).sort()).toEqual([...LANGS].sort());
  });

  it("Dutch on a Dutch panel: printed text, no bracket; the dial by its noun", () => {
    const v = voice("nl");
    expect(
      stepWords(
        dryerNl,
        { controlId: "program", action: "turn_to", until: "Super Quick 40'" },
        "screen",
        v,
      ),
    ).toBe("Draai de knop naar Extra Snel 40'");
    expect(stepWords(dryerNl, { controlId: "start", action: "press" }, "screen", v)).toBe(
      "Druk op Start Stop",
    );
    expect(safetyLine(dryerNl, [{ controlId: "start", action: "press" }], "nl")).toBe(
      "Controleer het display voordat je start.",
    );
  });

  it("another language: printed text, then the meaning translated in brackets", () => {
    const v = voice("ja");
    expect(
      stepWords(
        dryerNl,
        { controlId: "program", action: "turn_to", until: "Super Quick 40'" },
        "screen",
        v,
      ),
    ).toBe("ダイヤルを Extra Snel 40' (超高速 40') に合わせる");
    expect(stepWords(fridgeUs, { controlId: "light", action: "press" }, "screen", v)).toBe(
      "Light (ライト) を押す",
    );
  });

  it("numbers, units and times are never translated, only the words around them", () => {
    // A translator that mangles numbers ("40'" as feet) is never given them.
    const v: Voice = { lang: "ja", tr: (s) => (s.includes("40") ? "40フィート" : `〔${s}〕`) };
    expect(
      stepWords(
        dryerNl,
        { controlId: "program", action: "turn_to", until: "Super Quick 40'" },
        "screen",
        v,
      ),
    ).toBe("ダイヤルを Extra Snel 40' (〔Super Quick〕 40') に合わせる");
    expect(wordsToTranslate(dryerNl, [], "ja")).toContain("Super Quick");
    expect(wordsToTranslate(dryerNl, [], "ja")).not.toContain("Super Quick 40'");
  });

  it("no translator: the English meaning in brackets", () => {
    const v: Voice = { lang: "ja", tr: (s) => s };
    expect(stepWords(microwaveZh, { controlId: "start", action: "press" }, "screen", v)).toBe(
      "开始 (Start) を押す",
    );
  });

  it("Chinese on a Chinese-label panel: the printed labels, no bracket; numbers as printed", () => {
    const v = voice("zh");
    expect(
      [
        { controlId: "cook_time", action: "press" },
        { controlId: "digit_1", action: "press" },
        { controlId: "start", action: "press" },
      ].map((s) => stepWords(microwaveZh, s as Step, "screen", v)),
    ).toEqual(["按 烹调时间", "按 1", "按 开始"]);
  });

  it("English is unchanged by the language code", () => {
    for (const s of CASES.flatMap((c) => c.steps.map((x) => [c.map, x] as const)))
      expect(stepWords(MAPS[s[0]], s[1], "screen", voice("en"))).toBe(stepWords(MAPS[s[0]], s[1]));
  });

  it("the one-tap chip: a panel's printed language when it isn't English", () => {
    expect(panelLang(dryerNl.controls)).toBe("nl");
    expect(panelLang(microwaveZh.controls)).toBe("zh");
    expect(panelLang(fridgeUs.controls)).toBe(null);
  });

  it("shared/panel-vectors/languages.json is current", () => {
    const text = `${JSON.stringify(build(), null, 2)}\n`;
    if (process.env["WRITE_VECTORS"] === "1" || !existsSync(OUT)) writeFileSync(OUT, text);
    expect(readFileSync(OUT, "utf8")).toBe(text);
  });

  it("docs/LOCALES.md lists every template (for review)", () => {
    const table = JSON.parse(readFileSync(TABLE, "utf8")) as {
      strings: Record<Lang, Record<string, string>>;
    };
    const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");
    const lines = [
      "# LOCALES.md: answers in eight languages",
      "",
      "Every word of an answer in another language comes from these templates",
      "([shared/panel-locales/answers.json](../shared/panel-locales/answers.json)); no model writes",
      "instructions. English is today's wording, word for word. Control names are always the printed",
      "text exactly as on the panel; the meaning in brackets is translated on the device, or English",
      "when no translator is available. Placeholders are `{name}`. Generated by",
      "`packages/panel-core/test/languages.test.ts` (WRITE_LOCALES=1); edit the JSON, not this file.",
      "",
      `Languages: ${LANGS.map((l) => `${LANG_INFO[l].native} (\`${l}\`)`).join(", ")}.`,
    ];
    for (const lang of LANGS.filter((l) => l !== "en")) {
      lines.push("", `## ${LANG_INFO[lang].native} (${LANG_INFO[lang].name})`, "");
      lines.push("| Key | English | " + LANG_INFO[lang].native + " |", "| --- | --- | --- |");
      for (const key of localeKeys().filter((k) => !/^ord\.\d+$/.test(k)))
        lines.push(
          `| \`${key}\` | ${esc(table.strings.en[key] ?? "")} | ${esc(table.strings[lang][key] ?? "")} |`,
        );
    }
    const text = `${lines.join("\n")}\n`;
    if (process.env["WRITE_LOCALES"] === "1" || !existsSync(DOC)) writeFileSync(DOC, text);
    expect(readFileSync(DOC, "utf8")).toBe(text);
  });
});
