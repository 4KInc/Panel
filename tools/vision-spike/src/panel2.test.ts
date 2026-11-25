import { describe, expect, it } from "vitest";
import {
  applyCorrections,
  applyRules,
  canonicalize2,
  cleanRecipes,
  confirmQuestions,
  countFromGoal,
  expandRecipe,
  fromRawMap2,
  goalMentions,
  holdSecondsFromLabel,
  numberTarget,
  setNumber,
  stepWords,
  validateCompose,
  validateFill,
  type Control2,
  type Map2,
  type Recipe,
} from "./panel2";

function firstStep<T>(steps: readonly T[]): T {
  const s = steps[0];
  if (s === undefined) throw new Error("expected at least one step");
  return s;
}

// ---------- synthetic maps (no holdout photos) ----------
const box = { x: 0, y: 0, w: 0.1, h: 0.1 };
function ctl(id: string, label: string, extra: Partial<Control2> = {}): Control2 {
  return {
    id,
    label,
    kind: "button",
    group: "other",
    function: label.toLowerCase(),
    box,
    pressMode: "press",
    holdSeconds: null,
    holdFunction: null,
    options: [],
    isIconOnly: false,
    confidence: 0.9,
    mergedOrUncertain: false,
    ...extra,
  };
}
function map(controls: Control2[], extra: Partial<Map2> = {}): Map2 {
  return {
    appliance: "test appliance",
    display: { currentValue: null, unit: null },
    controls,
    recipes: [],
    ...extra,
  };
}

const heater = map(
  [
    ctl("mode", "MODE", { group: "mode" }),
    ctl("up", "▲", { kind: "arrow_up", group: "temperature" }),
    ctl("down", "▼", { kind: "arrow_down", group: "temperature" }),
    ctl("units", "°C/°F", { kind: "toggle", holdSeconds: 3, holdFunction: "child lock" }),
    ctl("timer", "TIMER", { group: "time" }),
    ctl("stop", "STOP", { group: "cancel" }),
  ],
  { display: { currentValue: 20, unit: "°C" } },
);

describe("parsing", () => {
  it("reads hold seconds from labels", () => {
    expect(holdSecondsFromLabel("Lock Hold 3 sec")).toBe(3);
    expect(holdSecondsFromLabel("hold 5 seconds")).toBe(5);
    expect(holdSecondsFromLabel("Hold to Start")).toBeNull();
  });
  it("converts box_2d, fills hold seconds from the label, marks 'Hold to …' as hold, dedupes ids", () => {
    const m = fromRawMap2({
      appliance: "x",
      display: null,
      controls: [
        { ...ctl("a", "Rinse Hold 3 sec"), box_2d: [100, 200, 300, 400], holdSeconds: null },
        { ...ctl("a", "Hold to Start"), box_2d: [0, 0, 10, 10] },
      ],
    });
    expect(m.controls[0]?.holdSeconds).toBe(3);
    expect(m.controls[0]?.box).toEqual({ x: 0.2, y: 0.1, w: 0.2, h: 0.2 });
    expect(m.controls[1]?.id).toBe("a_2");
    expect(m.controls[1]?.pressMode).toBe("hold");
  });
  it("canonicalizes keypad digits to digit_N and rewrites recipes", () => {
    const m = canonicalize2(
      map([ctl("k1", "1", { kind: "keypad_digit" })], {
        recipes: [
          {
            id: "r",
            goal: "g",
            params: [],
            options: [],
            steps: [{ action: "press", controlId: "k1" }],
          },
        ],
      }),
    );
    expect(m.controls[0]?.id).toBe("digit_1");
    expect(m.recipes[0]?.steps[0]?.controlId).toBe("digit_1");
  });
});

describe("goal parsing", () => {
  it("finds numeric targets but not times or power levels", () => {
    expect(numberTarget("set the temperature to 25")).toBe(25);
    expect(numberTarget("heat to 72 degrees")).toBe(72);
    expect(numberTarget("cook for 10 minutes")).toBeNull();
    expect(numberTarget("run for 30 minutes")).toBeNull();
  });
  it("finds counts", () => {
    expect(countFromGoal("go up two channels")).toBe(2);
    expect(countFromGoal("press it 3 times")).toBe(3);
    expect(countFromGoal("turn it on")).toBeNull();
  });
  it("needs every content word of a phrase", () => {
    expect(goalMentions("wash towels on heavy duty", "Heavy Duty")).toBe(true);
    expect(goalMentions("wash towels", "Drain & Spin")).toBe(false);
  });
});

describe("R6 numeric target from the display", () => {
  it("goes down when the target is below the display, with the right count", () => {
    const r = applyRules(heater, "set it to 17", [{ controlId: "up", action: "press", times: 4 }]);
    expect(r.steps).toEqual([{ controlId: "down", action: "press", times: 3 }]);
    expect(r.fired).toContain("R6 direction and count from the display");
  });
  it("says 'press until' when the display value is unknown", () => {
    const m = { ...heater, display: { currentValue: null, unit: null } };
    const r = applyRules(m, "set it to 17", [{ controlId: "up", action: "press" }]);
    expect(r.steps[0]?.action).toBe("press_until");
    expect(stepWords(m, firstStep(r.steps))).toBe("Press ▲ or ▼ until the display shows 17");
  });
  it("drops the arrows when the display already shows the target", () => {
    expect(setNumber(heater, "up", "down", 20)).toEqual([]);
  });
});

describe("R7 toggles and repeats", () => {
  it("presses a toggle exactly once", () => {
    const r = applyRules(heater, "show Fahrenheit", [
      { controlId: "units", action: "press" },
      { controlId: "units", action: "press" },
    ]);
    expect(r.steps).toEqual([{ controlId: "units", action: "press" }]);
    expect(r.fired).toContain("R7 toggle pressed once");
  });
  it("removes repeated non-digit presses but keeps repeated digits", () => {
    const m = map([
      ctl("mode", "MODE", { group: "mode" }),
      ctl("digit_1", "1", { kind: "keypad_digit" }),
    ]);
    const r = applyRules(m, "do it", [
      { controlId: "mode", action: "press", times: 10 },
      { controlId: "digit_1", action: "press" },
      { controlId: "digit_1", action: "press" },
    ]);
    expect(r.steps).toEqual([
      { controlId: "mode", action: "press", times: 1 },
      { controlId: "digit_1", action: "press" },
      { controlId: "digit_1", action: "press" },
    ]);
  });
  it("takes arrow counts from the goal when there's no display target", () => {
    const m = map([ctl("ch_up", "CH ▲", { kind: "arrow_up", group: "channel" })]);
    const r = applyRules(m, "go up three channels", [{ controlId: "ch_up", action: "press" }]);
    expect(r.steps).toEqual([{ controlId: "ch_up", action: "press", times: 3 }]);
  });
});

describe("R5 hold", () => {
  it("holds for the printed seconds when the goal asks for the hold function", () => {
    const r = applyRules(heater, "turn on the child lock", [
      { controlId: "units", action: "press" },
    ]);
    expect(r.steps).toEqual([{ controlId: "units", action: "hold", seconds: 3 }]);
    expect(stepWords(heater, firstStep(r.steps))).toBe("Hold °C/°F for 3 seconds");
  });
  it("presses (not holds) when the goal wants the press function", () => {
    const r = applyRules(heater, "show Fahrenheit", [{ controlId: "units", action: "hold" }]);
    expect(r.steps).toEqual([{ controlId: "units", action: "press" }]);
  });
  it("holds a control whose main job needs a hold", () => {
    const m = map([ctl("start", "Hold to Start", { group: "start", pressMode: "hold" })]);
    const r = applyRules(m, "start", [{ controlId: "start", action: "press" }]);
    expect(r.steps[0]?.action).toBe("hold");
  });
});

describe("R2/R3/R4 unasked choices", () => {
  const washer = map([
    ctl("power", "Power", { group: "power" }),
    ctl("towels", "Towels", { group: "cycle" }),
    ctl("drain", "Drain & Spin", { group: "cycle" }),
    ctl("delay", "Delay", { group: "time" }),
    ctl("cycles", "Cycles", { group: "cycle", options: ["Heavy", "Normal", "Quick"] }),
    ctl("start", "Start", { group: "start" }),
  ]);
  it("drops cycle choices the goal didn't name", () => {
    const r = applyRules(washer, "wash towels", [
      { controlId: "towels", action: "press" },
      { controlId: "drain", action: "press" },
      { controlId: "start", action: "press" },
    ]);
    expect(r.steps.map((s) => s.controlId)).toEqual(["towels", "start"]);
    expect(r.fired).toContain("R3 unasked cycle choices dropped");
  });
  it("drops unasked timed and cancel controls", () => {
    const m = {
      ...washer,
      controls: [...washer.controls, ctl("cancel", "Cancel", { group: "cancel" })],
    };
    const r = applyRules(m, "wash towels", [
      { controlId: "delay", action: "press" },
      { controlId: "cancel", action: "press" },
      { controlId: "towels", action: "press" },
    ]);
    expect(r.steps.map((s) => s.controlId)).toEqual(["towels"]);
  });
  it("turns presses of an options button into 'press until <option> is lit'", () => {
    const r = applyRules(washer, "run a quick wash", [
      { controlId: "cycles", action: "press", times: 4 },
      { controlId: "start", action: "press" },
    ]);
    expect(r.steps[0]).toEqual({ controlId: "cycles", action: "press_until", until: "Quick" });
    expect(stepWords(washer, firstStep(r.steps))).toBe("Press Cycles until Quick is lit");
  });
  it("puts power first when the panel's tasks start with it", () => {
    const m = {
      ...washer,
      recipes: [
        {
          id: "a",
          goal: "a",
          params: [],
          options: [],
          steps: [
            { action: "press", controlId: "power" },
            { action: "press", controlId: "start" },
          ],
        },
        {
          id: "b",
          goal: "b",
          params: [],
          options: [],
          steps: [
            { action: "press", controlId: "power" },
            { action: "press", controlId: "towels" },
          ],
        },
      ] as Recipe[],
    };
    const r = applyRules(m, "wash towels", [
      { controlId: "towels", action: "press" },
      { controlId: "start", action: "press" },
    ]);
    expect(r.steps[0]?.controlId).toBe("power");
  });
  it("drops unknown ids", () => {
    const r = applyRules(washer, "wash towels", [{ controlId: "nope", action: "press" }]);
    expect(r.steps).toEqual([]);
    expect(r.fired).toContain("R0 unknown ids dropped");
  });
});

describe("recipes: expand and validate", () => {
  const oven = map(
    [
      ctl("cook_time", "Cook Time", { group: "time" }),
      ctl("power_level", "Power Level", { group: "option" }),
      ...["0", "1", "2", "3", "5"].map((d) =>
        ctl(`digit_${d}`, d, { kind: "keypad_digit" as const, group: "keypad" as const }),
      ),
      ctl("start", "Start", { group: "start" }),
      ctl("up", "▲", { kind: "arrow_up", group: "temperature" }),
      ctl("down", "▼", { kind: "arrow_down", group: "temperature" }),
      ctl("bake", "Bake", { group: "cycle" }),
      ctl("broil", "Broil", { group: "cycle" }),
    ],
    { display: { currentValue: 350, unit: "°F" } },
  );
  const cookAt: Recipe = {
    id: "cook_time_power",
    goal: "cook for {minutes} min {seconds} s at power {power}",
    params: ["minutes", "seconds", "power"],
    options: [],
    steps: [
      { action: "press", controlId: "cook_time" },
      { action: "enter_time" },
      { action: "press", controlId: "power_level" },
      { action: "enter_number", param: "power" },
      { action: "press", controlId: "start" },
    ],
  };
  it("types the goal's time and the filled power on the keypad", () => {
    const e = expandRecipe(
      oven,
      cookAt,
      { recipeId: "cook_time_power", minutes: 2, power: 5 },
      "cook 2 minutes at half power",
    );
    expect(e.steps.map((s) => s.controlId)).toEqual([
      "cook_time",
      "digit_2",
      "digit_0",
      "digit_0",
      "power_level",
      "digit_5",
      "start",
    ]);
    expect(e.missing).toEqual([]);
  });
  it("sets a number with arrows from the display", () => {
    const r: Recipe = {
      id: "set",
      goal: "set {temperature}",
      params: ["temperature"],
      options: [],
      steps: [{ action: "set_number", param: "temperature", upId: "up", downId: "down" }],
    };
    const e = expandRecipe(oven, r, { recipeId: "set", temperature: 375 }, "set to 375");
    expect(e.steps).toEqual([{ controlId: "up", action: "press", times: 25 }]);
  });
  it("chooses an option's control", () => {
    const r: Recipe = {
      id: "mode",
      goal: "{option}",
      params: ["option"],
      options: [
        { label: "Bake", controlId: "bake" },
        { label: "Broil", controlId: "broil" },
      ],
      steps: [{ action: "choose", param: "option" }],
    };
    expect(expandRecipe(oven, r, { recipeId: "mode", option: "Broil" }, "broil").steps).toEqual([
      { controlId: "broil", action: "press" },
    ]);
  });
  it("reports a missing parameter instead of guessing", () => {
    expect(
      expandRecipe(oven, cookAt, { recipeId: "cook_time_power" }, "cook something").missing,
    ).toContain("time");
  });
  it("rejects fills with unknown recipes or wrong types", () => {
    const m = { ...oven, recipes: [cookAt] };
    expect(validateFill(m, { recipeId: "cook_time_power", minutes: 2 })).toBeNull();
    expect(validateFill(m, { recipeId: "nope" })).toMatch(/unknown/);
    expect(validateFill(m, { recipeId: "cook_time_power", minutes: "two" })).toMatch(
      /not a number/,
    );
  });
  it("rejects composed steps whose fields are mixed up (action = a control id)", () => {
    expect(
      validateCompose(oven, { steps: [{ controlId: "cook_time", action: "digit_2" }] }),
    ).toMatch(/bad action/);
    expect(
      validateCompose(oven, { steps: [{ controlId: "digit_2", action: "press" }] }),
    ).toBeNull();
  });
  it("drops recipe steps with unknown ids", () => {
    const rs = cleanRecipes(oven, [
      { ...cookAt, steps: [...cookAt.steps, { action: "press", controlId: "ghost" }] },
    ]);
    expect(rs[0]?.steps).toHaveLength(5);
  });
});

describe("confirm step", () => {
  const m = map([
    ctl("i1", "[two doors icon]", {
      isIconOnly: true,
      function: "fridge temperature",
      holdFunction: "fast cool",
    }),
    ctl("opts", "Options", { mergedOrUncertain: true, box: { x: 0, y: 0, w: 0.4, h: 0.1 } }),
    ctl("start", "Start"),
  ]);
  it("asks about icon-only and merged controls only", () => {
    expect(confirmQuestions(m).map((q) => q.id)).toEqual(["_all", "i1", "opts"]);
    expect(confirmQuestions(m)[0]?.question).toMatch(/^I found 3 controls: .*Did I miss any/);
  });
  it("applies renames and splits a merged box evenly", () => {
    const c = applyCorrections(m, {
      rename: { i1: { label: "Fridge", holdFunction: "fast cool" } },
      split: {
        opts: [
          { id: "opt_dry", label: "Heat Dry" },
          { id: "opt_rinse", label: "Sani Rinse" },
        ],
      },
    });
    expect(c.controls.map((x) => x.id)).toEqual(["i1", "opt_dry", "opt_rinse", "start"]);
    expect(c.controls[1]?.box).toEqual({ x: 0, y: 0, w: 0.2, h: 0.1 });
    expect(c.controls[2]?.box.x).toBeCloseTo(0.2);
    expect(c.controls[0]?.label).toBe("Fridge");
  });
});

describe("confirm step: id renames", () => {
  it("renames ids so a corrected control isn't called by its wrong name", () => {
    const m: Map2 = {
      appliance: "x",
      display: { currentValue: null, unit: null },
      recipes: [],
      controls: [ctl("fridge_btn", "[icon]", { isIconOnly: true })],
    };
    const c = applyCorrections(m, {
      rename: { fridge_btn: { id: "freezer_btn", label: "Freezer" } },
    });
    expect(c.controls[0]?.id).toBe("freezer_btn");
    expect(c.controls[0]?.confirmed).toBe(true);
  });
});

describe("recipes: press until a light is lit", () => {
  it("expands press_until with the filled option, never a fixed count", () => {
    const m: Map2 = {
      appliance: "x",
      display: { currentValue: null, unit: null },
      controls: [
        ctl("cycles", "Cycles", { group: "cycle", options: ["Normal", "Quick", "Heavy"] }),
      ],
      recipes: [],
    };
    const r: Recipe = {
      id: "run",
      goal: "run {option}",
      params: ["option"],
      options: [],
      steps: [{ action: "press_until", controlId: "cycles", until: "{option}" }],
    };
    expect(expandRecipe(m, r, { recipeId: "run", option: "quick" }, "quick wash").steps).toEqual([
      { controlId: "cycles", action: "press_until", until: "Quick" },
    ]);
    expect(expandRecipe(m, r, { recipeId: "run" }, "something").missing).toEqual(["option"]);
  });
});
