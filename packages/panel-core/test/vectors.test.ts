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
  applyCorrections,
  keyCorrections,
  labelKey,
  asksHold,
  holdChoices,
  holdPatch,
  mergeRecipeParts,
  RECIPE_PARTS,
  tasksForPart,
  matchCorrections,
  chooseAnswer,
  applyRules,
  comboPick,
  mergeMissing,
  missingPrompt,
  needsSecondPass,
  comboRecipes,
  expandRecipe,
  fixComposedNumbers,
  fromRawMap,
  powerFromGoal,
  missingFunction,
  missingByLearned,
  namedFunction,
  noSubstitute,
  spotCrop,
  addSpotControl,
  timePickProblem,
  timelessCompose,
  recipeMismatch,
  splitGoal,
  stepIds,
  stepWords,
  numberTarget,
  stepperFor,
  stepperAnswer,
  steppers,
  namedArrows,
  validateCompose,
  validateFill,
  validateRecipes,
  type Fill,
  type PanelMap,
  type Recipe,
  type RuleToggles,
  type Step,
  convertGoalUnits,
  noteUnits,
  panelClock,
  panelTempUnit,
  panelWeightUnit,
  vagueQuestion,
  withSemantics,
  consensus,
  usualJobsOf,
  semanticsReask,
  checkSemantics,
  learnedMap,
  needsSemantics,
  stepperMatch,
  semanticsPrompt,
  panelMatches,
  usualJob,
  goalUsesVerbOf,
  aliasOption,
  isStartControl,
  enterWhat,
  dialNoun,
  type Control,
  pairHold,
  withPairs,
  rotateBox,
  rotateMap,
  uprightOf,
  uprightFromTextTop,
  pickedTurn,
  goalWantsHold,
  holdOnly,
  shownOption,
  photoStats,
  photoIssue,
  grayFromRgba,
} from "../src";
import { buttonDryer, ctl, map, microwave } from "./helpers";
import { displayFromText, isLatinScript, languageName, nameForModel, spokenWords } from "../src";
import {
  enNew,
  jaWasher,
  RAW_EN_NEW,
  RAW_JA_WASHER,
  RAW_OLD,
  RAW_ZH_HEATER,
  RAW_ZH_MICROWAVE,
  zhHeater,
  zhMicrowave,
  nlDryer,
  nlWasher,
  thermostat,
  iconOven,
  arrowFryer,
  thermostatNav,
  RAW_THERMOSTAT_NAV,
  nlDishwasher,
  RAW_NL_DISHWASHER,
  RAW_ICON_OVEN,
  RAW_ARROW_FRYER,
  RAW_NL_DRYER,
  RAW_NL_WASHER,
  RAW_THERMOSTAT,
  RAW_NL_WASHER_LOCK,
  RAW_US_DISHWASHER_CANCEL,
  RAW_US_FRIDGE_DISPENSER,
  usDishwasherCancel,
  nlWasherLock,
} from "./printed-fixtures";
import { QUALITY_IMAGES } from "./quality-fixtures";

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
  ctl("opt_right", "Options", { group: "option", options: ["Sani Rinse", "High Temp"] }),
  ctl("start", "Start", { group: "start" }),
  ctl("cancel", "Cancel", { group: "cancel" }),
  ctl("clean", "Clean", { group: "other", statusLight: true }),
]);
/** A fridge with icon buttons; the owner doesn't know what holding the speaker does. */
const fridge = map([
  ctl("sound", "Sound", {
    group: "volume",
    function: "turn alert sounds on or off",
    holdSeconds: 3,
    holdUnknown: true,
  }),
  ctl("fridge", "Fridge", {
    group: "temperature",
    function: "set the fridge temperature",
    holdSeconds: 3,
    holdFunction: "fast cool",
  }),
  ctl("unit", "°C/°F", {
    kind: "toggle",
    group: "mode",
    function: "switch temperature unit",
    holdSeconds: 3,
    holdFunction: "control lock",
    options: ["°C", "°F"],
  }),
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
const MAPS = {
  heater,
  usDishwasherCancel,
  heaterNoDisplay,
  washer,
  dishwasher,
  keypad,
  dryer,
  panel,
  microwave,
  fridge,
  buttonDryer,
  // The same dryer with what a Scan writes: its word for programs, requests that only say the
  // kind of job, and everyday words for its dial positions (model-written, never a fixed list).
  buttonDryerWorded: <PanelMap>{
    ...buttonDryer,
    programWord: "cycle",
    genericGoals: ["dry my clothes", "dry a load", "do the laundry"],
    controls: buttonDryer.controls.map((c) =>
      c.id === "cycle_dial"
        ? {
            ...c,
            optionAliases: [
              { option: "Cottons", aliases: ["towels", "sheets", "jeans"] },
              { option: "Delicates", aliases: ["silk", "wool", "gentle"] },
            ],
          }
        : c,
    ),
  },
  // 5g: the same dryer after a person confirmed its Level button in the confirm step.
  buttonDryerLevelConfirmed: {
    ...buttonDryer,
    controls: buttonDryer.controls.map((c) => (c.id === "level" ? { ...c, confirmed: true } : c)),
  },
} as const;
type MapName = keyof typeof MAPS;

const P = (controlId: string, extra: Partial<Step> = {}): Step => ({
  controlId,
  action: "press",
  ...extra,
});

const rules: { name: string; map: MapName; goal: string; steps: Step[]; toggles?: RuleToggles }[] =
  [
    { name: "R0 unknown id dropped", map: "heater", goal: "warmer", steps: [P("nope"), P("up")] },
    {
      name: "R4 an unasked hold still gets the named option",
      map: "usDishwasherCancel",
      goal: "heavy wash",
      steps: [{ controlId: "cycle_select", action: "hold" }, P("start")],
    },
    { name: "R1 power first", map: "washer", goal: "wash cotton", steps: [P("cotton"), P("go")] },
    {
      name: "R2 unasked timer dropped",
      map: "heater",
      goal: "set it to 22",
      steps: [P("timer"), P("up")],
    },
    {
      name: "R2 clock-style time keeps Cook Time",
      map: "microwave",
      goal: "heat for 1:30",
      steps: [P("cook_time"), P("digit_1"), P("digit_3"), P("digit_0"), P("start_pause")],
    },
    {
      name: "R2 clock-style time, no time word, still drops an unasked timer button",
      map: "microwave",
      goal: "make popcorn",
      steps: [P("cook_time"), P("start_pause")],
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
      name: "R4 high temp on the right options button",
      map: "dishwasher",
      goal: "run a heavy wash with high temp",
      steps: [P("cycles"), P("opt_right"), P("start")],
    },
    {
      name: "R4 never a press count on a lit-option button",
      map: "dishwasher",
      goal: "pick a wash cycle and start",
      steps: [P("cycles", { times: 3 }), P("start")],
    },
    {
      name: "R8 Start added for a run goal",
      map: "dishwasher",
      goal: "run a heavy wash with high temp",
      steps: [P("cycles"), P("opt_right")],
    },
    {
      name: "R0 status light never pressed",
      map: "dishwasher",
      goal: "run a quick wash and make sure it's clean",
      steps: [P("cycles"), P("clean"), P("start")],
    },
    {
      name: "R5 hold unknown: never held, pressed when named",
      map: "fridge",
      goal: "turn the sound off",
      steps: [{ controlId: "sound", action: "hold", seconds: 3 }],
    },
    {
      name: "R2 hold unknown: dropped when not named",
      map: "fridge",
      goal: "turn on fast cool",
      steps: [{ controlId: "fridge", action: "hold", seconds: 3 }, P("sound")],
    },
    {
      name: "R5 fast cool is a hold",
      map: "fridge",
      goal: "turn on fast cool",
      steps: [P("fridge")],
    },
    {
      name: "R7 presses from the time per press (1:30 with +30 Sec)",
      map: "microwave",
      goal: "cook for 1 minute 30 seconds",
      steps: [P("add_30")],
    },
    {
      name: "R7 press until the time shows (45 s with +30 Sec)",
      map: "microwave",
      goal: "cook for 45 seconds",
      steps: [P("add_30")],
    },
    {
      name: "R7 add-time button named: its presses set the time",
      map: "microwave",
      goal: "cook for 2 minutes using add 30 seconds",
      steps: [P("cook_time"), P("digit_2"), P("add_30"), P("start_pause")],
    },
    {
      name: "R7 count wins for an add-time button",
      map: "microwave",
      goal: "add 30 seconds three times",
      steps: [P("add_30")],
    },
    {
      name: "R4 dial position from a word only one position has",
      map: "buttonDryer",
      goal: "dry delicates on low",
      steps: [{ controlId: "cycle_dial", action: "turn_to", until: "Delicate" }],
    },
    {
      name: "R8 Start added for the appliance's verb",
      map: "buttonDryer",
      goal: "timed dry for 40 minutes on low heat",
      steps: [
        P("power"),
        { controlId: "temp", action: "press_until", until: "Low" },
        P("time_dry"),
      ],
    },
    {
      name: "R8 cycle dial not set on a run: ask with choices",
      map: "buttonDryer",
      goal: "timed dry for 40 minutes on low heat",
      steps: [
        P("power"),
        { controlId: "temp", action: "press_until", until: "Low" },
        P("time_dry"),
        P("start"),
      ],
    },
    {
      name: "R8 cycle dial from a fabric word, right after Power",
      map: "buttonDryerWorded",
      goal: "timed dry towels for 40 min on low",
      steps: [
        P("power"),
        { controlId: "temp", action: "press_until", until: "Low" },
        P("time_dry"),
        P("start"),
      ],
    },
    {
      name: "R8 cycle dial moved to right after Power",
      map: "buttonDryer",
      goal: "dry delicates",
      steps: [
        { controlId: "cycle_dial", action: "turn_to", until: "Delicates" },
        P("power"),
        P("start"),
      ],
    },
    {
      name: "R4 the same dial twice with no position: one question",
      map: "buttonDryer",
      goal: "dry my clothes",
      steps: [
        { controlId: "cycle_dial", action: "turn_to" },
        { controlId: "cycle_dial", action: "turn_to", until: "Cycle" },
        P("start"),
      ],
    },
    {
      name: "R4 dial with no position: ask",
      map: "buttonDryer",
      goal: "timed dry for 40 minutes on low heat",
      steps: [{ controlId: "cycle_dial", action: "turn_to", until: "Cycle" }],
    },
    {
      name: "R2 unasked setting button dropped",
      map: "buttonDryer",
      goal: "dry on low heat",
      steps: [P("level"), P("temp"), P("start")],
    },
    {
      name: "R2 required setting kept (control confirmed)",
      map: "buttonDryerLevelConfirmed",
      goal: "dry on low heat",
      steps: [P("level", { required: true }), P("temp")],
    },
    {
      name: "live dryer: timed dry for 40 minutes on low heat",
      map: "buttonDryer",
      goal: "timed dry for 40 minutes on low heat",
      steps: [
        P("power"),
        { controlId: "cycle_dial", action: "turn_to", until: "Cycle" },
        { controlId: "level", action: "press_until", until: "Dry" },
        { controlId: "temp", action: "press_until", until: "Low" },
        P("time_dry"),
        P("start"),
      ],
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
      name: "R2 keeps a timed control whose hold job is asked (lock → Set Clock)",
      map: "microwave",
      goal: "lock the controls",
      steps: [P("set_clock")],
    },
    {
      name: "R5 printed hold wins even when the goal names the button",
      map: "microwave",
      goal: "turn the display off",
      steps: [P("display")],
    },
    {
      name: "R5 second printed name not asked → press",
      map: "microwave",
      goal: "set the clock",
      steps: [P("set_clock")],
    },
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
const MW = (id: string): Recipe => microwave.recipes.find((r) => r.id === id) as Recipe;
const expand: { name: string; map: MapName; recipe: Recipe; fill: Fill; goal: string }[] = [
  {
    name: "press_until {temperature} with no temperature: missing, never a placeholder",
    map: "fridge",
    recipe: R(
      "set",
      [{ action: "press_until", controlId: "fridge", until: "{temperature}" }],
      ["temperature"],
    ),
    fill: { recipeId: "set" },
    goal: "fast cool",
  },
  {
    name: "press_until {temperature} filled from the goal",
    map: "fridge",
    recipe: R(
      "set",
      [{ action: "press_until", controlId: "fridge", until: "{temperature}" }],
      ["temperature"],
    ),
    fill: { recipeId: "set", temperature: 37 },
    goal: "set the fridge to 37",
  },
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
    name: "half power from the goal",
    map: "microwave",
    recipe: MW("cook_with_power"),
    fill: { recipeId: "cook_with_power", minutes: 2 },
    goal: "heat at half power for 2 minutes",
  },
  {
    name: "no time given → enter step",
    map: "microwave",
    recipe: MW("defrost_timed"),
    fill: { recipeId: "defrost_timed" },
    goal: "defrost chicken",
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

const fills: { name: string; map: MapName; fill: unknown; goal?: string }[] = [
  { name: "ok", map: "washer", fill: { recipeId: "a" } },
  {
    name: "invented time",
    map: "microwave",
    fill: { recipeId: "defrost_timed", minutes: 1, seconds: 23 },
    goal: "defrost chicken",
  },
  {
    name: "time from the goal",
    map: "microwave",
    fill: { recipeId: "cook_timed", minutes: 1, seconds: 30 },
    goal: "cook for 1:30",
  },
  {
    name: "half power is 5",
    map: "microwave",
    fill: { recipeId: "cook_with_power", minutes: 2, power: 5 },
    goal: "heat at half power for 2 minutes",
  },
  {
    name: "number for a parameter the recipe never reads",
    map: "microwave",
    fill: { recipeId: "quick_30", temperature: 1 },
    goal: "cook for 30 seconds",
  },
  {
    name: "stray text field dropped",
    map: "dishwasher",
    fill: { recipeId: "none", option: "Quick", option_heat_dry: "Heat Dry" },
    goal: "run a quick wash with heat dry",
  },
  {
    name: "stray number field rejected",
    map: "dishwasher",
    fill: { recipeId: "none", "temperature умеренная": 45 },
    goal: "run hot",
  },
  {
    name: "zeros are blanks",
    map: "microwave",
    fill: { recipeId: "quick_30", minutes: 0, seconds: 0, power: 0, temperature: 0, count: 0 },
    goal: "cook for 30 seconds",
  },
  {
    name: "invented power",
    map: "microwave",
    fill: { recipeId: "cook_with_power", power: 7 },
    goal: "heat at half power",
  },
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
  {
    name: "a code the goal gives, never typed (a lock hold for a code)",
    map: "keypad",
    goal: "enter the code 1230",
    steps: [P("level")],
  },
  {
    name: "a code the goal gives, typed on the keypad",
    map: "keypad",
    goal: "enter the code 1230",
    steps: [P("digit_1"), P("digit_2"), P("digit_3"), P("digit_0")],
  },
  {
    name: "a number with a unit is not a code",
    map: "keypad",
    goal: "cook at 1500 watts",
    steps: [P("level")],
  },
  {
    name: "named control left out (mute task for the display)",
    map: "microwave",
    goal: "turn the display off",
    steps: [P("mute")],
  },
  {
    name: "number-taking button named in part",
    map: "microwave",
    goal: "heat at half power for 2 minutes",
    steps: [P("cook_time"), P("digit_2"), P("power_level"), P("digit_5"), P("start_pause")],
  },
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
    name: "enter on the number pad",
    map: "microwave",
    step: { controlId: "digit_1", action: "enter", until: "the weight or time" },
  },
  {
    name: "turn to position",
    map: "dryer",
    step: { controlId: "program", action: "turn_to", until: "40" },
  },
];

const composedNumbers: { name: string; map: MapName; goal: string; steps: Step[] }[] = [
  {
    name: "made-up digits → enter step",
    map: "microwave",
    goal: "defrost chicken",
    steps: [P("defrost"), P("digit_1"), P("digit_2"), P("digit_3"), P("start_pause")],
  },
  {
    name: "goal time and power typed in",
    map: "microwave",
    goal: "heat at half power for 2 minutes",
    steps: [P("cook_time"), P("power_level"), P("start_pause")],
  },
  {
    name: "goal digits kept",
    map: "microwave",
    goal: "cook for 1 minute 30 seconds",
    steps: [P("cook_time"), P("digit_1"), P("digit_3"), P("digit_0"), P("start_pause")],
  },
  {
    name: "enter step → the goal's one number",
    map: "microwave",
    goal: "enter the code 1234",
    steps: [P("digit_1", { action: "enter" }), P("start_pause")],
  },
  {
    name: "enter step after a power button: left to the power rule",
    map: "microwave",
    goal: "heat it at power 7",
    steps: [P("power_level"), P("digit_1", { action: "enter" }), P("start_pause")],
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
    validateFill: fills.map((c) => ({ ...c, expected: validateFill(MAPS[c.map], c.fill, c.goal) })),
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
    fixComposedNumbers: composedNumbers.map((c) => ({
      ...c,
      expected: fixComposedNumbers(MAPS[c.map], c.goal, c.steps),
    })),
    comboRecipes: (Object.keys(MAPS) as MapName[]).map((m) => ({
      map: m,
      expected: comboRecipes(MAPS[m]),
    })),
    comboExpand: (
      [
        ["run a quick wash with heat dry", "Quick"],
        ["run a heavy wash with high temp", "High Temp"],
        ["run a normal wash with heat dry", "Heat Dry"],
      ] as const
    ).flatMap(([goal, option]) =>
      comboRecipes(dishwasher).map((recipe) => ({
        map: "dishwasher",
        recipe,
        fill: { recipeId: recipe.id, option },
        goal,
        expected: expandRecipe(dishwasher, recipe, { recipeId: recipe.id, option }, goal),
      })),
    ),
    // Any appliance, any language: printed text, meaning and icon; both names on screen, the
    // English and where to look when read aloud; display text in any script (R6).
    printed: (() => {
      const maps = {
        zhMicrowave,
        jaWasher,
        enNew,
        zhHeater,
        nlDryer,
        nlWasher,
        thermostat,
        iconOven,
        arrowFryer,
        thermostatNav,
        nlDishwasher,
      };
      const st = (controlId: string, action: Step["action"] = "press", until?: string): Step =>
        until === undefined ? { controlId, action } : { controlId, action, until };
      const words: { map: keyof typeof maps; step: Step }[] = [
        { map: "zhMicrowave", step: st("heat") },
        { map: "zhMicrowave", step: st("digit_3") },
        { map: "zhMicrowave", step: st("power", "press_until", "Medium") },
        { map: "zhMicrowave", step: st("add30", "press", undefined) },
        { map: "jaWasher", step: st("course", "press_until", "Quick") },
        { map: "jaWasher", step: st("start", "hold") },
        { map: "enNew", step: st("auftauen") },
        { map: "enNew", step: st("cycles", "press_until", "Quick") },
        { map: "enNew", step: st("fastcool") },
        { map: "nlDryer", step: st("program", "turn_to", "Extra Fast 40'") },
        { map: "nlDryer", step: st("start") },
        { map: "nlWasher", step: st("temp", "press_until", "30°C") },
        { map: "thermostat", step: st("dial", "press_until", "20°C") },
        { map: "thermostat", step: st("dial") },
        { map: "iconOven", step: st("ring", "press_until", "10:00") },
        { map: "iconOven", step: st("timer") },
      ];
      const spokenAnswer = {
        steps: [st("heat"), st("digit_1"), st("start")],
        words: [
          "Press 加热 (Heat)",
          "Press 1",
          "Press 开始 (Start)",
          "Check the display before pressing Start.",
        ],
      };
      return {
        maps,
        fromRaw: [
          RAW_ZH_MICROWAVE,
          RAW_JA_WASHER,
          RAW_EN_NEW,
          RAW_OLD,
          RAW_ZH_HEATER,
          RAW_NL_DRYER,
          RAW_NL_WASHER,
          RAW_THERMOSTAT,
          RAW_ICON_OVEN,
          RAW_ARROW_FRYER,
          RAW_THERMOSTAT_NAV,
          RAW_NL_DISHWASHER,
        ].map((raw) => ({
          raw,
          expected: fromRawMap(raw),
        })),
        words: words.map((w) => ({
          ...w,
          screen: stepWords(maps[w.map], w.step),
          speech: stepWords(maps[w.map], w.step, "speech"),
        })),
        spoken: {
          map: "zhMicrowave",
          answer: spokenAnswer,
          expected: spokenWords(zhMicrowave, spokenAnswer),
        },
        display: ["２２℃", "温度 18度", "35分", "１：３０", "解凍", "70 °F", "", null].map(
          (text) => ({
            text,
            expected: displayFromText(text),
          }),
        ),
        // Every rules case goes in this one list (the Kotlin port reads "rules").
        rules: [
          { map: "zhHeater", goal: "set it to 25", steps: [st("up")] },
          { map: "zhHeater", goal: "set it to 20", steps: [st("up")] },
          { map: "nlWasher", goal: "quick wash at 30 degrees", steps: [st("start")] },
          { map: "nlWasher", goal: "wash at 40", steps: [st("start")] },
          { map: "thermostat", goal: "set it to 20 degrees", steps: [st("dial"), st("right")] },
          { map: "thermostat", goal: "select the right option", steps: [st("right")] },
          {
            map: "nlDryer",
            goal: "the 40 minute dry",
            steps: [st("program", "turn_to"), st("start")],
          },
          {
            map: "nlDryer",
            goal: "a 20 minute dry",
            steps: [st("program", "turn_to"), st("start")],
          },
          { map: "thermostat", goal: "set it to 20 degrees", steps: [] },
          { map: "thermostat", goal: "set it to 20 degrees", steps: [st("dial", "turn_to", "20")] },
          // The Pixel's thermostat read: its answer (a mode recipe) turned the dial with no target.
          {
            map: "thermostatNav",
            goal: "set it to 20 degrees",
            steps: [st("right"), st("dial"), st("dial")],
          },
          { map: "thermostatNav", goal: "set it to 20 degrees", steps: [] },
          // Programme before options before Start; a wash on a dishwasher gets Start.
          {
            map: "nlDishwasher",
            goal: "quick wash with extra dry",
            steps: [st("power"), st("dry"), st("quick"), st("start")],
          },
          {
            map: "nlDishwasher",
            goal: "quick wash with extra dry",
            steps: [st("power"), st("quick"), st("dry")],
          },
          { map: "nlDishwasher", goal: "turn on extra dry", steps: [st("dry")] },
          { map: "iconOven", goal: "set a 10 minute timer", steps: [st("power"), st("timer")] },
          {
            map: "iconOven",
            goal: "set a 10 minute timer",
            steps: [st("timer"), st("ring", "turn_to", "10")],
          },
          { map: "iconOven", goal: "bake at 180 degrees", steps: [st("temp"), st("start")] },
          { map: "iconOven", goal: "set the weight to 500 grams", steps: [st("weight")] },
          {
            map: "iconOven",
            goal: "the quick 15 min programme",
            steps: [st("program", "turn_to", "Quick 15 min"), st("start")],
          },
          { map: "arrowFryer", goal: "cook for 15 minutes", steps: [st("go")] },
          {
            map: "iconOven",
            goal: "the 15 minute programme",
            steps: [st("program", "turn_to"), st("start")],
          },
          {
            map: "iconOven",
            goal: "a 20 minute programme",
            steps: [st("program", "turn_to"), st("start")],
          },
          {
            map: "arrowFryer",
            goal: "cook for 15 minutes at 180 degrees",
            steps: [st("t_up"), st("go")],
          },
        ].map((r) => ({
          ...r,
          expected: applyRules(maps[r.map as keyof typeof maps], r.goal, r.steps),
        })),
        names: (["zhMicrowave", "enNew"] as const).flatMap((m) =>
          maps[m].controls.map((c) => ({ map: m, id: c.id, expected: nameForModel(c) })),
        ),
        languages: ["zh", "japanese", "Chinese (Simplified)", "", "Korean"].map((l) => ({
          language: l,
          expected: languageName(l || undefined),
        })),
        latin: ["Start Pause", "加热", "スタート", "°C/°F", "Auftauen"].map((text) => ({
          text,
          expected: isLatinScript(text),
        })),
      };
    })(),
    comboPick: [
      "run a quick wash with heat dry",
      "run a quick cycle with heat dry",
      "run a heavy cycle with high temp",
      "run a quick cycle",
      "turn on heat dry",
      "quick cycle with heat dry and sani rinse",
      "quick or heavy cycle with heat dry",
    ].map((goal) => ({ map: "dishwasher", goal, expected: comboPick(dishwasher, goal) })),
    chooseAnswer: (["Cottons", "Towels"] as const).map((choice) => {
      const answer = {
        mode: "fallback" as const,
        recipeId: null,
        fill: null,
        missing: [],
        mismatch: null,
        rawSteps: [],
        steps: [P("power"), P("time_dry"), P("start")],
        noAnswer: null,
        questions: [
          {
            text: "Which cycle should the dial be on?",
            controlId: "cycle_dial",
            choices: ["Normal", "Cottons", "Delicates", "Speed Dry"],
          },
        ],
        words: [],
        fired: [],
        reasks: 0,
      };
      const out = chooseAnswer(buttonDryer, answer, 0, choice);
      return {
        map: "buttonDryer",
        steps: answer.steps,
        questions: answer.questions,
        choice,
        expected: { steps: out.steps, questions: out.questions ?? [], words: out.words },
      };
    }),
    splitIds: (
      [
        [{ label: "Heat Dry" }, { label: "High Temp" }],
        [{ label: "Start" }, { label: "Heat Dry" }],
        [{}, {}],
      ] as const
    ).map((parts) => {
      const m = map([
        ctl("start", "Start"),
        ctl("opts", "Options", { box: { x: 0, y: 0, w: 0.2, h: 0.1 } }),
      ]);
      return {
        map: m,
        split: { opts: parts },
        expected: applyCorrections(m, { split: { opts: [...parts] } }).controls.map((c) => c.id),
      };
    }),
    // 5e: which controls get "What does holding X do?", the printed choices, and the saved patch.
    holdQuestions: (() => {
      const icons = map([
        ctl("sound", "[speaker icon]", { isIconOnly: true, pressMode: "hold", holdSeconds: 3 }),
        ctl("fridge", "[fridge icon]", { isIconOnly: true }),
        ctl("unit", "°C/°F", { kind: "toggle", pressMode: "hold", holdSeconds: 3 }),
        ctl("clock", "Set Clock", { holdSeconds: 3, holdFunction: "lock control panel" }),
        ctl("dial", "Cycle", { kind: "dial", holdSeconds: 3 }),
        ctl("mute", "Mute", { holdSeconds: 3, holdUnknown: true }),
        ctl("done", "Freezer", {
          holdSeconds: 3,
          holdFunction: "fast freeze",
          confirmed: true,
        }),
      ]);
      const plain = map([ctl("a", "[star icon]", { isIconOnly: true }), ctl("b", "Start")]);
      return {
        cases: [
          { name: "fridge strip", map: icons },
          { name: "no printed hold text", map: plain },
        ].map((c) => ({
          ...c,
          expected: c.map.controls
            .filter((x) => asksHold(c.map, x))
            .map((x) => ({ id: x.id, choices: holdChoices(c.map, x) })),
        })),
        patches: ["fast cool", "  ", null].map((answer) => ({
          answer,
          expected: holdPatch(answer),
        })),
      };
    })(),
    // 5g: R2 drops an unasked setting (Power Level) and its "Enter …" step, even from a recipe,
    // unless the recipe marks it required and a person confirmed that control.
    unaskedSettings: (() => {
      const m = map([
        ctl("cook_time", "Cook Time", { group: "time" }),
        ctl("power_level", "Power Level", { group: "option" }),
        ctl("digit_1", "1", { kind: "keypad_digit", group: "keypad" }),
        ctl("start", "Start Pause", { group: "start" }),
      ]);
      const steps: Step[] = [
        { controlId: "cook_time", action: "press" },
        { controlId: "digit_1", action: "enter", until: "the cook time" },
        { controlId: "power_level", action: "press" },
        { controlId: "digit_1", action: "enter", until: "the power level" },
        { controlId: "start", action: "press" },
      ];
      const req: Step[] = [
        { controlId: "power_level", action: "press", required: true },
        { controlId: "start", action: "press" },
      ];
      const conf = { ...m, controls: m.controls.map((c) => ({ ...c, confirmed: true })) };
      return [
        { name: "cook 1:30, fresh read", map: m, goal: "cook for 1 minute 30 seconds", steps },
        { name: "half power keeps it", map: m, goal: "heat at half power for 2 minutes", steps },
        { name: "required, unconfirmed", map: m, goal: "start it", steps: req },
        { name: "required, confirmed", map: conf, goal: "start it", steps: req },
      ].map((c) => ({ ...c, expected: applyRules(c.map, c.goal, c.steps).steps }));
    })(),
    // 5f: recipes written in 3 parallel parts; the owner's tasks dealt across them; the merge.
    recipeParts: (() => {
      const tasks = ["reheat coffee", "defrost bread", "popcorn", "clock", "soften butter"];
      const m = map([ctl("start", "Start", { group: "start" }), ctl("stop", "Stop")]);
      const r = (id: string, goal: string) => ({
        id,
        goal,
        params: [],
        options: [],
        steps: [{ action: "press" as const, controlId: "start" }],
      });
      const parts = [
        [r("start_it", "start it"), r("stop_it", "stop it")],
        [r("start_it", "start it again"), r("go", "Start  It")],
        [r("pause", "pause it")],
      ];
      return {
        parts: RECIPE_PARTS.map((p) => ({ id: p.id, tasks: tasksForPart(tasks, p) })),
        tasks,
        merge: { map: m, parts, expected: mergeRecipeParts(m, parts).recipes.map((x) => x.id) },
      };
    })(),
    // Scan completeness: which maps get a second look, its prompt, and what a second look adds.
    secondPass: [nlDryer, nlWasher, thermostat, iconOven, arrowFryer].map((m) => ({
      map: m,
      needs: needsSecondPass(m),
      prompt: missingPrompt(m),
    })),
    secondPassMerge: (() => {
      const extra = {
        appliance: "air fryer",
        display: null,
        controls: [
          // On top of a known arrow: dropped.
          { ...RAW_ARROW_FRYER.controls[0], id: "dup", box_2d: [100, 100, 200, 200] },
          // New presets, one with an id already used.
          {
            ...RAW_ARROW_FRYER.controls[4],
            id: "keep_warm",
            meaning: "keep warm",
            group: "cycle",
            box_2d: [500, 100, 600, 200],
          },
          {
            ...RAW_ARROW_FRYER.controls[4],
            id: "go",
            meaning: "fries",
            group: "cycle",
            box_2d: [500, 300, 600, 400],
          },
        ],
      };
      const spread = fromRawMap({
        ...RAW_ARROW_FRYER,
        controls: RAW_ARROW_FRYER.controls.map((c, i) => ({
          ...c,
          box_2d: [100, 100 + i * 150, 200, 200 + i * 150],
        })),
      });
      const r = mergeMissing(spread, fromRawMap(extra as typeof RAW_ARROW_FRYER));
      return [
        { map: spread, extra, expected: { added: r.added, ids: r.map.controls.map((c) => c.id) } },
      ];
    })(),
    labelKey: ["START Resume", "Start/Resume", "Add 30 Sec", "°C/°F", "[bulb icon]"].map(
      (label) => ({ label, expected: labelKey(label) }),
    ),
    corrections: (() => {
      const box = (x: number) => ({ box: { x, y: 0.1, w: 0.1, h: 0.1 } });
      const first = map([
        ctl("sound_button", "Sound", box(0.1)),
        ctl("opts", "Options", box(0.5)),
        ctl("opts_b", "Options", box(0.7)),
        ctl("clean_light", "Clean", box(0.8)),
      ]);
      const saved = keyCorrections(first, {
        rename: {
          sound_button: { holdUnknown: true },
          opts_b: { label: "Sani Rinse / High Temp" },
        },
        split: { opts: [{ label: "Heat Dry" }, { label: "Extended Dry" }] },
        remove: ["clean_light"],
      });
      const reads = {
        sameLabelsNewIds: map([
          ctl("b1", "SOUND", box(0.1)),
          ctl("b2", "Options", box(0.5)),
          ctl("b3", "Options", box(0.7)),
          ctl("b4", "Clean", box(0.8)),
        ]),
        splitAlreadyApart: map([
          ctl("b1", "Sound", box(0.1)),
          ctl("hd", "Heat Dry", box(0.45)),
          ctl("ed", "Extended Dry", box(0.55)),
          ctl("b3", "Sani Rinse / High Temp", box(0.7)),
        ]),
        soundMissing: map([ctl("b2", "Options", box(0.5))]),
      };
      return {
        first,
        saved,
        reads: Object.entries(reads).map(([name, m]) => ({
          name,
          map: m,
          expected: matchCorrections(m, saved),
        })),
      };
    })(),
    powerFromGoal: [
      "heat at half power for 2 minutes",
      "cook at power 7",
      "power level 3 for a minute",
      "70% power",
      "full power",
      "cook for 2 minutes",
    ].map((goal) => ({ goal, expected: powerFromGoal(goal) })),
    // Robustness (2e units, 2h vague goals, 2d icon-only names).
    ...(() => {
      const kgMicrowave = {
        ...microwave,
        controls: microwave.controls.map((c) =>
          c.id === "defrost"
            ? { ...c, label: "Defrost kg", function: "defrost by weight in kg" }
            : c,
        ),
      };
      const lbOven = {
        ...microwave,
        display: { currentValue: null, unit: "°F" },
        appliance: "oven",
      };
      const both = map([ctl("units", "°C/°F")]);
      const u = (name: string, m: PanelMap, goal: string) => ({
        name,
        map: m,
        goal,
        tempUnit: panelTempUnit(m),
        weightUnit: panelWeightUnit(m),
        clock: panelClock(m),
        expected: convertGoalUnits(m, goal),
      });
      const icon = (id: string, m: PanelMap) => ({
        map: m,
        step: { controlId: id, action: "press" },
        screen: stepWords(m, { controlId: id, action: "press" }),
        speech: stepWords(m, { controlId: id, action: "press" }, "speech"),
      });
      const oldIcon = map([ctl("fc", "[snowflake icon]", { isIconOnly: true })]);
      return {
        units: [
          u("F goal on a C thermostat", thermostat, "set it to 68 degrees Fahrenheit"),
          u("C goal on a C thermostat", thermostat, "set it to 21°C"),
          u("no unit", thermostat, "set it to 20 degrees"),
          u("12-hour goal on a 24-hour panel", thermostat, "set the clock to 3:30 pm"),
          u("pounds on a kg microwave", kgMicrowave, "defrost 1 pound of chicken"),
          u("C goal on a F oven", lbOven, "bake at 180 °C"),
          u("unit switch only", both, "heat to 68 °F"),
        ],
        noteUnits: [
          {
            steps: [{ controlId: "dial", action: "turn_to", until: "20°C" }],
            notes: [{ shown: "20 °C", asked: "68 °F" }],
          },
          {
            steps: [{ controlId: "go", action: "press" }],
            notes: [{ shown: "0.5 kg", asked: "1 lb" }],
          },
        ].map((c) => ({ ...c, expected: noteUnits(c.steps as Step[], c.notes) })),
        vague: [
          { map: MAPS.buttonDryerWorded, goal: "dry my clothes" },
          { map: MAPS.buttonDryerWorded, goal: "quick dry" },
          { map: MAPS.buttonDryerWorded, goal: "turn it on" },
          { map: MAPS.buttonDryerWorded, goal: "dry for 40 minutes" },
          // No generic requests written yet (an old map): never vague.
          { map: buttonDryer, goal: "dry my clothes" },
          {
            map: {
              ...nlDryer,
              programWord: "program",
              genericGoals: ["dry a load"],
              controls: nlDryer.controls.map((c) =>
                c.id === "program" ? { ...c, offOptions: ["Off"] } : c,
              ),
            },
            goal: "dry a load",
          },
          {
            map: {
              ...map([ctl("go", "Start", { group: "start" })]),
              genericGoals: ["wash my clothes"],
            },
            goal: "wash my clothes",
          },
        ].map((c) => ({ ...c, expected: vagueQuestion(c.map, c.goal) })),
        iconWords: [icon("fastcool", enNew), icon("fc", oldIcon), icon("timer", iconOven)],
        // Printed text that differs only by spacing is not shown twice.
        sameWords: [
          ["Towels/ Sheets", "Towels/Sheets"],
          ["高", "High"],
          ["Extra Snel 40'", "Super Quick 40'"],
          ["Quick  Wash", "quick wash"],
        ].map(([printed = "", option = ""]) => {
          const [first] = nlWasherLock.controls;
          if (!first) throw new Error("fixture");
          const c = { ...first, options: [option], printedOptions: [printed] };
          return { control: c, option, expected: shownOption(c, option) };
        }),
        blankName: [
          {
            raw: {
              ...RAW_NL_WASHER_LOCK,
              controls: [
                {
                  ...RAW_NL_WASHER_LOCK.controls[0],
                  id: "button_unknown",
                  printedText: "",
                  meaning: "",
                  icon: null,
                  isIconOnly: true,
                },
              ],
            },
          },
        ].map((c) => ({
          ...c,
          expected: fromRawMap(c.raw as Parameters<typeof fromRawMap>[0]).controls.map(
            (x) => x.label,
          ),
        })),
        // A separate printed hold job keeps the main job a press (Start / Hold 3 Sec To Cancel).
        // Arrow pairs under one heading (Freezer / Refrigerator ▲▼): names, answers, can't guard.
        steppers: (() => {
          const raws = {
            plain: RAW_US_FRIDGE_DISPENSER,
            fahrenheit: {
              ...RAW_US_FRIDGE_DISPENSER,
              display: { currentValue: null, unit: "°F", text: null },
            },
            oneShown: {
              ...RAW_US_FRIDGE_DISPENSER,
              display: { currentValue: 38, unit: "°F", text: "38°F" },
              controls: RAW_US_FRIDGE_DISPENSER.controls.filter((c) => !c.id.startsWith("freezer")),
            },
          };
          const goals = [
            "set the fridge to 36 degrees",
            "set the refrigerator to 36",
            "set the freezer to 0 degrees",
            "make the freezer colder",
            "make the fridge colder",
            "make the fridge warmer",
            "lock the controls",
            "turn on the dispenser light",
            "fix the refrigerator",
            "make toast",
          ];
          return Object.entries(raws).map(([name, raw]) => {
            const m = fromRawMap(raw);
            const named = namedArrows(m);
            return {
              name,
              raw,
              goals,
              expected: {
                pairs: steppers(m).map((s) => [s.target, s.up?.id ?? null, s.down?.id ?? null]),
                labels: named.controls.map((c) => c.label),
                answers: goals.map((g) => {
                  const steps = stepperAnswer(m, g);
                  return {
                    steps,
                    words: steps ? steps.map((s) => stepWords(named, s)) : null,
                    rings: steps ? steps.flatMap(stepIds) : null,
                    namesTarget: stepperFor(m, g) !== null,
                    number: numberTarget(g),
                  };
                }),
              },
            };
          });
        })(),
        holdJob: [
          "Starts the cycle or hold to cancel",
          "start the wash cycle or cancel if held",
          "Start; cancels when pressed and held",
        ].map((fn) => {
          const raw = {
            ...RAW_US_DISHWASHER_CANCEL,
            controls: RAW_US_DISHWASHER_CANCEL.controls.map((c, i) =>
              i === 0 ? { ...c, function: fn } : c,
            ),
          };
          const s = fromRawMap(raw).controls[0];
          const goals = ["cancel the wash", "light wash", "start the dishwasher"];
          return {
            raw,
            goals,
            expected: {
              pressMode: s?.pressMode,
              holdOnly: s ? holdOnly(s) : null,
              wantsHold: goals.map((g) => (s ? goalWantsHold(g, s) : null)),
            },
          };
        }),
        // Photo quality (2b).
        photoQuality: QUALITY_IMAGES.map((q) => {
          const stats = photoStats(q.gray, q.width, q.height);
          return { ...q, expected: { stats, issue: photoIssue(stats) } };
        }),
        grayFromRgba: [
          {
            rgba: [255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255, 12, 34, 56, 255],
            expected: grayFromRgba([
              255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255, 12, 34, 56, 255,
            ]),
          },
        ],
        cutOff: [true, false, null].map((v) => ({
          raw: { ...RAW_NL_WASHER_LOCK, cutOff: v },
          expected: fromRawMap({ ...RAW_NL_WASHER_LOCK, cutOff: v }).cutOff ?? null,
        })),
        // Rotated photos (2a).
        uprightOf: [90, 180, 270, 0, -90, 360, 95, "90", null].map((v) => ({
          value: v,
          expected: uprightOf(v),
        })),
        pickedTurn: [
          '{"upright":"A"}',
          '```json\n{"upright":"B"}\n```',
          '{"upright":"C"}',
          "x",
        ].map((text) => ({ text, expected: pickedTurn(text) })),
        textTop: ["top", "right", "bottom", "left", "Right ", "sideways", null].map((edge) => ({
          edge,
          expected: uprightFromTextTop(edge),
          raw: { ...RAW_NL_WASHER_LOCK, textTop: edge, upright: 90 },
          fromRaw: fromRawMap({ ...RAW_NL_WASHER_LOCK, textTop: edge, upright: 90 }).upright ?? 0,
        })),
        rotateBox: ([90, 180, 270] as const).flatMap((deg) =>
          [
            { x: 0.1, y: 0.2, w: 0.3, h: 0.1 },
            { x: 0.62, y: 0.48, w: 0.034, h: 0.046 },
          ].map((box) => ({ box, deg, expected: rotateBox(box, deg) })),
        ),
        rotateMap: [90, 270].map((deg) => ({
          raw: { ...RAW_NL_WASHER_LOCK, upright: deg },
          expected: (() => {
            const m = fromRawMap({ ...RAW_NL_WASHER_LOCK, upright: deg });
            return rotateMap(m, m.upright ?? 0);
          })(),
        })),
        // Two-button holds (2c).
        holdPairs: [{ raw: RAW_NL_WASHER_LOCK, expected: fromRawMap(RAW_NL_WASHER_LOCK) }],
        pairHold: ["lock the controls", "child lock", "quick wash", "spin faster"].map((goal) => ({
          map: nlWasherLock,
          goal,
          expected: pairHold(nlWasherLock, goal),
          words: (() => {
            const s = pairHold(nlWasherLock, goal);
            return s
              ? { screen: stepWords(nlWasherLock, s), speech: stepWords(nlWasherLock, s, "speech") }
              : null;
          })(),
        })),
        withPairs: [
          [{ controlId: "ready_in", action: "hold", seconds: 3 }],
          [
            { controlId: "spin", action: "press" },
            { controlId: "ready_in", action: "hold", seconds: 3 },
          ],
          [{ controlId: "spin", action: "press" }],
        ].map((steps) => ({
          map: nlWasherLock,
          steps,
          expected: withPairs(nlWasherLock, steps as Step[]),
        })),
        iconLabels: [RAW_EN_NEW, RAW_ARROW_FRYER, RAW_ICON_OVEN].map((raw) => ({
          raw,
          expected: fromRawMap(raw).controls.map((c) => ({
            id: c.id,
            label: c.label,
            meaning: c.meaning ?? null,
          })),
        })),
      };
    })(),
    // "heat for 1:30" (5i): picks and composed answers that ignore the goal's stated time.
    ...(() => {
      const mw = {
        ...microwave,
        recipes: microwave.recipes.map((r) =>
          r.id === "quick_30" ? { ...r, goal: "cook for 30 seconds" } : r,
        ),
      };
      const START = { possible: true, steps: [{ controlId: "start_pause", action: "press" }] };
      const typed = {
        steps: ["cook_time", "digit_1", "digit_3", "digit_0", "start_pause"].map((controlId) => ({
          controlId,
          action: "press",
        })),
      };
      return {
        timePick: [
          { goal: "heat for 1:30", fill: { recipeId: "none" } },
          { goal: "make toast", fill: { recipeId: "none" } },
          { goal: "heat for 1:30", fill: { recipeId: "cook_timed", minutes: 1, seconds: 30 } },
          { goal: "heat for 1:30", fill: { recipeId: "quick_30" } },
          { goal: "cook for 30 seconds", fill: { recipeId: "quick_30" } },
        ].map((c) => ({ ...c, map: mw, expected: timePickProblem(mw, c.goal, c.fill) })),
        timelessCompose: [
          { goal: "heat for 1:30", out: START },
          { goal: "heat for 1:30", out: typed },
          { goal: "make toast", out: START },
          { goal: "heat for 1:30", out: { possible: false, steps: [] } },
        ].map((c) => ({ ...c, map: mw, expected: timelessCompose(mw, c.goal, c.out) })),
      };
    })(),
    // A tapped spot: the crop sent, and the looked-at button placed back in the whole photo.
    spotControl: (() => {
      const look = {
        ...arrowFryer,
        controls: [{ ...ctl("keep_warm", "Keep Warm"), box: { x: 0.3, y: 0.3, w: 0.4, h: 0.4 } }],
      };
      // The look calls it something else; the person pointed at it as "keep warm".
      const other = {
        ...arrowFryer,
        controls: [
          {
            ...ctl("fan", "", {
              meaning: "airflow",
              icon: "circle with waves",
              function: "fan mode",
            }),
            box: { x: 0.3, y: 0.3, w: 0.4, h: 0.4 },
          },
        ],
      };
      return [
        { spot: { x: 0.5, y: 0.5 }, width: 1000, height: 500, look, fn: null },
        { spot: { x: 0.99, y: 0.01 }, width: 1000, height: 1000, look, fn: "keep warm" },
        { spot: { x: 0.1, y: 0.9 }, width: 900, height: 1600, look, fn: null },
        { spot: { x: 0.5, y: 0.7 }, width: 2048, height: 1152, look: other, fn: "keep warm" },
      ].map((c, i) => {
        const crop = spotCrop(c.spot, c.width, c.height);
        // Case 4 taps a spot already on the map (a button added before): it is updated, not doubled.
        const map =
          i === 3
            ? {
                ...arrowFryer,
                controls: [
                  ...arrowFryer.controls,
                  {
                    ...ctl("seen", "", { icon: "circle" }),
                    box: { x: 0.49, y: 0.69, w: 0.02, h: 0.02 },
                  },
                ],
              }
            : arrowFryer;
        return {
          ...c,
          map,
          expected: { crop, added: addSpotControl(map, c.look, crop, c.fn ?? undefined) },
        };
      });
    })(),
    // Per-appliance semantics from the Scan (aliases, target, roles), never fixed lists.
    semantics: (() => {
      const m = {
        ...map([
          ctl("go", "Begin", { group: "start" }),
          ctl("halt", "Halt", { group: "cancel" }),
          ctl("crust", "Crust", { options: ["Light", "Medium", "Dark", "Off"] }),
          ctl("w", "Weight Time", { group: "time" }),
        ]),
        appliance: "bread maker",
      };
      const out = {
        programWord: "Program",
        usualJobs: ["keep warm", "bake", "  bake ", 7],
        genericGoals: ["bake some bread"],
        controls: [
          {
            id: "go",
            target: " baking ",
            aliases: ["start it", "bake now", "start it"],
            roles: ["start", "nope"],
            offOptions: [],
            optionAliases: [],
            noun: "button",
          },
          {
            id: "halt",
            target: "",
            aliases: ["stop", "cancel baking"],
            roles: ["cancel"],
            offOptions: [],
            optionAliases: [],
            noun: "big button",
          },
          {
            id: "crust",
            target: "crust colour",
            aliases: ["darker"],
            roles: ["optionSelector"],
            offOptions: ["Off", "Never"],
            optionAliases: [
              { option: "Dark", aliases: ["burnt", "well done"] },
              { option: "Nope", aliases: ["x"] },
            ],
            noun: "Knob",
          },
          {
            id: "w",
            target: "loaf size",
            aliases: ["bigger loaf"],
            roles: ["setsAmount", "setsTime"],
            offOptions: [],
            optionAliases: [],
            noun: "",
          },
          {
            id: "ghost",
            target: "nothing",
            aliases: [],
            roles: [],
            offOptions: [],
            optionAliases: [],
            noun: "",
          },
        ],
      };
      const s = withSemantics(m, out);
      const goals = [
        "make it darker",
        "a burnt crust",
        "make toast",
        "bake a loaf",
        "stop it",
        "start it",
        "keep warm",
      ];
      return [
        {
          map: m,
          out,
          expected: {
            prompt: semanticsPrompt(m),
            map: s,
            unchanged: withSemantics(m, { controls: "x" }) === m,
            goals: goals.map((g) => ({
              goal: g,
              matches: panelMatches(s, g),
              oldMatches: panelMatches(m, g),
              job: usualJob(s, g),
              missing: missingFunction(s, g),
              runs: goalUsesVerbOf(
                s.controls.filter((c) => c.roles?.includes("start")),
                g,
              ),
              option: aliasOption(s.controls[2] as Control, g) ?? null,
            })),
            start: s.controls.map((c) => isStartControl(s, c.id)),
            oldStart: m.controls.map((c) => isStartControl(m, c.id)),
            enter: s.controls.map((c) => enterWhat(c)),
            dialNoun: s.controls.map((c) => dialNoun(c)),
            vague: vagueQuestion(s, "bake some bread"),
          },
        },
      ];
    })(),
    // No matching control → no substitute (never Power or Start as a stand-in).
    noSubstitute: (() => {
      // The usual jobs the Scan writes for this appliance (never a fixed list).
      const fryer = { ...arrowFryer, usualJobs: ["keep warm", "child lock", "preheat"] };
      const warm = { ...fryer, controls: [...fryer.controls, ctl("warm", "Keep Warm")] };
      const go = [{ controlId: "go", action: "press" as const }];
      return [
        { name: "fryer: keep warm, no such button", map: fryer, goal: "keep warm", steps: go },
        { name: "fryer: keep it warm", map: fryer, goal: "keep it warm", steps: go },
        { name: "fryer: child lock", map: fryer, goal: "child lock", steps: [] },
        {
          name: "fryer: not a named function",
          map: fryer,
          goal: "cook for 15 minutes",
          steps: go,
        },
        { name: "keep warm present, Start pressed", map: warm, goal: "keep warm", steps: go },
        {
          name: "no usual jobs written: the safety floor says missing",
          map: arrowFryer,
          goal: "keep warm",
          steps: go,
        },
        {
          name: "floor: popcorn the learned jobs leave out, Bake as a stand-in",
          map: {
            ...fryer,
            usualJobs: ["bake", "broil"],
            controls: [...fryer.controls, ctl("bake", "Bake", { group: "cycle" })],
          },
          goal: "make popcorn",
          steps: [{ controlId: "bake", action: "press" as const }, ...go],
        },
        {
          name: "floor: a learned job whose words find nothing, the floor's do",
          map: {
            ...fryer,
            usualJobs: ["keep food warm"],
            controls: [
              ...fryer.controls,
              ctl("steam", "[steam icon]", { meaning: "keep warm", icon: "steam icon" }),
            ],
          },
          goal: "keep food warm",
          steps: go,
        },
        {
          name: "keep warm present and pressed",
          map: warm,
          goal: "keep warm",
          steps: [{ controlId: "warm", action: "press" as const }, ...go],
        },
      ].map((c) => ({
        ...c,
        expected: {
          missingFunction: missingFunction(c.map, c.goal),
          missingByLearned: missingByLearned(c.map, c.goal),
          named: namedFunction(c.map, c.goal)?.controls.map((x) => x.id) ?? null,
          ...noSubstitute(c.map, c.goal, c.steps),
        },
      }));
    })(),
    // Learned once, stable (two of three agree), checked in plain code before saving.
    learning: (() => {
      const r = (
        target: string,
        aliases: string[],
        jobs: unknown[],
        roles: string[] = ["start"],
      ) => ({
        programWord: "Program",
        usualJobs: jobs,
        genericGoals: ["bake some bread"],
        controls: [
          {
            id: "go",
            target,
            aliases,
            roles,
            offOptions: [],
            optionAliases: [{ option: "Dark", aliases: ["burnt", "well done"] }],
            noun: "Button",
          },
        ],
      });
      const act = (...j: string[]) => j.map((job) => ({ job, kind: "action" }));
      const runs = [
        r("baking", ["start it", "bake now", "go"], act("keep warm", "bake", "delay start")),
        r(
          "Baking",
          ["start it", "begin"],
          [...act("keep warm", "bake"), { job: "bread", kind: "food" }],
        ),
        r("the loaf", ["bake now", "start it"], act("crust colour", "bake"), ["start", "cancel"]),
      ];
      const fridge = map([
        ctl("label", "Refrigerator", { statusLight: true, box: { x: 0.6, y: 0, w: 0.1, h: 0.05 } }),
        ctl("up", "Refrigerator temperature up", {
          kind: "arrow_up",
          group: "temperature",
          printedText: "",
          icon: "up arrow",
          target: "refrigerator temperature",
          aliases: ["fridge warmer"],
          box: { x: 0.6, y: 0.07, w: 0.1, h: 0.05 },
        }),
        ctl("down", "▼", {
          kind: "arrow_down",
          group: "other",
          printedText: "",
          target: "ice maker",
          aliases: ["colder"],
          box: { x: 0.6, y: 0.14, w: 0.1, h: 0.05 },
        }),
        ctl("quick", "Quick", {
          printedText: "Snel",
          meaning: "Quick",
          target: "quick program",
          aliases: ["fast wash"],
          box: { x: 0.1, y: 0.5, w: 0.1, h: 0.05 },
        }),
      ]);
      const base = map([ctl("go", "Start", { printedText: "Start" })]);
      return {
        consensus: [
          { runs, expected: consensus(runs) },
          {
            runs: [null, runs[0], { controls: "x" }],
            expected: consensus([null, runs[0], { controls: "x" }]),
          },
          {
            runs: [r("a", [], []), r("b", [], []), r("c", [], [])],
            expected: consensus([r("a", [], []), r("b", [], []), r("c", [], [])]),
          },
        ],
        usualJobs: [
          {
            jobs: [
              { job: "keep warm", kind: "action" },
              { job: "chicken", kind: "food" },
              { job: "basket", kind: "object" },
              { job: "dehydrate" },
              "delay start",
              { job: "  ", kind: "action" },
            ],
          },
        ].map((c) => ({ ...c, expected: usualJobsOf(c.jobs) })),
        reask: [runs[0], runs[1], r("x", [], act("a", "b")), { controls: "x" }, null].map(
          (out) => ({ out, expected: semanticsReask(out) }),
        ),
        check: [
          fridge,
          ...["drying cycle", "strijkdroog setting", "Off", "uit", "laundry heat"].map((target) =>
            map(
              [
                ctl("program_dial", "Off", {
                  kind: "dial",
                  group: "cycle",
                  printedText: "Uit",
                  meaning: "Off",
                  options: ["Off", "Easy-Care Extra Dry", "Iron Dry", "Super Quick 40'"],
                  printedOptions: [
                    "Uit",
                    "Kreukherstellend kastdroog extra",
                    "Strijkdroog",
                    "Extra Snel 40'",
                  ],
                  offOptions: ["Off"],
                  roles: ["dial", "programSelector", "off"],
                  target,
                }),
              ],
              { appliance: "dryer" },
            ),
          ),
        ].map((m) => ({ map: m, expected: checkSemantics(m) })),
        learned: [
          { map: base, runs, expected: learnedMap(base, runs) },
          { map: base, runs: [null], expected: learnedMap(base, [null]) },
        ],
        needs: [0, 1, 2, 3].map((v) => {
          const m = v ? { ...base, semantics: v } : base;
          return { map: m, expected: needsSemantics(m) };
        }),
      };
    })(),
    // The safety floor for arrow pairs: the shipped lookup when the learned words find none.
    stepperFloor: (() => {
      const pair = (aliases: string[]) =>
        map([
          ctl("f_up", "Refrigerator temperature up", {
            kind: "arrow_up",
            group: "temperature",
            meaning: "Refrigerator temperature up",
            aliases,
            roles: [],
          }),
          ctl("f_down", "Refrigerator temperature down", {
            kind: "arrow_down",
            group: "temperature",
            meaning: "Refrigerator temperature down",
            aliases,
            roles: [],
          }),
          ctl("z_up", "Freezer temperature up", {
            kind: "arrow_up",
            group: "temperature",
            meaning: "Freezer temperature up",
            aliases: ["warmer"],
            roles: [],
          }),
        ]);
      const cases = [
        {
          name: "learned words find it",
          map: pair(["fridge warmer"]),
          goal: "set the fridge to 36 degrees",
        },
        {
          name: "learned words don't: the floor",
          map: pair(["warmer"]),
          goal: "set the fridge to 36 degrees",
        },
        { name: "named in full", map: pair(["warmer"]), goal: "set the refrigerator to 36" },
        { name: "names nothing", map: pair(["warmer"]), goal: "set it to 36" },
      ];
      return cases.map((c) => {
        const m = stepperMatch(c.map, c.goal);
        return { ...c, expected: m ? { target: m.stepper.target, floor: m.floor } : null };
      });
    })(),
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
