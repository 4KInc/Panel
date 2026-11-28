/** 5a: time added per press, dial turns with no position, R2 for steppers and mode buttons. */
import { describe, expect, it } from "vitest";
import {
  chooseAnswer,
  addsTime,
  answerGoal,
  applyRules,
  clockText,
  expandRecipe,
  confirmQuestions,
  fromRawMap,
  secondsFromAnswer,
  stepSeconds,
  stepWords,
  type AskJson,
} from "../src";
import { buttonDryer, ctl, map, microwave } from "./helpers";

function fakeAsk(answers: unknown[]): AskJson {
  return async () => {
    const next = answers.shift();
    if (next === undefined) throw new Error("no more fake answers");
    return JSON.stringify(next);
  };
}
const said = (m: typeof microwave, steps: { controlId: string }[]) =>
  steps.map((s) => stepWords(m, s as never));

describe("5a.1 time added per press", () => {
  it("knows which buttons add time, and by how much", () => {
    const add30 = microwave.controls.find((c) => c.id === "add_30");
    expect(add30 && addsTime(add30)).toBe(true);
    expect(add30 && stepSeconds(add30)).toBe(30);
    expect(stepSeconds(ctl("p", "+1 Min"))).toBe(60);
    expect(addsTime(ctl("t", "Cook Time", { function: "set the cooking time" }))).toBe(false);
    expect(
      addsTime(ctl("t", "Timer On/Off", { function: "start or stop the kitchen timer" })),
    ).toBe(false);
    expect(addsTime(ctl("x", "Add Time", { function: "add more cooking time" }))).toBe(true);
    expect(stepSeconds(ctl("x", "Add Time", { function: "add more cooking time" }))).toBeNull();
  });

  it("1:30 with +30 Sec → press 3 times", () => {
    const r = applyRules(microwave, "cook for 1 minute 30 seconds", [
      { controlId: "add_30", action: "press" },
    ]);
    expect(r.steps).toEqual([{ controlId: "add_30", action: "press", times: 3 }]);
    expect(said(microwave, r.steps)).toEqual(["Press Add 30 Sec 3 times"]);
    expect(r.fired).toContain("R7 presses from the time per press");
  });

  it("2 minutes → 4 presses; 30 seconds → 1 press", () => {
    expect(
      applyRules(microwave, "cook for 2 minutes", [{ controlId: "add_30", action: "press" }]).steps,
    ).toEqual([{ controlId: "add_30", action: "press", times: 4 }]);
    expect(
      applyRules(microwave, "cook for 30 seconds", [
        { controlId: "add_30", action: "press", times: 3 },
      ]).steps,
    ).toEqual([{ controlId: "add_30", action: "press" }]);
  });

  it("a time it can't reach in whole presses → press until the display shows it", () => {
    const r = applyRules(microwave, "cook for 45 seconds", [
      { controlId: "add_30", action: "press" },
    ]);
    expect(said(microwave, r.steps)).toEqual([
      "Press Add 30 Sec until the display shows 45 seconds",
    ]);
  });

  it("unknown step size → press until the display shows 1:30", () => {
    const m = map([ctl("more", "Add Time", { function: "add more cooking time" })]);
    const r = applyRules(m, "cook for 1 minute 30 seconds", [
      { controlId: "more", action: "press" },
    ]);
    expect(said(m, r.steps)).toEqual(["Press Add Time until the display shows 1:30"]);
    expect(r.fired).toContain("R7 press until the time shows");
  });

  it("the confirm step asks how much each press adds", () => {
    const qs = confirmQuestions(microwave);
    expect(qs.find((q) => q.id === "add_30:adds")?.question).toBe(
      "Each press of Add 30 Sec adds how much? (my guess: 30 seconds)",
    );
    const m = map([ctl("more", "Add Time", { function: "add more cooking time" })]);
    expect(confirmQuestions(m).find((q) => q.id === "more:adds")?.question).toBe(
      "Each press of Add Time adds how much?",
    );
  });

  it("an answer in the confirm step overrides the label", () => {
    const m = map([ctl("more", "Add Time", { function: "add more", addsSeconds: 60 })]);
    expect(
      applyRules(m, "cook for 3 minutes", [{ controlId: "more", action: "press" }]).steps,
    ).toEqual([{ controlId: "more", action: "press", times: 3 }]);
  });

  it("parses confirm answers and prints clock times", () => {
    expect(secondsFromAnswer("30 seconds")).toBe(30);
    expect(secondsFromAnswer("1 minute")).toBe(60);
    expect(secondsFromAnswer("a minute")).toBe(60);
    expect(secondsFromAnswer("I don't know")).toBeNull();
    expect(clockText(90)).toBe("1:30");
    expect(clockText(45)).toBe("45 seconds");
  });

  it("the map parser records the step size from the label", () => {
    const m = fromRawMap({
      appliance: "microwave",
      controls: [
        {
          ...ctl("add_30", "Add 30 Sec", { group: "time", function: "add 30 seconds" }),
          box_2d: [0, 0, 10, 10],
        },
      ],
    });
    expect(m.controls[0]?.addsSeconds).toBe(30);
  });

  it("end to end: the +30 recipe picked for 1:30 presses it 3 times", async () => {
    const a = await answerGoal(
      microwave,
      "cook for 1 minute 30 seconds",
      fakeAsk([{ recipeId: "quick_30" }]),
    );
    expect(a.words[0]).toBe("Press Add 30 Sec 3 times");
  });
});

const P = (controlId: string, extra: Record<string, unknown> = {}) => ({
  controlId,
  action: "press" as const,
  ...extra,
});

describe("5a.2 dial turns with no position", () => {
  it('live bug: "Turn the dial to Cycle" → dropped, one short question', () => {
    const r = applyRules(buttonDryer, "timed dry for 40 minutes on low heat", [
      { controlId: "cycle_dial", action: "turn_to", until: "Cycle" },
    ]);
    expect(r.steps).toEqual([]);
    expect(r.questions).toEqual([
      {
        text: "Which cycle should the dial be on?",
        controlId: "cycle_dial",
        choices: ["Normal", "Cottons", "Delicates", "Speed Dry"],
      },
    ]);
  });

  it("fills the position the goal names", () => {
    const r = applyRules(buttonDryer, "dry delicates", [
      { controlId: "cycle_dial", action: "turn_to" },
    ]);
    expect(r.steps).toEqual([
      { controlId: "cycle_dial", action: "turn_to", until: "Delicates" },
      P("start"),
    ]);
  });

  it("a recipe's dial step with no position asks instead of falling back", async () => {
    const m = {
      ...buttonDryer,
      recipes: [
        {
          id: "run_cycle",
          goal: "dry with the {option} cycle",
          params: ["option" as const],
          options: [],
          steps: [
            { action: "press" as const, controlId: "power" },
            { action: "choose" as const, controlId: "cycle_dial", param: "option" as const },
            { action: "press" as const, controlId: "start" },
          ],
        },
      ],
    };
    // Names the dial (not a vague "dry my clothes", which is asked up front: vague.test.ts).
    const a = await answerGoal(
      m,
      "dry a load using the dial",
      fakeAsk([{ recipeId: "run_cycle" }]),
    );
    expect(a.mode).toBe("recipe");
    expect(a.questions).toEqual([
      {
        text: "Which cycle should the dial be on?",
        controlId: "cycle_dial",
        choices: ["Normal", "Cottons", "Delicates", "Speed Dry"],
      },
    ]);
    expect(a.words).toContain("Which cycle should the dial be on?");
    expect(a.steps.map((s) => s.controlId)).toEqual(["power", "start"]);
  });
});

describe("5a.3 R2 covers setting buttons and mode buttons", () => {
  it("an unasked Level step is dropped; the asked Temp stays", () => {
    const r = applyRules(buttonDryer, "dry on low heat", [P("level"), P("temp"), P("start")]);
    expect(r.steps.map((s) => s.controlId)).toEqual(["temp", "start"]);
  });

  it('"dry" in "timed dry" belongs to Time Dry, not Level\'s "Dry"', () => {
    const r = applyRules(buttonDryer, "timed dry for 40 minutes on low heat", [
      P("time_dry"),
      { controlId: "level", action: "press_until", until: "Dry" },
    ]);
    expect(r.steps.map((s) => s.controlId)).toEqual(["time_dry", "start"]);
  });

  it("Level is kept when the goal asks for a dryness level", () => {
    const r = applyRules(buttonDryer, "dry to more dry", [P("level")]);
    expect(r.steps[0]).toEqual({ controlId: "level", action: "press_until", until: "More Dry" });
  });

  it("a recipe step marked required is kept once a person confirmed that control (5g)", () => {
    const confirmed = {
      ...buttonDryer,
      controls: buttonDryer.controls.map((x) => (x.id === "level" ? { ...x, confirmed: true } : x)),
    };
    const r = applyRules(confirmed, "dry on low heat", [P("level", { required: true }), P("temp")]);
    expect(r.steps.map((s) => s.controlId)).toEqual(["level", "temp", "start"]);
  });

  it("an unconfirmed control's 'required' doesn't force an unasked setting (5g)", () => {
    const r = applyRules(buttonDryer, "dry on low heat", [
      P("level", { required: true }),
      P("temp"),
    ]);
    expect(r.steps.map((s) => s.controlId)).toEqual(["temp", "start"]);
  });

  it("an unasked mode button is dropped", () => {
    const m = map([ctl("mode", "Mode", { group: "mode" }), ctl("up", "Up", { kind: "arrow_up" })]);
    expect(applyRules(m, "warmer", [P("mode"), P("up")]).steps).toEqual([P("up")]);
  });
});

describe("5a.4 the live dryer answer, all three fixes together", () => {
  it("timed dry for 40 minutes on low heat", () => {
    const live = [
      P("power"),
      { controlId: "cycle_dial", action: "turn_to" as const, until: "Cycle" },
      { controlId: "level", action: "press_until" as const, until: "Dry" },
      { controlId: "temp", action: "press_until" as const, until: "Low" },
      P("time_dry"),
      P("start"),
    ];
    const r = applyRules(buttonDryer, "timed dry for 40 minutes on low heat", live);
    expect(r.steps.map((s) => stepWords(buttonDryer, s))).toEqual([
      "Press Power",
      "Press Temp until Low is lit",
      "Press Time Dry Press To Add More Time until the display shows 40 minutes",
      "Press Start Pause",
    ]);
    expect(r.questions?.[0]?.text).toBe("Which cycle should the dial be on?");
  });
});

describe("5a live follow-ups", () => {
  it('"add 30 seconds three times" → 3 presses (the count wins)', () => {
    expect(applyRules(microwave, "add 30 seconds three times", [P("add_30")]).steps).toEqual([
      { controlId: "add_30", action: "press", times: 3 },
    ]);
  });

  it('"cook for 2 minutes using add 30 seconds" → Add 30 Sec 4 times, no Cook Time digits', () => {
    const r = applyRules(microwave, "cook for 2 minutes using add 30 seconds", [
      P("cook_time"),
      P("digit_2"),
      P("add_30"),
      P("start_pause"),
    ]);
    expect(r.steps).toEqual([
      { controlId: "add_30", action: "press", times: 4 },
      { controlId: "start_pause", action: "press" },
    ]);
  });

  it('"normal" picks the one dial position that has it ("Normal Mixed Load")', () => {
    const m = map(
      [
        ctl("dial", "Cycle", {
          kind: "dial",
          group: "cycle",
          options: ["Normal Mixed Load", "Cottons", "Speed Dry"],
        }),
      ],
      { appliance: "clothes dryer" },
    );
    expect(
      applyRules(m, "dry a normal load on medium heat", [{ controlId: "dial", action: "turn_to" }])
        .steps,
    ).toEqual([{ controlId: "dial", action: "turn_to", until: "Normal Mixed Load" }]);
    expect(
      applyRules(m, "dry it", [{ controlId: "dial", action: "turn_to", until: "Normal" }]).steps,
    ).toEqual([{ controlId: "dial", action: "turn_to", until: "Normal Mixed Load" }]);
    // "dry" on a dryer is the verb, not "Speed Dry".
    expect(
      applyRules(m, "dry my clothes", [{ controlId: "dial", action: "turn_to" }]).questions,
    ).toHaveLength(1);
  });

  it("an unasked on/off extra (Signal) is dropped; a named one stays", () => {
    const m = map([
      ctl("signal", "Signal", { group: "other", function: "Toggles end of cycle signal" }),
      ctl("start", "Start", { group: "start" }),
    ]);
    expect(applyRules(m, "dry on low", [P("signal"), P("start")]).steps).toEqual([P("start")]);
    expect(applyRules(m, "turn the signal off", [P("signal")]).steps).toEqual([P("signal")]);
  });
});

describe("5a live follow-ups, round 2", () => {
  it('"low heat" never picks "Air Fluff No Heat"; the dial asks instead', () => {
    const m = map(
      [
        ctl("dial", "Cycle", {
          kind: "dial",
          group: "cycle",
          options: ["Normal Mixed Load", "Speed Dry", "Air Fluff No Heat"],
        }),
      ],
      { appliance: "clothes dryer" },
    );
    const r = applyRules(m, "timed dry for 40 minutes on low heat", [
      { controlId: "dial", action: "turn_to" },
    ]);
    expect(r.steps).toEqual([]);
    expect(r.questions).toHaveLength(1);
  });

  it("a goal with the appliance's verb gets Start at the end (timed dry)", () => {
    const r = applyRules(buttonDryer, "timed dry for 40 minutes on low heat", [
      P("power"),
      { controlId: "temp", action: "press_until", until: "Low" },
      P("time_dry"),
    ]);
    expect(r.steps.at(-1)).toEqual(P("start"));
  });

  it("a setting-only goal on a dryer gets no Start", () => {
    const r = applyRules(buttonDryer, "set the temp to low", [
      { controlId: "temp", action: "press_until", until: "Low" },
    ]);
    expect(r.steps.some((s) => s.controlId === "start")).toBe(false);
  });
});

describe("dryer dial question: choices, named cycle or fabric, order", () => {
  const timed = [
    P("power"),
    { controlId: "temp", action: "press_until" as const, until: "Low" },
    P("time_dry"),
    P("start"),
  ];

  it("a run with no dial step asks which cycle, with the printed positions as choices", () => {
    const r = applyRules(buttonDryer, "timed dry for 40 minutes on low heat", timed);
    expect(r.steps.some((s) => s.controlId === "cycle_dial")).toBe(false);
    expect(r.questions).toEqual([
      {
        text: "Which cycle should the dial be on?",
        controlId: "cycle_dial",
        choices: ["Normal", "Cottons", "Delicates", "Speed Dry"],
      },
    ]);
    expect(r.fired).toContain("R8 cycle dial not set: ask");
  });

  // The Scan's everyday words for each position (model-written per map, never a fixed list).
  const worded = {
    ...buttonDryer,
    controls: buttonDryer.controls.map((c) =>
      c.id === "cycle_dial"
        ? {
            ...c,
            optionAliases: [
              { option: "Cottons", aliases: ["towels", "sheets", "jeans", "heavy load"] },
              { option: "Delicates", aliases: ["silk", "wool", "gentle"] },
              { option: "Normal", aliases: ["everyday clothes", "mixed load"] },
            ],
          }
        : c,
    ),
  };

  it('a fabric in the goal picks the position: "towels" → Cottons, right after Power', () => {
    const r = applyRules(worded, "timed dry towels for 40 min on low", timed);
    expect(r.steps.slice(0, 2)).toEqual([
      P("power"),
      { controlId: "cycle_dial", action: "turn_to", until: "Cottons" },
    ]);
    expect(r.questions).toBeUndefined();
  });

  it("a cycle named in the goal is used; the model's dial step moves to right after Power", () => {
    const r = applyRules(buttonDryer, "timed dry on delicates for 30 minutes", [
      { controlId: "temp", action: "press_until", until: "Low" },
      { controlId: "cycle_dial", action: "turn_to", until: "Delicates" },
      P("power"),
      P("time_dry"),
      P("start"),
    ]);
    expect(r.steps.map((s) => s.controlId).slice(0, 2)).toEqual(["power", "cycle_dial"]);
    expect(r.fired).toContain("R8 cycle dial set right after Power");
  });

  it("with no Power step the dial goes first", () => {
    const r = applyRules(worded, "dry the sheets", [P("start")]);
    // Without the Scan's words for its positions, nothing is guessed: the dial is asked about.
    expect(applyRules(buttonDryer, "dry the sheets", [P("start")]).questions?.[0]?.controlId).toBe(
      "cycle_dial",
    );
    expect(r.steps).toEqual([
      { controlId: "cycle_dial", action: "turn_to", until: "Cottons" },
      P("start"),
    ]);
  });

  it("chooseAnswer adds the tapped position after Power and drops the question", async () => {
    const a = await answerGoal(
      buttonDryer,
      "timed dry for 40 minutes on low heat",
      fakeAsk([
        { recipeId: "none" },
        {
          possible: true,
          steps: [
            { controlId: "power", action: "press" },
            { controlId: "temp", action: "press" },
            { controlId: "time_dry", action: "press" },
            { controlId: "start", action: "press" },
          ],
        },
      ]),
    );
    expect(a.questions).toHaveLength(1);
    const b = chooseAnswer(buttonDryer, a, 0, "Cottons");
    expect(b.steps.slice(0, 2)).toEqual([
      P("power"),
      { controlId: "cycle_dial", action: "turn_to", until: "Cottons" },
    ]);
    expect(b.questions).toBeUndefined();
    expect(b.words).toContain("Turn Cycle to Cottons");
    expect(b.words).not.toContain("Which cycle should the dial be on?");
    // A choice that isn't a printed position changes nothing.
    expect(chooseAnswer(buttonDryer, a, 0, "Towels")).toBe(a);
  });
});

describe("one question per control", () => {
  it("an answer that turns the same dial twice (no position) asks once", () => {
    const r = applyRules(buttonDryer, "dry my clothes", [
      { controlId: "cycle_dial", action: "turn_to" },
      { controlId: "cycle_dial", action: "turn_to", until: "Cycle" },
      P("start"),
    ]);
    expect(r.questions).toHaveLength(1);
  });
});

describe("5d: no raw placeholders in steps", () => {
  const fridge = map([ctl("fridge", "Fridge", { group: "temperature" })]);
  const recipe = {
    id: "set",
    goal: "set the fridge to {temperature}",
    params: ["temperature" as const],
    options: [],
    steps: [{ action: "press_until" as const, controlId: "fridge", until: "{temperature}" }],
  };
  it("an unfilled {slot} makes the recipe miss a value instead of showing it", () => {
    const e = expandRecipe(fridge, recipe, { recipeId: "set" }, "fast cool");
    expect(e.steps).toEqual([]);
    expect(e.missing).toEqual(["temperature"]);
  });
  it("a filled {slot} is replaced by the value", () => {
    const e = expandRecipe(fridge, recipe, { recipeId: "set", temperature: 37 }, "set it to 37");
    expect(e.steps).toEqual([{ controlId: "fridge", action: "press_until", until: "37" }]);
  });
});
