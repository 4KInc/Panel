/**
 * The owner's microwave try-out (2026-11-25), as synthetic tests: a made-up keypad microwave with
 * the same shape as the taught map, and fake model answers that reproduce what went wrong.
 */
import { describe, expect, it } from "vitest";
import {
  answerGoal,
  CANT_LINE,
  expandRecipe,
  fixComposedNumbers,
  fromRawMap,
  goalWantsHold,
  holdOnly,
  powerFromGoal,
  SAFETY_LINE,
  UNCLEAR_LINE,
  validateFill,
  type AskJson,
  type Recipe,
  type Step,
} from "../src";
import { ctl, microwave } from "./helpers";

function fakeAsk(answers: unknown[]): AskJson {
  return async () => {
    const next = answers.shift();
    if (next === undefined) throw new Error("no more fake answers");
    return typeof next === "string" ? next : JSON.stringify(next);
  };
}

const ids = (a: { steps: { controlId: string; action: string }[] }) =>
  a.steps.map((s) => (s.action === "press" ? s.controlId : `${s.action}:${s.controlId}`));

describe("try-out 1: never show an empty answer as success", () => {
  it('"lock the controls" holds Set Clock (Lock Control) for 3 s; R2 no longer drops it', async () => {
    const a = await answerGoal(
      microwave,
      "lock the controls",
      fakeAsk([{ recipeId: "none" }, { steps: [{ controlId: "set_clock", action: "press" }] }]),
    );
    expect(a.steps).toEqual([{ controlId: "set_clock", action: "hold", seconds: 3 }]);
    expect(a.words[0]).toBe("Hold Set Clock Lock Control for 3 seconds");
    expect(a.noAnswer).toBeNull();
  });

  it("live: the lock_controls recipe (hold Set Clock) survives R2 although the label holds both names", async () => {
    const a = await answerGoal(
      microwave,
      "lock the controls",
      fakeAsk([{ recipeId: "lock_controls" }]),
    );
    expect(a.mode).toBe("recipe");
    expect(a.steps).toEqual([{ controlId: "set_clock", action: "hold", seconds: 3 }]);
  });

  it("no steps left after the rules → the couldn't-work-it-out line, never a blank list", async () => {
    // An unasked cancel-like timed control is all the model gave: R2 drops it.
    const a = await answerGoal(
      microwave,
      "make it quieter",
      fakeAsk([{ recipeId: "none" }, { steps: [{ controlId: "add_30", action: "press" }] }]),
    );
    expect(a.steps).toEqual([]);
    expect(a.mode).toBe("none");
    expect(a.noAnswer).toBe("unclear");
    expect(a.words).toEqual([UNCLEAR_LINE, SAFETY_LINE]);
  });
});

describe("try-out 2: hold beats press when the panel prints a hold", () => {
  const display = microwave.controls.find((c) => c.id === "display");
  const clock = microwave.controls.find((c) => c.id === "set_clock");
  it("a printed hold with no second name is hold-only; a second name is a separate hold job", () => {
    expect(display && holdOnly(display)).toBe(true);
    expect(clock && holdOnly(clock)).toBe(false);
    expect(clock && goalWantsHold("lock the controls", clock)).toBe(true);
    expect(clock && goalWantsHold("set the clock", clock)).toBe(false);
  });

  it('"turn the display off" holds Display On/Off for 3 s, even though the goal names it', async () => {
    const a = await answerGoal(
      microwave,
      "turn the display off",
      fakeAsk([{ recipeId: "none" }, { steps: [{ controlId: "display", action: "press" }] }]),
    );
    expect(a.steps).toEqual([{ controlId: "display", action: "hold", seconds: 3 }]);
    expect(a.words[0]).toBe("Hold Display On/Off for 3 seconds");
  });

  it("live: the model picks the mute task for the display → rejected, composed, held", async () => {
    const a = await answerGoal(
      microwave,
      "turn the display off",
      fakeAsk([
        { recipeId: "toggle_mute" },
        { steps: [{ controlId: "display", action: "press" }] },
      ]),
    );
    expect(a.mismatch).toMatch(/leaves out Display On\/Off \(named\)/);
    expect(a.steps).toEqual([{ controlId: "display", action: "hold", seconds: 3 }]);
  });

  it('"set the clock" stays a press on Set Clock', async () => {
    const a = await answerGoal(
      microwave,
      "set the clock",
      fakeAsk([{ recipeId: "none" }, { steps: [{ controlId: "set_clock", action: "press" }] }]),
    );
    expect(a.steps[0]).toEqual({ controlId: "set_clock", action: "press" });
  });

  it("the map parser sets hold for printed hold text with no second name", () => {
    const m = fromRawMap({
      appliance: "test",
      controls: [
        { ...ctl("d", "Display On/Off", { holdSeconds: 3 }), box_2d: [0, 0, 1, 1] },
        {
          ...ctl("c", "Set Clock", { holdSeconds: 3, holdFunction: "lock control panel" }),
          box_2d: [0, 0, 1, 1],
        },
        { ...ctl("f", "Reset Filter Hold 3 Sec"), box_2d: [0, 0, 1, 1] },
      ],
    });
    expect(m.controls.map((c) => [c.id, c.pressMode, c.holdSeconds])).toEqual([
      ["d", "hold", 3],
      ["c", "press", 3],
      ["f", "hold", 3],
    ]);
  });
});

describe("try-out 3: never invent numbers", () => {
  it("validateFill rejects numbers the goal doesn't give", () => {
    const ok = (f: object, goal: string) => validateFill(microwave, f, goal);
    expect(ok({ recipeId: "defrost_timed", minutes: 1, seconds: 23 }, "defrost chicken")).toMatch(
      /minutes 1, seconds 23 not in the goal/,
    );
    expect(ok({ recipeId: "cook_timed", minutes: 1, seconds: 30 }, "cook for 1:30")).toBeNull();
    expect(ok({ recipeId: "cook_timed", seconds: 90 }, "cook for 90 seconds")).toBeNull();
    expect(ok({ recipeId: "cook_with_power", power: 5 }, "heat at half power")).toBeNull();
    expect(ok({ recipeId: "cook_with_power", power: 7 }, "heat at half power")).toMatch(/power 7/);
    expect(ok({ recipeId: "none" }, "defrost chicken")).toBeNull();
  });

  it('"defrost chicken" (compose with made-up 1 2 3) → Defrost, "Enter the weight or time", Start', async () => {
    const a = await answerGoal(
      microwave,
      "defrost chicken",
      fakeAsk([
        { recipeId: "none" },
        {
          steps: ["defrost", "digit_1", "digit_2", "digit_3", "start_pause"].map((controlId) => ({
            controlId,
            action: "press",
          })),
        },
      ]),
    );
    expect(ids(a)).toEqual(["defrost", "enter:digit_1", "start_pause"]);
    expect(a.words.slice(0, 3)).toEqual([
      "Press Defrost Weight/Time",
      "Enter the weight or time on the number pad",
      "Press Start Pause",
    ]);
  });

  it('a matched recipe with no time given → "Enter the time", and made-up fills are dropped', async () => {
    // The model fills a time anyway, twice: the pick is kept, the numbers are not.
    const bad = { recipeId: "defrost_timed", minutes: 1, seconds: 23 };
    const a = await answerGoal(microwave, "defrost chicken", fakeAsk([bad, bad]));
    expect(a.mode).toBe("recipe");
    expect(ids(a)).toEqual(["defrost", "enter:digit_0", "start_pause"]);
    expect(a.words[1]).toBe("Enter the time on the number pad");
  });
});

describe("live: on-device zeros are blanks, not made-up numbers", () => {
  it("zeros the goal doesn't write pass validateFill (no re-ask) and are dropped", async () => {
    const zeros = {
      recipeId: "quick_30",
      minutes: 0,
      seconds: 0,
      power: 0,
      temperature: 0,
      count: 0,
    };
    expect(validateFill(microwave, zeros, "cook for 30 seconds")).toBeNull();
    const a = await answerGoal(microwave, "cook for 30 seconds", fakeAsk([zeros]));
    expect(a.reasks).toBe(0);
    expect(a.fill).toEqual({ recipeId: "quick_30" });
    expect(ids(a)).toEqual(["add_30"]);
  });

  it("a real 0 in a time is kept (1 minute 0 seconds → 1 0 0)", async () => {
    const a = await answerGoal(
      microwave,
      "cook for 1 minute",
      fakeAsk([{ recipeId: "cook_timed", minutes: 1, seconds: 0, power: 0 }]),
    );
    expect(a.reasks).toBe(0);
    expect(ids(a)).toEqual(["cook_time", "digit_1", "digit_0", "digit_0", "start_pause"]);
  });
});

describe("try-out 4: the fallback keeps the goal's numbers", () => {
  it("reads power from the goal", () => {
    expect(powerFromGoal("heat at half power for 2 minutes")).toBe(5);
    expect(powerFromGoal("cook at power 7")).toBe(7);
    expect(powerFromGoal("power level 3 for a minute")).toBe(3);
    expect(powerFromGoal("70% power")).toBe(7);
    expect(powerFromGoal("full power")).toBe(10);
    expect(powerFromGoal("cook for 2 minutes")).toBeNull();
  });

  const want = [
    "cook_time",
    "digit_2",
    "digit_0",
    "digit_0",
    "power_level",
    "digit_5",
    "start_pause",
  ];
  it("compose (Cook Time → Power Level → Start) gets 2 0 0 and 5 typed in", async () => {
    const a = await answerGoal(
      microwave,
      "heat at half power for 2 minutes",
      fakeAsk([
        // Asked again (the goal gives a time); the model still says none.
        { recipeId: "none" },
        { recipeId: "none" },
        {
          steps: ["cook_time", "power_level", "start_pause"].map((controlId) => ({
            controlId,
            action: "press",
          })),
        },
      ]),
    );
    expect(ids(a)).toEqual(want);
    expect(a.mode).toBe("fallback");
  });

  it("the recipe fills half power as 5 from the goal when the model leaves it out", async () => {
    const a = await answerGoal(
      microwave,
      "heat at half power for 2 minutes",
      fakeAsk([{ recipeId: "cook_with_power", minutes: 2 }]),
    );
    expect(a.mode).toBe("recipe");
    expect(ids(a)).toEqual(want);
  });

  it("digits the goal does give are kept as they are", () => {
    const r = fixComposedNumbers(microwave, "cook for 1 minute 30 seconds", [
      { controlId: "cook_time", action: "press" },
      { controlId: "digit_1", action: "press" },
      { controlId: "digit_3", action: "press" },
      { controlId: "digit_0", action: "press" },
    ]);
    expect(r.fired).toEqual([]);
    expect(r.steps).toHaveLength(4);
  });

  it('an Enter step becomes the goal\'s one number, typed (never "enter the amount")', () => {
    const r = fixComposedNumbers(microwave, "enter the code 1234", [
      { controlId: "digit_1", action: "enter" },
      { controlId: "start_pause", action: "press" },
    ]);
    expect(r.steps.map((s) => [s.controlId, s.action])).toEqual([
      ["digit_1", "press"],
      ["digit_2", "press"],
      ["digit_3", "press"],
      ["digit_4", "press"],
      ["start_pause", "press"],
    ]);
    expect(r.fired).toEqual(["goal number 1234 typed for an enter step"]);
  });

  it("an Enter step after a power button is left to the power rule", () => {
    const steps: Step[] = [
      { controlId: "power_level", action: "press" },
      { controlId: "digit_1", action: "enter" },
      { controlId: "start_pause", action: "press" },
    ];
    expect(fixComposedNumbers(microwave, "heat it at power 7", steps).steps).toEqual(steps);
  });

  it("1:30 and 30 seconds still match the try-out's right answers", () => {
    const rec = microwave.recipes[0] as Recipe;
    expect(
      expandRecipe(
        microwave,
        rec,
        { recipeId: "cook_timed" },
        "cook for 1 minute 30 seconds",
      ).steps.map((s) => s.controlId),
    ).toEqual(["cook_time", "digit_1", "digit_3", "digit_0", "start_pause"]);
  });
});

describe("try-out 6: out-of-scope goals", () => {
  it('"make toast": the model finds nothing → "This panel can\'t do that.", no steps', async () => {
    const a = await answerGoal(
      microwave,
      "make toast",
      fakeAsk([{ recipeId: "none" }, { steps: [] }]),
    );
    expect(a.steps).toEqual([]);
    expect(a.noAnswer).toBe("cant");
    expect(a.words).toEqual([CANT_LINE, SAFETY_LINE]);
  });

  it('live: "make toast" composed as made-up digits + Start → "can\'t do that", no steps', async () => {
    const a = await answerGoal(
      microwave,
      "make toast",
      fakeAsk([
        { recipeId: "none" },
        {
          steps: ["digit_1", "digit_2", "digit_3", "start_pause"].map((controlId) => ({
            controlId,
            action: "press",
          })),
        },
      ]),
    );
    expect(a.steps).toEqual([]);
    expect(a.noAnswer).toBe("cant");
    expect(a.words).toEqual([CANT_LINE, SAFETY_LINE]);
  });

  it("the model says the appliance can't do it (possible: false) → \"can't do that\", steps ignored", async () => {
    const a = await answerGoal(
      microwave,
      "make toast",
      fakeAsk([
        { recipeId: "none" },
        {
          possible: false,
          steps: ["defrost", "digit_7", "digit_0", "start_pause"].map((controlId) => ({
            controlId,
            action: "press",
          })),
        },
      ]),
    );
    expect(a.steps).toEqual([]);
    expect(a.noAnswer).toBe("cant");
  });

  it('live: "make toast" matched to the timed-cook task (Cook Time dropped by R2) → "can\'t do that"', async () => {
    const a = await answerGoal(microwave, "make toast", fakeAsk([{ recipeId: "cook_timed" }]));
    expect(a.steps).toEqual([]);
    expect(a.noAnswer).toBe("cant");
  });

  it("generic steps are kept when the goal does speak about this panel", async () => {
    const a = await answerGoal(
      microwave,
      "start cooking for 2 minutes",
      fakeAsk([
        // Asked again (the goal gives a time); the model still says none.
        { recipeId: "none" },
        { recipeId: "none" },
        {
          steps: ["digit_2", "digit_0", "digit_0", "start_pause"].map((controlId) => ({
            controlId,
            action: "press",
          })),
        },
      ]),
    );
    expect(a.steps.map((s) => s.controlId)).toEqual([
      "digit_2",
      "digit_0",
      "digit_0",
      "start_pause",
    ]);
  });
});
