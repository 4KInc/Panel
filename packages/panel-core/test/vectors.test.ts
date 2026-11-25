/**
 * JSON test vectors for the Kotlin port (shared/panel-vectors/vectors.json): inputs and the outputs
 * this TypeScript produces. Kotlin must produce the same. Synthetic maps only.
 *
 * `pnpm --filter @panel/core vectors` checks the file is current; set WRITE_VECTORS=1 to rewrite it.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyRules,
  expandRecipe,
  fromRawMap,
  recipeMismatch,
  splitGoal,
  stepWords,
  validateCompose,
  validateFill,
  validateRecipes,
  type Fill,
  type PanelMap,
  type Recipe,
  type RuleToggles,
  type Step,
} from "../src";
import { ctl, map } from "./helpers";

const OUT = resolve(__dirname, "../../../shared/panel-vectors/vectors.json");

const heater = map(
  [
    ctl("power", "Power", { group: "power" }),
    ctl("up", "▲", { kind: "arrow_up", group: "temperature" }),
    ctl("down", "▼", { kind: "arrow_down", group: "temperature" }),
    ctl("units", "°C/°F", {
      kind: "toggle",
      group: "temperature",
      holdSeconds: 3,
      holdFunction: "control lock",
    }),
    ctl("timer", "Timer", { group: "time" }),
  ],
  { display: { currentValue: 20, unit: "°C" } },
);
const heaterNoDisplay: PanelMap = { ...heater, display: { currentValue: null, unit: null } };
const washer = map(
  [
    ctl("power", "Power", { group: "power" }),
    ctl("cotton", "Cotton", { group: "cycle" }),
    ctl("strong", "Strong", { group: "cycle" }),
    ctl("drain", "Drain", { group: "cycle" }),
    ctl("rinse", "Extra Rinse", { group: "option", holdSeconds: 3, holdFunction: "control lock" }),
    ctl("go", "Hold to Start", { group: "start", pressMode: "hold" }),
  ],
  {
    recipes: [
      {
        id: "a",
        goal: "x",
        params: [],
        options: [],
        steps: [
          { action: "press", controlId: "power" },
          { action: "press", controlId: "cotton" },
        ],
      },
      {
        id: "b",
        goal: "y",
        params: [],
        options: [],
        steps: [
          { action: "press", controlId: "power" },
          { action: "press", controlId: "strong" },
        ],
      },
    ],
  },
);
const dishwasher = map([
  ctl("cycles", "Cycles", { group: "cycle", options: ["Normal", "Quick", "Heavy"] }),
  ctl("opt_left", "Options", { group: "option", options: ["Heat Dry", "Extended Dry"] }),
  ctl("start", "Start", { group: "start" }),
  ctl("cancel", "Cancel", { group: "cancel" }),
]);
const keypad = map([
  ...["0", "1", "2", "3", "5"].map((d) =>
    ctl(`digit_${d}`, d, { kind: "keypad_digit", group: "keypad" }),
  ),
  ctl("time", "Cook Time", { group: "time" }),
  ctl("level", "Power Level", { group: "mode" }),
  ctl("start", "Start", { group: "start" }),
]);
const dryer = fromRawMap({
  appliance: "test dryer",
  display: null,
  controls: [
    { ...ctl("program", "Program", { kind: "dial", group: "cycle" }), box_2d: [0, 0, 100, 100] },
    {
      ...ctl("p_20", "20", { kind: "dial_position", group: "cycle", dial: "program" }),
      box_2d: [0, 0, 1, 1],
    },
    {
      ...ctl("p_40", "40", { kind: "dial_position", group: "cycle", dial: "program" }),
      box_2d: [0, 0, 1, 1],
    },
    {
      ...ctl("heat", "Heat", { kind: "dial", group: "temperature", options: ["Low", "High"] }),
      box_2d: [0, 0, 1, 1],
    },
    { ...ctl("start", "Start", { group: "start" }), box_2d: [0, 0, 1, 1] },
  ],
});
const panel = map([
  ctl("system", "SYSTEM", { group: "mode", options: ["Heat", "Cool", "Off"] }),
  ctl("fan", "Fan", { group: "mode" }),
  ctl("speed", "Speed", { kind: "slider", options: ["1", "2", "3"] }),
  ctl("rinse", "Rinse options", { group: "option", options: ["Sani Rinse", "High Temp"] }),
]);
const MAPS = { heater, heaterNoDisplay, washer, dishwasher, keypad, dryer, panel } as const;
type MapName = keyof typeof MAPS;

const P = (controlId: string, extra: Partial<Step> = {}): Step => ({
  controlId,
  action: "press",
  ...extra,
});

const rules: { name: string; map: MapName; goal: string; steps: Step[]; toggles?: RuleToggles }[] =
  [
    { name: "R0 unknown id dropped", map: "heater", goal: "warmer", steps: [P("nope"), P("up")] },
    { name: "R1 power first", map: "washer", goal: "wash cotton", steps: [P("cotton"), P("go")] },
    {
      name: "R2 unasked timer dropped",
      map: "heater",
      goal: "set it to 22",
      steps: [P("timer"), P("up")],
    },
    {
      name: "R2 asked timer kept",
      map: "heater",
      goal: "set a timer for 10 minutes",
      steps: [P("timer")],
    },
    {
      name: "R2 unasked cancel dropped",
      map: "dishwasher",
      goal: "run normal",
      steps: [P("cycles"), P("cancel"), P("start")],
    },
    {
      name: "R3 unasked cycle dropped",
      map: "washer",
      goal: "wash cotton",
      steps: [P("power"), P("cotton"), P("drain")],
    },
    {
      name: "R4 press until lit",
      map: "dishwasher",
      goal: "quick wash with heat dry",
      steps: [P("cycles"), P("opt_left"), P("start")],
    },
    {
      name: "R4 dial position",
      map: "dryer",
      goal: "dry 40 minutes on low",
      steps: [
        { controlId: "program", action: "turn_to" },
        { controlId: "heat", action: "turn_to" },
        P("start"),
      ],
    },
    {
      name: "R5 must hold",
      map: "washer",
      goal: "wash cotton",
      steps: [P("power"), P("cotton"), P("go")],
    },
    { name: "R5 hold function", map: "heater", goal: "lock the controls", steps: [P("units")] },
    {
      name: "R5 hold to press",
      map: "heater",
      goal: "switch to fahrenheit",
      steps: [{ controlId: "units", action: "hold", seconds: 3 }],
    },
    { name: "R6 down from display", map: "heater", goal: "set it to 17", steps: [P("up")] },
    { name: "R6 unknown display", map: "heaterNoDisplay", goal: "set it to 17", steps: [P("up")] },
    {
      name: "R6 off",
      map: "heater",
      goal: "set it to 17",
      steps: [P("up")],
      toggles: { R6: false },
    },
    {
      name: "R7 toggle once",
      map: "heater",
      goal: "switch to fahrenheit",
      steps: [P("units", { times: 3 })],
    },
    {
      name: "R7 repeats removed",
      map: "dishwasher",
      goal: "start it",
      steps: [P("start"), P("start")],
    },
    { name: "R7 count from goal", map: "heater", goal: "go up two steps", steps: [P("up")] },
    {
      name: "R0 turn on a button → press",
      map: "panel",
      goal: "fan on",
      steps: [{ controlId: "fan", action: "turn_to" }],
    },
    {
      name: "R0 turn on a slider → slide",
      map: "panel",
      goal: "speed",
      steps: [{ controlId: "speed", action: "turn_to" }],
    },
    {
      name: "R4 slide to position",
      map: "panel",
      goal: "set speed to 3",
      steps: [{ controlId: "speed", action: "slide" }],
    },
    { name: "R4 mode shows", map: "panel", goal: "switch to cool", steps: [P("system")] },
    {
      name: "digits kept",
      map: "keypad",
      goal: "cook for 1 minute",
      steps: [P("time"), P("digit_1"), P("digit_0"), P("digit_0"), P("start")],
    },
  ];

const R = (
  id: string,
  steps: Recipe["steps"],
  params: Recipe["params"] = [],
  options: Recipe["options"] = [],
): Recipe => ({ id, goal: id, params, options, steps });
const expand: { name: string; map: MapName; recipe: Recipe; fill: Fill; goal: string }[] = [
  {
    name: "time from goal",
    map: "keypad",
    recipe: R(
      "cook",
      [
        { action: "press", controlId: "time" },
        { action: "enter_time" },
        { action: "press", controlId: "start" },
      ],
      ["minutes", "seconds"],
    ),
    fill: { recipeId: "cook", minutes: 9 },
    goal: "cook for 1 minute 30 seconds",
  },
  {
    name: "time from fill",
    map: "keypad",
    recipe: R(
      "cook",
      [{ action: "press", controlId: "time" }, { action: "enter_time" }],
      ["minutes", "seconds"],
    ),
    fill: { recipeId: "cook", minutes: 2, seconds: 0 },
    goal: "cook it",
  },
  {
    name: "power level number",
    map: "keypad",
    recipe: R(
      "lvl",
      [
        { action: "press", controlId: "level" },
        { action: "enter_number", param: "power" },
      ],
      ["power"],
    ),
    fill: { recipeId: "lvl", power: 5 },
    goal: "half power",
  },
  {
    name: "set_number from display",
    map: "heater",
    recipe: R(
      "t",
      [{ action: "set_number", param: "temperature", upId: "up", downId: "down" }],
      ["temperature"],
    ),
    fill: { recipeId: "t", temperature: 23 },
    goal: "set to 23",
  },
  {
    name: "set_number press until",
    map: "heaterNoDisplay",
    recipe: R(
      "t",
      [{ action: "set_number", param: "temperature", upId: "up", downId: "down" }],
      ["temperature"],
    ),
    fill: { recipeId: "t" },
    goal: "set it to 23",
  },
  {
    name: "press_until option",
    map: "dishwasher",
    recipe: R(
      "run",
      [
        { action: "press_until", controlId: "cycles", until: "{option}" },
        { action: "press", controlId: "start" },
      ],
      ["option"],
    ),
    fill: { recipeId: "run", option: "heavy" },
    goal: "heavy wash",
  },
  {
    name: "hold seconds",
    map: "heater",
    recipe: R("lock", [{ action: "hold", controlId: "units" }]),
    fill: { recipeId: "lock" },
    goal: "lock",
  },
  {
    name: "dial positions",
    map: "dryer",
    recipe: R(
      "dry",
      [
        { action: "choose", controlId: "program", param: "option" },
        { action: "choose", controlId: "heat", param: "option" },
        { action: "press", controlId: "start" },
      ],
      ["option"],
    ),
    fill: { recipeId: "dry" },
    goal: "40 minutes on high",
  },
  {
    name: "choose via options",
    map: "washer",
    recipe: R(
      "w",
      [
        { action: "press", controlId: "power" },
        { action: "choose", param: "option" },
      ],
      ["option"],
      [
        { label: "Cotton", controlId: "cotton" },
        { label: "Strong", controlId: "strong" },
      ],
    ),
    fill: { recipeId: "w", option: "Strong" },
    goal: "strong wash",
  },
  {
    name: "missing option",
    map: "washer",
    recipe: R(
      "w",
      [{ action: "choose", param: "option" }],
      ["option"],
      [{ label: "Cotton", controlId: "cotton" }],
    ),
    fill: { recipeId: "w" },
    goal: "wash",
  },
];

const fills: { name: string; map: MapName; fill: unknown }[] = [
  { name: "ok", map: "washer", fill: { recipeId: "a" } },
  { name: "none", map: "washer", fill: { recipeId: "none" } },
  { name: "unknown recipe", map: "washer", fill: { recipeId: "zzz" } },
  { name: "unknown key", map: "washer", fill: { recipeId: "a", colour: "red" } },
  { name: "bad number", map: "washer", fill: { recipeId: "a", minutes: "two" } },
  { name: "not an object", map: "washer", fill: "a" },
];
const composes: { name: string; map: MapName; out: unknown }[] = [
  {
    name: "ok",
    map: "keypad",
    out: {
      steps: [
        { controlId: "time", action: "press" },
        { controlId: "digit_2", action: "press", times: 1 },
      ],
    },
  },
  {
    name: "field mix-up",
    map: "keypad",
    out: { steps: [{ controlId: "time", action: "digit_2" }] },
  },
  {
    name: "unknown id",
    map: "keypad",
    out: { steps: [{ controlId: "digit_9", action: "press" }] },
  },
  {
    name: "bad times",
    map: "keypad",
    out: { steps: [{ controlId: "start", action: "press", times: 0 }] },
  },
  { name: "no steps", map: "keypad", out: {} },
];
const recipeSets: { name: string; map: MapName; out: unknown }[] = [
  {
    name: "ok",
    map: "heater",
    out: {
      recipes: [
        R(
          "t",
          [{ action: "set_number", param: "temperature", upId: "up", downId: "down" }],
          ["temperature"],
        ),
      ],
    },
  },
  {
    name: "set_number without arrows",
    map: "heater",
    out: { recipes: [R("t", [{ action: "set_number", param: "temperature" }], ["temperature"])] },
  },
  {
    name: "press without control",
    map: "heater",
    out: { recipes: [R("p", [{ action: "press" }])] },
  },
];
const mismatches: { name: string; map: MapName; goal: string; steps: Step[] }[] = [
  { name: "match", map: "washer", goal: "wash cotton", steps: [P("power"), P("cotton")] },
  { name: "wrong cycle", map: "washer", goal: "wash on strong", steps: [P("power"), P("cotton")] },
  {
    name: "option not reached",
    map: "dishwasher",
    goal: "normal wash with heat dry",
    steps: [{ controlId: "cycles", action: "press_until", until: "Normal" }],
  },
  {
    name: "wrong option",
    map: "dishwasher",
    goal: "quick wash",
    steps: [{ controlId: "cycles", action: "press_until", until: "Normal" }],
  },
];
const words: { name: string; map: MapName; step: Step }[] = [
  { name: "press", map: "heater", step: P("up") },
  { name: "press times", map: "heater", step: P("up", { times: 3 }) },
  { name: "hold seconds", map: "heater", step: { controlId: "units", action: "hold", seconds: 3 } },
  {
    name: "hold until starts",
    map: "washer",
    step: { controlId: "go", action: "hold", seconds: null },
  },
  {
    name: "press until lit",
    map: "dishwasher",
    step: { controlId: "cycles", action: "press_until", until: "Quick" },
  },
  {
    name: "press until display",
    map: "heater",
    step: { controlId: "up", action: "press_until", until: "23", altId: "down" },
  },
  { name: "slide", map: "panel", step: { controlId: "speed", action: "slide", until: "2" } },
  {
    name: "mode shows",
    map: "panel",
    step: { controlId: "system", action: "press_until", until: "Heat" },
  },
  {
    name: "turn to position",
    map: "dryer",
    step: { controlId: "program", action: "turn_to", until: "40" },
  },
];

function build() {
  return {
    _about:
      "Panel core test vectors (generated by packages/panel-core/test/vectors.test.ts; synthetic maps only). For each case, the Kotlin port must return `expected` for the given inputs.",
    maps: MAPS,
    applyRules: rules.map((c) => ({
      ...c,
      expected: applyRules(MAPS[c.map], c.goal, c.steps, c.toggles),
    })),
    expandRecipe: expand.map((c) => ({
      ...c,
      expected: expandRecipe(MAPS[c.map], c.recipe, c.fill, c.goal),
    })),
    validateFill: fills.map((c) => ({ ...c, expected: validateFill(MAPS[c.map], c.fill) })),
    validateCompose: composes.map((c) => ({ ...c, expected: validateCompose(MAPS[c.map], c.out) })),
    validateRecipes: recipeSets.map((c) => ({
      ...c,
      expected: validateRecipes(MAPS[c.map], c.out),
    })),
    recipeMismatch: mismatches.map((c) => ({
      ...c,
      expected: recipeMismatch(MAPS[c.map], c.goal, c.steps),
    })),
    splitGoal: [
      "open the menu, then go back",
      "open the menu and then go back",
      "start a quick wash; after that add a rinse",
      "open the menu, go back",
      "switch to heat and set it to 68",
      "cook for 2 minutes, at half power",
      "press a, then press b, then press c, then press d",
    ].map((goal) => ({ goal, expected: splitGoal(goal) })),
    stepWords: words.map((c) => ({ ...c, expected: stepWords(MAPS[c.map], c.step) })),
  };
}

describe("Kotlin test vectors", () => {
  it("shared/panel-vectors/vectors.json is current", () => {
    const text = `${JSON.stringify(build(), null, 2)}\n`;
    if (process.env["WRITE_VECTORS"] === "1" || !existsSync(OUT)) {
      mkdirSync(dirname(OUT), { recursive: true });
      writeFileSync(OUT, text);
    }
    expect(readFileSync(OUT, "utf8")).toBe(text);
  });
});
