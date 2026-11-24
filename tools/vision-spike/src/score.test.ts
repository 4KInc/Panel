import { describe, expect, it } from "vitest";
import { controlMatch, scorePanel, type PanelOutput } from "./score";

const DISH = [
  "Wash Temp",
  "Boost",
  "Sanitize",
  "Cycle Select",
  "Heavy",
  "AutoSense",
  "Light",
  "Delay Start",
  "Start",
];

describe("controlMatch", () => {
  it.each([
    ["Start/Pause", "Start"],
    ["Start/Pause", "START PAUSE"],
    ["Start/Pause", "Pause"],
    ["Defrost Weight/Time", "Defrost"],
    ["Defrost Weight/Time", "Press Defrost Weight/Time"],
    ["Cook Time", "cook time button"],
    ["1", "Number 1"],
    ["1", "one"],
    ["0", "0"],
    ["Up arrow", "▲"],
    ["Up arrow", "^"],
    ["Up arrow", "Up"],
    ["Up arrow", "increase temperature"],
    ["+", "+"],
    ["+", "Plus"],
    ["+", "increase"],
    ["SYSTEM switch to HEAT", "Slide the SYSTEM switch to Heat"],
    ["SYSTEM switch to HEAT", "switch: heat"],
    ["Towels/Sheets", "Turn the cycle dial to Towels/Sheets"],
    ["Towels/Sheets", "Towels"],
    ["Quick Wash", "Select Quick Wash"],
    ["Home", "Home button (house icon)"],
    ["Temp", "TEMP"],
  ])("%s ✓ %s", (e, c) => expect(controlMatch(e, c)).toBe(true));

  it.each([
    ["Start", "Delay Start", DISH],
    ["1", "10", []],
    ["Bake", "Broil", []],
    ["Up arrow", "Down", []],
    ["SYSTEM switch to HEAT", "Heat", []],
    ["SYSTEM switch to HEAT", "SYSTEM switch to COOL", []],
    ["Home", "Back", []],
    ["Cook Time", "Timer", []],
  ] as const)("%s ✗ %s", (e, c, inv) => expect(controlMatch(e, c, inv)).toBe(false));
});

const out = (steps: [string, string][], top3: string[][]): PanelOutput => ({
  controls: [],
  steps: steps.map(([controlLabel, action], i) => ({ order: i + 1, controlLabel, action })),
  top3PerStep: top3,
  confidence: 0.5,
});

describe("scorePanel", () => {
  const oven = { file: "oven.jpg", goal: "bake at 375", expected: ["Bake", "+", "Start"] };
  const inv = ["Bake", "Start", "Broil Hi/Lo", "Cancel/Off", "+", "-", "Oven Light"];

  it("strict + loose pass", () => {
    const r = scorePanel(
      oven,
      out(
        [
          ["Bake", "press"],
          ["+", "press until 375"],
          ["Start", "press"],
        ],
        [
          ["Bake", "Broil", "Start"],
          ["+", "-", "Bake"],
          ["Start", "Cancel/Off", "Bake"],
        ],
      ),
      inv,
    );
    expect(r).toMatchObject({ strict: true, loose: true, hallucinations: [], stepsReturned: 3 });
  });

  it("extra first step: strict fails (index-aligned), loose passes; number keys are hallucinations", () => {
    const r = scorePanel(
      oven,
      out(
        [
          ["Oven Light", "check"],
          ["Bake", "press"],
          ["3", "enter 3"],
          ["7", "enter 7"],
          ["5", "enter 5"],
          ["+", "adjust"],
          ["Start", "press"],
        ],
        [],
      ),
      inv,
    );
    expect(r.strict).toBe(false);
    expect(r.loose).toBe(true);
    expect(r.hallucinations).toEqual(["3", "7", "5"]);
  });

  it("thermostat: SYSTEM step matched via the step's action text", () => {
    const t = { file: "t", goal: "heat 72", expected: ["SYSTEM switch to HEAT", "Up arrow"] };
    const r = scorePanel(
      t,
      out(
        [
          ["SYSTEM", "slide to HEAT"],
          ["▲", "press twice"],
        ],
        [
          ["SYSTEM", "FAN", "Hold"],
          ["▲", "▼", "Hold"],
        ],
      ),
    );
    expect(r.strict).toBe(true);
  });

  it("controlLabel counts even if top3 misses it", () => {
    const r = scorePanel(
      { file: "r", goal: "home", expected: ["Home"] },
      out([["Home", "press"]], [["Back", "OK", "Power"]]),
    );
    expect(r.strict).toBe(true);
  });
});

import { ingredientFound, phraseFound, productTypeMatch, scoreSink } from "./score";

describe("sink scoring", () => {
  it.each([
    ["toilet bowl cleaner", "Toilet Bowl Cleaner"],
    ["toilet bowl cleaner", "toilet cleaner"],
    ["dish soap", "Dishwashing liquid"],
    ["dish soap", "liquid dish soap"],
    ["multi-purpose cleaner", "disinfectant spray"],
    ["multi-purpose cleaner", "All-Purpose Cleaner"],
    ["multi-purpose cleaner", "multi-surface cleaner"],
  ])("type %s ✓ %s", (e, g) => expect(productTypeMatch(e, g)).toBe(true));

  it.each([
    ["toilet bowl cleaner", "bleach"],
    ["dish soap", "hand soap"],
    ["multi-purpose cleaner", "toilet bowl cleaner"],
  ])("type %s ✗ %s", (e, g) => expect(productTypeMatch(e, g)).toBe(false));

  it("mix warnings are fuzzy", () => {
    expect(
      phraseFound("never use with chlorine bleach", [
        "Never use with Chlorine Bleach or any other chemical product.",
      ]),
    ).toBe(true);
    expect(phraseFound("never use with chlorine bleach", ["Do not use with chlorine bleach"])).toBe(
      true,
    );
    expect(
      phraseFound("do not mix with other chemicals", ["Do not mix with other chemicals."]),
    ).toBe(true);
    expect(phraseFound("never use with chlorine bleach", ["Keep out of reach of children"])).toBe(
      false,
    );
  });

  it("active ingredients tolerate spacing and carbon-range notes, but not a different quat", () => {
    expect(
      ingredientFound("alkyl dimethyl benzyl ammonium chloride", [
        "Alkyl (C12-16) dimethylbenzyl ammonium chloride",
      ]),
    ).toBe(true);
    expect(
      ingredientFound("dioctyl dimethyl ammonium chloride", ["Didecyl dimethyl ammonium chloride"]),
    ).toBe(false);
  });

  it("pass needs type + signal word + every mix warning", () => {
    const exp = {
      file: "x",
      productType: "dish soap",
      signalWord: "CAUTION",
      mixWarnings: ["do not mix with other chemicals"],
      activeIngredients: [],
    };
    const out = {
      productType: "dish soap",
      top3ProductTypes: ["dish soap", "hand soap", "detergent"],
      signalWord: "CAUTION",
      mixWarnings: ["Do not mix with other chemicals"],
      activeIngredients: [],
      confidence: 0.9,
    };
    expect(scoreSink(exp, out)).toMatchObject({ pass: true, ingTotal: 0 });
    expect(scoreSink(exp, { ...out, signalWord: "WARNING" }).pass).toBe(false);
    expect(scoreSink(exp, { ...out, mixWarnings: [] }).pass).toBe(false);
  });
});
