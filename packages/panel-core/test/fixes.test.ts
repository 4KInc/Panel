// The four holdout fixes, the Ask/Teach pipelines and rule toggles. Synthetic maps only.
import { describe, expect, it } from "vitest";
import {
  answerGoal,
  applyRules,
  expandRecipe,
  FALLBACK_LABEL,
  fromRawMap,
  goalCode,
  goalNamesOption,
  parseRuleToggles,
  recipeMismatch,
  SAFETY_LINE,
  UNCLEAR_LINE,
  stepWords,
  validateFill,
  validateRecipes,
  writeRecipes,
  type AskJson,
  type Recipe,
} from "../src";
import { ctl, firstStep, map } from "./helpers";

/** A fake model: returns the queued answers in order and records every prompt. */
function fakeAsk(answers: unknown[]): AskJson & { prompts: string[] } {
  const prompts: string[] = [];
  const f: AskJson = async (_system, prompt) => {
    prompts.push(prompt);
    const next = answers.shift();
    if (next === undefined) throw new Error("no more fake answers");
    return typeof next === "string" ? next : JSON.stringify(next);
  };
  return Object.assign(f, { prompts });
}

// A made-up dryer-like panel: a program dial with printed positions, a heat dial, a start button.
const raw = (dialOptions: string[]) => ({
  appliance: "test dryer",
  display: null,
  controls: [
    {
      ...ctl("program", "Program", { kind: "dial", group: "cycle", options: dialOptions }),
      box_2d: [0, 0, 100, 100],
    },
    {
      ...ctl("p_auto", "Auto", { kind: "dial_position", group: "cycle", dial: "program" }),
      box_2d: [0, 0, 10, 10],
    },
    {
      ...ctl("p_20", "20", { kind: "dial_position", group: "cycle", dial: "program" }),
      box_2d: [0, 0, 10, 10],
    },
    {
      ...ctl("p_40", "40", { kind: "dial_position", group: "cycle", dial: "program" }),
      box_2d: [0, 0, 10, 10],
    },
    {
      ...ctl("heat", "Heat", {
        kind: "dial",
        group: "temperature",
        options: ["Low", "Medium", "High"],
      }),
      box_2d: [0, 0, 100, 100],
    },
    { ...ctl("start", "Start", { group: "start" }), box_2d: [0, 0, 10, 10] },
  ],
});

describe("fix 1: dial positions become options and 'turn to <position>' steps", () => {
  it("copies dial_position labels onto their dial when the dial has none", () => {
    const m = fromRawMap(raw([]));
    expect(m.controls.find((c) => c.id === "program")?.options).toEqual(["Auto", "20", "40"]);
    // A dial that already lists its positions keeps them.
    expect(fromRawMap(raw(["A", "B"])).controls.find((c) => c.id === "program")?.options).toEqual([
      "A",
      "B",
    ]);
  });

  it("matches numeric positions as whole numbers", () => {
    expect(goalNamesOption("dry for 40 minutes", "40")).toBe(true);
    expect(goalNamesOption("dry for 140 minutes", "40")).toBe(false);
    expect(goalNamesOption("dry on low heat", "Low")).toBe(true);
  });

  it("expands a choose step on a dial into turn_to <position>", () => {
    const m = fromRawMap(raw([]));
    const r: Recipe = {
      id: "dry",
      goal: "dry for {option} on {option} heat",
      params: ["option"],
      options: [],
      steps: [
        { action: "choose", controlId: "program", param: "option" },
        { action: "choose", controlId: "heat", param: "option" },
        { action: "press", controlId: "start" },
      ],
    };
    const e = expandRecipe(m, r, { recipeId: "dry" }, "timed dry for 40 minutes on low heat");
    expect(e.missing).toEqual([]);
    expect(e.steps).toEqual([
      { controlId: "program", action: "turn_to", until: "40" },
      { controlId: "heat", action: "turn_to", until: "Low" },
      { controlId: "start", action: "press" },
    ]);
    expect(stepWords(m, firstStep(e.steps))).toBe("Turn Program to 40");
    // No position named: the step stays position-less for the rules to ask about (5a.2).
    const none = expandRecipe(m, r, { recipeId: "dry" }, "dry it");
    expect(none.missing).toEqual([]);
    expect(none.steps[0]).toEqual({ controlId: "program", action: "turn_to" });
  });

  it("R4 sets the position when a composed answer turns a dial without one", () => {
    const m = fromRawMap(raw([]));
    const r = applyRules(m, "dry 40 minutes on high", [
      { controlId: "program", action: "turn_to" },
      { controlId: "heat", action: "turn_to" },
      { controlId: "start", action: "press" },
    ]);
    expect(r.steps.slice(0, 2)).toEqual([
      { controlId: "program", action: "turn_to", until: "40" },
      { controlId: "heat", action: "turn_to", until: "High" },
    ]);
    expect(r.fired).toContain("R4 dial position from the goal");
  });
});

// A made-up washer-like panel: separate cycle buttons, an option, a hold-to-start button.
const washer = map(
  [
    ctl("power", "Power", { group: "power" }),
    ctl("cotton", "Cotton", { group: "cycle" }),
    ctl("strong", "Strong", { group: "cycle" }),
    ctl("steam", "Steam", { group: "cycle" }),
    ctl("rinse", "Extra Rinse", { group: "option" }),
    ctl("go", "Hold to Start", { group: "start", pressMode: "hold" }),
  ],
  {
    appliance: "washer",
    recipes: [
      {
        id: "cotton_steam",
        goal: "steam a cotton load",
        params: [],
        options: [],
        steps: [
          { action: "press", controlId: "power" },
          { action: "press", controlId: "cotton" },
          { action: "press", controlId: "steam" },
          { action: "hold", controlId: "go" },
        ],
      },
    ],
  },
);

describe("fix 2: recipe-mismatch guard", () => {
  it("names cycles the recipe adds or leaves out", () => {
    const steps = [
      { controlId: "power", action: "press" as const },
      { controlId: "cotton", action: "press" as const },
      { controlId: "steam", action: "press" as const },
    ];
    expect(recipeMismatch(washer, "steam a cotton load", steps)).toBeNull();
    expect(recipeMismatch(washer, "wash cotton on strong", steps)).toBe(
      "presses Steam (not asked); leaves out Strong (asked)",
    );
  });

  it("falls back to compose (labelled) when the matched recipe is the wrong one", async () => {
    const ask = fakeAsk([
      { recipeId: "cotton_steam" }, // closest recipe, wrong program
      {
        steps: [
          { controlId: "cotton", action: "press" },
          { controlId: "strong", action: "press" },
          { controlId: "go", action: "press" },
        ],
      },
    ]);
    const a = await answerGoal(washer, "wash cotton on strong", ask);
    expect(a.recipeId).toBe("cotton_steam");
    expect(a.mismatch).toMatch(/Steam/);
    expect(a.mode).toBe("fallback");
    expect(a.steps.map((s) => s.controlId)).toEqual(["power", "cotton", "strong", "go"]); // R1 power first
    expect(a.steps[3]).toMatchObject({ action: "hold" }); // R5: must be held
    expect(a.fired).toEqual(expect.arrayContaining(["R1 power first", "R5 hold N seconds"]));
    expect(a.words.slice(-2)).toEqual([FALLBACK_LABEL, SAFETY_LINE]);
  });

  it("keeps a matching recipe", async () => {
    const a = await answerGoal(
      washer,
      "steam a cotton load",
      fakeAsk([{ recipeId: "cotton_steam" }]),
    );
    expect(a.mode).toBe("recipe");
    expect(a.words).not.toContain(FALLBACK_LABEL);
    expect(a.words.at(-1)).toBe(SAFETY_LINE);
  });
});

// A made-up heater-like panel with arrows and a display.
const heater = map(
  [
    ctl("up", "▲", { kind: "arrow_up", group: "temperature" }),
    ctl("down", "▼", { kind: "arrow_down", group: "temperature" }),
    ctl("mode", "Mode", { group: "mode" }),
  ],
  { display: { currentValue: 20, unit: "°C" } },
);
const setTemp = (steps: Recipe["steps"]): Recipe => ({
  id: "set_temp",
  goal: "set to {temperature}",
  params: ["temperature"],
  options: [],
  steps,
});

describe("fix 3: set_number recipes must name their arrows (Teach, re-ask once)", () => {
  it("rejects a set_number recipe without arrow ids", () => {
    expect(
      validateRecipes(heater, {
        recipes: [setTemp([{ action: "set_number", param: "temperature" }])],
      }),
    ).toMatch(/set_temp: set_number needs upId/);
    expect(
      validateRecipes(heater, {
        recipes: [
          setTemp([{ action: "set_number", param: "temperature", upId: "up", downId: "down" }]),
        ],
      }),
    ).toBeNull();
    expect(validateRecipes(heater, { recipes: [] })).toBe("no recipes");
    expect(validateRecipes(heater, {})).toBe("recipes missing");
  });

  it("re-asks once with the reason and keeps the fixed recipe", async () => {
    const ask = fakeAsk([
      { recipes: [setTemp([{ action: "set_number", param: "temperature" }])] },
      {
        recipes: [
          setTemp([{ action: "set_number", param: "temperature", upId: "up", downId: "down" }]),
        ],
      },
    ]);
    const r = await writeRecipes(heater, ask);
    expect(r.reasks).toBe(1);
    expect(ask.prompts[1]).toMatch(/rejected: set_temp: set_number needs upId/);
    expect(r.map.recipes.map((x) => x.id)).toEqual(["set_temp"]);
    const a = await answerGoal(
      r.map,
      "set it to 23",
      fakeAsk([{ recipeId: "set_temp", temperature: 23 }]),
    );
    expect(a.words[0]).toBe("Press ▲ 3 times");
  });

  it("drops recipes that are still invalid after the re-ask", async () => {
    const bad = {
      recipes: [
        setTemp([{ action: "set_number", param: "temperature" }]),
        { ...setTemp([{ action: "press", controlId: "mode" }]), id: "mode" },
      ],
    };
    const r = await writeRecipes(heater, fakeAsk([bad, bad]));
    expect(r.error).toMatch(/set_temp/);
    expect(r.dropped).toEqual(["set_temp"]);
    expect(r.map.recipes.map((x) => x.id)).toEqual(["mode"]);
  });
});

describe("fix 4: validateFill rejects unknown keys", () => {
  it("rejects a stray field and accepts the known ones", () => {
    const m = map([ctl("a", "A")], { recipes: [setTemp([{ action: "press", controlId: "a" }])] });
    expect(
      validateFill(m, { recipeId: "set_temp", temperature: 45, "temperature умеренная": 45 }),
    ).toMatch(/unknown field/);
    expect(
      validateFill(m, { recipeId: "set_temp", temperature: 45, option: "x", count: 1 }),
    ).toBeNull();
  });

  it("re-asks once when the fill has a stray field", async () => {
    const m = map([ctl("a", "A")], {
      recipes: [
        {
          id: "press_a",
          goal: "press a",
          params: [],
          options: [],
          steps: [{ action: "press", controlId: "a" }],
        },
      ],
    });
    const ask = fakeAsk([{ recipeId: "press_a", extra: 1 }, { recipeId: "press_a" }]);
    const a = await answerGoal(m, "press a", ask);
    expect(a.reasks).toBe(1);
    expect(a.mode).toBe("recipe");
  });
});

describe("Ask pipeline edges", () => {
  it("doesn't call a program 'left out' when a pressed control carries its name", () => {
    const m = map([
      ctl("cook", "Cook", { group: "cycle" }),
      ctl("cook_time", "Cook Time", { group: "time" }),
      ctl("start", "Start", { group: "start" }),
    ]);
    expect(
      recipeMismatch(m, "cook for 2 minutes", [{ controlId: "cook_time", action: "press" }]),
    ).toBeNull();
  });

  it("lets a failed model call propagate instead of re-asking", async () => {
    const failing: AskJson = async () => {
      throw new Error("offline");
    };
    await expect(answerGoal(heater, "set it to 22", failing)).rejects.toThrow("offline");
  });

  it("drops printed hold hints from names", () => {
    const m = map([
      ctl("u", "°C/°F Hold 3 sec", { kind: "toggle" }),
      ctl("go", "[play icon] Hold to Start"),
    ]);
    expect(stepWords(m, { controlId: "u", action: "hold", seconds: 3 })).toBe(
      "Hold °C/°F for 3 seconds",
    );
    expect(stepWords(m, { controlId: "u", action: "press" })).toBe("Press °C/°F");
    expect(stepWords(m, { controlId: "go", action: "hold", seconds: null })).toBe(
      "Hold [play icon] Start until it starts",
    );
  });

  it("says it couldn't work it out when nothing valid comes back, and never shows a made-up id", async () => {
    const a = await answerGoal(heater, "make toast", fakeAsk(["nonsense", "{}"]));
    expect(a.mode).toBe("none");
    expect(a.error).toBeTruthy();
    expect(a.noAnswer).toBe("unclear");
    expect(a.words).toEqual([UNCLEAR_LINE, SAFETY_LINE]);
  });

  it("skips matching when the panel has no recipes", async () => {
    const ask = fakeAsk([{ steps: [{ controlId: "mode", action: "press" }] }]);
    const a = await answerGoal(heater, "change the mode", ask);
    expect(ask.prompts).toHaveLength(1);
    expect(a.mode).toBe("fallback");
  });
});

describe("R2 keeps time controls when the goal states a time", () => {
  it("matches plurals: '2 minutes', '30 seconds', '1 hour'", () => {
    const m = map([
      ctl("time", "Cook Time", { group: "time" }),
      ctl("start", "Start", { group: "start" }),
    ]);
    for (const goal of ["cook for 2 minutes", "heat 30 seconds", "run 2 hours", "cook 5 mins"]) {
      // The time step is kept (a "run …" goal also gets Start added at the end by R8).
      expect(
        applyRules(m, goal, [{ controlId: "time", action: "press" }]).steps[0]?.controlId,
        goal,
      ).toBe("time");
    }
    expect(
      applyRules(m, "make popcorn", [{ controlId: "time", action: "press" }]).steps,
    ).toHaveLength(0);
  });
});

describe("rule toggles (Remote Config code_checks)", () => {
  it("parses toggles; bad JSON keeps every rule on", () => {
    expect(parseRuleToggles('{"R6_displayCount":false,"R1_powerFirst":true}')).toEqual({
      R6: false,
    });
    expect(parseRuleToggles("not json")).toEqual({});
  });

  it("switches a rule off", () => {
    const steps = [{ controlId: "up", action: "press" as const }];
    expect(applyRules(heater, "set it to 18", steps).steps).toEqual([
      { controlId: "down", action: "press", times: 2 },
    ]);
    expect(applyRules(heater, "set it to 18", steps, { R6: false }).steps).toEqual(steps);
  });
});

describe("a code the goal gives is typed on the keypad", () => {
  // A keypad with a held Lock button, as a Scan saved an invented garage keypad.
  const garage = map([
    ...["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) =>
      ctl(`digit_${d}`, d, {
        kind: "keypad_digit",
        group: "keypad",
        function: `enters digit ${d}`,
      }),
    ),
    ctl("enter_button", "Enter", { function: "confirms selection or entry" }),
    ctl("lock_button", "Lock", {
      pressMode: "hold",
      holdSeconds: 3,
      function: "locks or unlocks controls",
    }),
  ]);
  const hold = [{ controlId: "lock_button", action: "hold" as const, seconds: 3 }];
  const typed = ["1", "2", "3", "4"].map((d) => ({
    controlId: `digit_${d}`,
    action: "press" as const,
  }));

  it("a lock hold for 'enter the code 1234' is the wrong recipe (compose instead)", () => {
    expect(goalCode(garage, "enter the code 1234")).toBe("1234");
    expect(recipeMismatch(garage, "enter the code 1234", hold)).toContain(
      "doesn't enter the code 1234 (asked)",
    );
    expect(recipeMismatch(garage, "type 1234", hold)).toBe("doesn't enter the code 1234 (asked)");
    expect(
      recipeMismatch(garage, "enter the code 1234", [
        ...typed,
        { controlId: "enter_button", action: "press" },
      ]),
    ).toBeNull();
    expect(recipeMismatch(garage, "lock the keypad", hold)).toBeNull();
  });

  it("only codes: not times, temperatures, amounts, or short numbers", () => {
    expect(goalCode(garage, "heat for 1:30")).toBeNull();
    expect(goalCode(garage, "bake at 350 degrees")).toBeNull();
    expect(goalCode(garage, "bake at 350")).toBeNull();
    expect(goalCode(garage, "cook at 1500 watts")).toBeNull();
    expect(goalCode(garage, "enter my pin 482")).toBe("482");
    expect(goalCode(map([ctl("lock", "Lock")]), "enter the code 1234")).toBeNull();
  });
});
