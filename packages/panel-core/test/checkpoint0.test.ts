/** Owner facts (checkpoint 0): dishwasher lights, status lights, and a speaker with an unknown hold. */
import { describe, expect, it } from "vitest";
import { answerGoal, applyCorrections, applyRules, stepWords, type AskJson } from "../src";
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
    ctl("cycles", "Cycles", {
      group: "cycle",
      options: ["Extended Soak", "Heavy", "Boost", "Normal", "Quick"],
    }),
    ctl("options_left", "Options (Heat Dry / Extended Dry)", {
      group: "option",
      options: ["Heat Dry", "Extended Dry"],
    }),
    ctl("options_right", "Options (Sani Rinse / High Temp)", {
      group: "option",
      options: ["Sani Rinse", "High Temp"],
    }),
    ctl("start", "Start", { group: "start" }),
    ctl("clean", "Clean", { group: "other", statusLight: true }),
    ctl("sanitized", "Sanitized", { group: "other", statusLight: true }),
  ],
  {
    recipes: [
      {
        id: "quick_heat_dry",
        goal: "quick wash with heat dry",
        params: [],
        options: [],
        steps: [
          { action: "press_until", controlId: "cycles", until: "Quick" },
          { action: "press_until", controlId: "options_left", until: "Heat Dry" },
          { action: "press", controlId: "sanitized" },
          { action: "press", controlId: "start" },
        ],
      },
    ],
  },
);

const fridge = map(
  [
    ctl("sound_button", "Sound", {
      group: "volume",
      function: "turn alert sounds on or off",
      holdSeconds: 3,
    }),
    ctl("fridge_button", "Fridge", {
      group: "temperature",
      function: "set the fridge temperature",
      holdSeconds: 3,
      holdFunction: "fast cool",
    }),
  ],
  {
    recipes: [
      {
        id: "toggle_alert_sounds",
        goal: "toggle alert sounds",
        params: [],
        options: [],
        steps: [{ action: "hold", controlId: "sound_button", seconds: 3 }],
      },
      {
        id: "fast_cool",
        goal: "fast cool",
        params: [],
        options: [],
        steps: [{ action: "hold", controlId: "fridge_button", seconds: 3 }],
      },
    ],
  },
);
const speakerUnknown = applyCorrections(fridge, {
  rename: {
    sound_button: { holdSeconds: null, holdFunction: null, pressMode: "press", holdUnknown: true },
  },
});

describe("dishwasher: every cycle and option has its own light", () => {
  it('quick + heat dry → "press until <name> is lit", status light never pressed', async () => {
    const a = await answerGoal(
      dishwasher,
      "run a quick wash with heat dry",
      fakeAsk([{ recipeId: "quick_heat_dry" }]),
    );
    expect(a.words.slice(0, 3)).toEqual([
      "Press Cycles until Quick is lit",
      "Press Options (Heat Dry / Extended Dry) until Heat Dry is lit",
      "Press Start",
    ]);
    expect(a.steps.some((s) => s.controlId === "sanitized")).toBe(false);
  });

  it("high temp goes to the right-hand Options button", () => {
    const r = applyRules(dishwasher, "heavy wash with high temp", [
      { controlId: "cycles", action: "press" },
      { controlId: "options_right", action: "press" },
    ]);
    expect(r.steps.map((s) => stepWords(dishwasher, s))).toEqual([
      "Press Cycles until Heavy is lit",
      "Press Options (Sani Rinse / High Temp) until High Temp is lit",
    ]);
  });

  it("a press count on Cycles with no cycle named becomes press-until-lit", () => {
    const r = applyRules(dishwasher, "pick a wash cycle", [
      { controlId: "cycles", action: "press", times: 3 },
    ]);
    expect(r.steps).toEqual([
      { controlId: "cycles", action: "press_until", until: "the one you want" },
    ]);
    expect(r.fired).toContain("R4 press count → press until lit");
  });

  it("status lights are dropped even when a goal names them", () => {
    const r = applyRules(dishwasher, "is it clean", [{ controlId: "clean", action: "press" }]);
    expect(r.steps).toEqual([]);
    expect(r.fired).toContain("R0 status light dropped");
  });
});

describe("fridge speaker: hold unknown", () => {
  it("before the correction the printed hold made it a hold (the bug)", () => {
    const r = applyRules(fridge, "turn the sound off", [
      { controlId: "sound_button", action: "press" },
    ]);
    expect(r.steps[0]?.action).toBe("hold");
  });

  it("after the correction: pressed when the goal names it, never held", async () => {
    const a = await answerGoal(
      speakerUnknown,
      "turn the sound off",
      fakeAsk([{ recipeId: "toggle_alert_sounds" }]),
    );
    expect(a.steps).toEqual([{ controlId: "sound_button", action: "press" }]);
  });

  it("never added to a goal that doesn't name it", () => {
    const r = applyRules(speakerUnknown, "turn on fast cool", [
      { controlId: "fridge_button", action: "hold", seconds: 3 },
      { controlId: "sound_button", action: "hold", seconds: 3 },
    ]);
    expect(r.steps).toEqual([{ controlId: "fridge_button", action: "hold", seconds: 3 }]);
  });
});

describe("R8: a run goal ends with Start", () => {
  it("adds Start when the answer picks a cycle but never presses Start", () => {
    const r = applyRules(dishwasher, "run a heavy wash with high temp", [
      { controlId: "cycles", action: "press" },
      { controlId: "options_right", action: "press" },
    ]);
    expect(r.steps.at(-1)).toEqual({ controlId: "start", action: "press" });
    expect(r.fired).toContain("R8 Start added for a run goal");
  });

  it("doesn't add Start when the goal only picks a setting", () => {
    const r = applyRules(dishwasher, "choose the heavy cycle", [
      { controlId: "cycles", action: "press" },
    ]);
    expect(r.steps.some((s) => s.controlId === "start")).toBe(false);
  });
});
