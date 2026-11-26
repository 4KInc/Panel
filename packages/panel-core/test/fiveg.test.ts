// 5g: R2 drops a setting step the goal didn't ask for (Power Level), even from a recipe, unless a
// person confirmed that control and the recipe marks it required. Made-up microwave, no brand.
import { describe, expect, it } from "vitest";
import { answerGoal, applyRules, type AskJson, type Control, type PanelMap } from "../src";
import { ctl, map } from "./helpers";

function fakeAsk(answers: unknown[]): AskJson {
  return async () => {
    const next = answers.shift();
    if (next === undefined) throw new Error("no more fake answers");
    return JSON.stringify(next);
  };
}

const digits = [..."1234567890"].map((d) =>
  ctl(`digit_${d}`, d, { kind: "keypad_digit", group: "keypad" }),
);
/** A fresh read, every confirm question skipped: nothing confirmed. Power Level as read live. */
export const freshMicrowave: PanelMap = map(
  [
    ctl("cook_time", "Cook Time", { group: "time", function: "set cooking duration manually" }),
    ctl("power_level", "Power Level", {
      group: "option",
      function: "adjust microwave cooking power level",
    }),
    ctl("add_30", "Add 30 Sec", { group: "time", function: "add 30 seconds of cooking time" }),
    ...digits,
    ctl("start", "Start Pause", { group: "start" }),
  ],
  {
    appliance: "microwave",
    recipes: [
      {
        id: "timed_cook",
        goal: "cook for {minutes} min {seconds} s at power {power}",
        params: ["minutes", "seconds", "power"],
        options: [],
        steps: [
          { action: "press", controlId: "cook_time" },
          { action: "enter_time" },
          { action: "press", controlId: "power_level" },
          { action: "enter_number", param: "power" },
          { action: "press", controlId: "start", required: true },
        ],
      },
    ],
  },
);
const confirmed = (m: PanelMap): PanelMap => ({
  ...m,
  controls: m.controls.map((c): Control => ({ ...c, confirmed: true })),
});
const labels = (m: PanelMap, a: { steps: readonly { controlId: string; action: string }[] }) =>
  a.steps.map((s) => `${s.action} ${m.controls.find((c) => c.id === s.controlId)?.label}`);

const FIVE = ["press Cook Time", "press 1", "press 3", "press 0", "press Start Pause"];

describe("5g: unasked setting steps", () => {
  it("fresh read, questions skipped: 'cook for 1 minute 30 seconds' is the 5-step answer", async () => {
    const a = await answerGoal(
      freshMicrowave,
      "cook for 1 minute 30 seconds",
      fakeAsk([{ recipeId: "timed_cook", minutes: 1, seconds: 30 }]),
    );
    expect(labels(freshMicrowave, a)).toEqual(FIVE);
    expect(a.words.join(" ")).not.toMatch(/power level/i);
  });

  it("the confirmed map gives the same 5 steps", async () => {
    const m = confirmed(freshMicrowave);
    const a = await answerGoal(
      m,
      "cook for 1 minute 30 seconds",
      fakeAsk([{ recipeId: "timed_cook", minutes: 1, seconds: 30 }]),
    );
    expect(labels(m, a)).toEqual(FIVE);
  });

  it("a goal that asks for power keeps Power Level and its number", async () => {
    const a = await answerGoal(
      freshMicrowave,
      "heat at half power for 2 minutes",
      fakeAsk([{ recipeId: "timed_cook", minutes: 2, seconds: 0, power: 5 }]),
    );
    const l = labels(freshMicrowave, a);
    expect(l).toContain("press Power Level");
    expect(l.indexOf("press Power Level")).toBeLessThan(l.indexOf("press Start Pause"));
  });

  it("drops the 'Enter …' step that belongs to a dropped setting, and only that one", () => {
    const r = applyRules(freshMicrowave, "cook for 1 minute 30 seconds", [
      { controlId: "cook_time", action: "press" },
      { controlId: "digit_1", action: "enter", until: "the cook time" },
      { controlId: "power_level", action: "press" },
      { controlId: "digit_1", action: "enter", until: "the power level" },
      { controlId: "start", action: "press" },
    ]);
    expect(r.steps.map((s) => `${s.action} ${s.until ?? s.controlId}`)).toEqual([
      "press cook_time",
      "enter the cook time",
      "press start",
    ]);
    expect(r.fired).toContain("R2 unasked timed/cancel/setting/unknown dropped");
  });

  it("required + confirmed keeps an unasked setting; required alone doesn't", () => {
    const steps = [
      { controlId: "power_level", action: "press" as const, required: true },
      { controlId: "start", action: "press" as const },
    ];
    expect(applyRules(freshMicrowave, "start it", steps).steps.map((s) => s.controlId)).toEqual([
      "start",
    ]);
    expect(
      applyRules(confirmed(freshMicrowave), "start it", steps).steps.map((s) => s.controlId),
    ).toEqual(["power_level", "start"]);
  });

  it("can be switched off with R2", () => {
    const r = applyRules(
      freshMicrowave,
      "cook for 1 minute 30 seconds",
      [{ controlId: "power_level", action: "press" }],
      { R2: false },
    );
    expect(r.steps.map((s) => s.controlId)).toEqual(["power_level"]);
  });
});

describe("live microwave scan: a clock-style time keeps the time button (R2)", () => {
  it.each(["heat for 1:30", "cook for 1:30", "cook for 0:45"])("%s keeps Cook Time", (goal) => {
    const steps = [
      { controlId: "cook_time", action: "press" as const },
      { controlId: "digit_1", action: "press" as const },
      { controlId: "start", action: "press" as const },
    ];
    const r = applyRules(freshMicrowave, goal, steps);
    expect(r.steps[0]?.controlId).toBe("cook_time");
    expect(r.fired.some((f) => f.startsWith("R2"))).toBe(false);
  });

  it("a goal with no time still drops the unasked time button", () => {
    const r = applyRules(freshMicrowave, "make popcorn", [
      { controlId: "cook_time", action: "press" },
      { controlId: "start", action: "press" },
    ]);
    expect(r.steps.map((s) => s.controlId)).toEqual(["start"]);
  });
});
