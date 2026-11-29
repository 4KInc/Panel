/** 5a: parameterised cycle + option recipes, written by code for any panel with selector buttons. */
import { describe, expect, it } from "vitest";
import {
  answerGoal,
  comboPick,
  comboRecipes,
  withComboRecipes,
  writeRecipes,
  type AskJson,
} from "../src";
import { ctl, map } from "./helpers";

function fakeAsk(answers: unknown[]): AskJson {
  return async () => {
    const next = answers.shift();
    if (next === undefined) throw new Error("no more fake answers");
    return JSON.stringify(next);
  };
}

const dishwasher = map(
  [
    ctl("cycles", "Cycles", { group: "cycle", options: ["Heavy", "Normal", "Quick"] }),
    ctl("options_left", "Options (Heat Dry / Extended Dry)", {
      group: "option",
      options: ["Heat Dry", "Extended Dry"],
    }),
    ctl("options_right", "Options (Sani Rinse / High Temp)", {
      group: "option",
      options: ["Sani Rinse", "High Temp"],
    }),
    ctl("start", "Start", { group: "start" }),
    ctl("clean", "Clean", { group: "other", statusLight: true, options: ["on", "off"] }),
  ],
  { appliance: "dishwasher" },
);
/** A different appliance: a washer with a Cycle selector, one option selector and Hold to Start. */
const washer = map(
  [
    ctl("cycle", "Cycle", { group: "cycle", options: ["Cottons", "Delicates", "Rinse"] }),
    ctl("soil", "Soil", { group: "option", options: ["Light", "Normal", "Heavy"] }),
    ctl("go", "Hold to Start", { group: "start", pressMode: "hold", holdSeconds: 3 }),
  ],
  { appliance: "washer" },
);

const words = (a: { words: string[] }) => a.words.filter((w) => !/^Check the display/.test(w));

describe("combo recipes", () => {
  it("one per cycle selector × option selector, never on status lights", () => {
    const r = comboRecipes(dishwasher);
    expect(r.map((x) => x.id)).toEqual([
      "run_cycles_with_options_left",
      "run_cycles_with_options_right",
    ]);
    expect(r[0]?.steps.map((s) => s.action)).toEqual(["press_until", "press_until", "press"]);
    expect(r[0]?.options.map((o) => o.label)).toEqual([
      "Heavy",
      "Normal",
      "Quick",
      "Heat Dry",
      "Extended Dry",
    ]);
  });

  it("works on another panel too (hold-to-start)", () => {
    const [r] = comboRecipes(washer);
    expect(r?.id).toBe("run_cycle_with_soil");
    expect(r?.steps.at(-1)).toEqual({ action: "hold", controlId: "go", seconds: 3 });
  });

  it("panels without two kinds of selector get none", () => {
    expect(comboRecipes(map([ctl("a", "A", { options: ["x", "y"] })]))).toEqual([]);
  });

  it("withComboRecipes adds only the missing ones", () => {
    const once = withComboRecipes(dishwasher);
    expect(once.recipes).toHaveLength(2);
    expect(withComboRecipes(once)).toBe(once);
  });

  it("writeRecipes always adds them, whatever the model wrote", async () => {
    const out = await writeRecipes(
      dishwasher,
      fakeAsk([
        {
          recipes: [
            {
              id: "resume",
              goal: "resume",
              params: [],
              options: [],
              steps: [{ action: "press", controlId: "start" }],
            },
          ],
        },
      ]),
    );
    expect(out.map.recipes.map((r) => r.id)).toEqual([
      "resume",
      "run_cycles_with_options_left",
      "run_cycles_with_options_right",
    ]);
  });
});

describe("any cycle + option goal matches a saved recipe", () => {
  const m = withComboRecipes(dishwasher);
  const cases: [string, string, string, string[]][] = [
    [
      "run a quick wash with heat dry",
      "run_cycles_with_options_left",
      "Quick",
      [
        "Press Cycles until Quick is lit",
        "Press Options (Heat Dry / Extended Dry) until Heat Dry is lit",
        "Press Start",
      ],
    ],
    [
      "run a heavy wash with high temp",
      "run_cycles_with_options_right",
      "High Temp",
      [
        "Press Cycles until Heavy is lit",
        "Press Options (Sani Rinse / High Temp) until High Temp is lit",
        "Press Start",
      ],
    ],
    [
      "normal cycle with extended dry",
      "run_cycles_with_options_left",
      "Normal",
      [
        "Press Cycles until Normal is lit",
        "Press Options (Heat Dry / Extended Dry) until Extended Dry is lit",
        "Press Start",
      ],
    ],
  ];
  for (const [goal, recipeId, option, expected] of cases)
    it(`${goal} → recipe path`, async () => {
      const a = await answerGoal(m, goal, fakeAsk([{ recipeId, option }]));
      expect(a.mode).toBe("recipe");
      expect(words(a)).toEqual(expected);
    });

  it("a combo picked for a cycle-only goal falls back instead of guessing the option", async () => {
    const a = await answerGoal(
      m,
      "run a quick wash",
      fakeAsk([{ recipeId: "run_cycles_with_options_left", option: "Quick" }, { steps: [] }]),
    );
    expect(a.mode).not.toBe("recipe");
  });

  it("washer: cottons on heavy soil", async () => {
    const a = await answerGoal(
      withComboRecipes(washer),
      "wash cottons on heavy soil",
      fakeAsk([{ recipeId: "run_cycle_with_soil", option: "Cottons" }]),
    );
    expect(words(a)).toEqual([
      "Press Cycle until Cottons is lit",
      "Press Soil until Heavy is lit",
      "Hold Start for 3 seconds",
    ]);
  });
});

describe("6d fix: a two-choice goal uses the combo recipe when the model says none", () => {
  const m = withComboRecipes(dishwasher);
  it('live (cloud): match says "none" → the combo recipe, no compose call', async () => {
    let calls = 0;
    const ask: AskJson = async () => {
      calls++;
      if (calls > 1) throw new Error("compose must not be called");
      return JSON.stringify({ recipeId: "none" });
    };
    const a = await answerGoal(m, "run a quick cycle with heat dry", ask);
    expect(calls).toBe(1);
    expect(a.mode).toBe("recipe");
    expect(a.recipeId).toBe("run_cycles_with_options_left");
    expect(a.fired).toContain("comboPick");
    expect(words(a)).toEqual([
      "Press Cycles until Quick is lit",
      "Press Options (Heat Dry / Extended Dry) until Heat Dry is lit",
      "Press Start",
    ]);
  });
  it("also after an invalid match answer (re-asked, still nothing)", async () => {
    const a = await answerGoal(
      m,
      "run a heavy cycle with high temp",
      fakeAsk([{ recipeId: "nope" }, { recipeId: "nope" }]),
    );
    expect(a.mode).toBe("recipe");
    expect(a.recipeId).toBe("run_cycles_with_options_right");
  });
  it("only when exactly one combo fits", () => {
    expect(comboPick(m, "run a quick cycle with heat dry")?.fill).toEqual({
      recipeId: "run_cycles_with_options_left",
      option: "Quick",
    });
    expect(comboPick(m, "run a quick cycle")).toBeNull(); // no option named
    expect(comboPick(m, "turn on heat dry")).toBeNull(); // no cycle named
    expect(comboPick(m, "quick cycle with heat dry and sani rinse")).toBeNull(); // two combos fit
    expect(comboPick(m, "quick or heavy cycle with heat dry")).toBeNull(); // two cycles named
    expect(comboPick(washer, "make toast")).toBeNull();
  });
});

describe("stray fill fields", () => {
  const m = withComboRecipes(dishwasher);
  it('live: an extra text field ("option_heat_dry") is dropped, no re-ask, recipe path', async () => {
    const a = await answerGoal(
      m,
      "run a quick wash with heat dry",
      fakeAsk([
        { recipeId: "run_cycles_with_options_left", option: "Quick", option_heat_dry: "Heat Dry" },
      ]),
    );
    expect(a.reasks).toBe(0);
    expect(a.mode).toBe("recipe");
    expect(a.fill).toEqual({ recipeId: "run_cycles_with_options_left", option: "Quick" });
  });
});

describe("numbers for parameters the recipe never reads", () => {
  const m = withComboRecipes(dishwasher);
  it('live: "temperature": 1 on a cycle recipe is dropped, no re-ask', async () => {
    const a = await answerGoal(
      m,
      "run a heavy wash with high temp",
      fakeAsk([{ recipeId: "run_cycles_with_options_right", temperature: 1, option: "High Temp" }]),
    );
    expect(a.reasks).toBe(0);
    expect(a.fill).toEqual({ recipeId: "run_cycles_with_options_right", option: "High Temp" });
    expect(a.mode).toBe("recipe");
  });
});
