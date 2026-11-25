// Round-4 fixes: two-part goals, option-light guard, kind enforcement, mode buttons, truncation.
// Synthetic maps only (never the holdout photos).
import { describe, expect, it } from "vitest";
import {
  answerGoal,
  applyRules,
  isTruncation,
  recipeMismatch,
  splitGoal,
  stepWords,
  validateCompose,
  type AskJson,
} from "../src";
import { ctl, map } from "./helpers";

function fakeAsk(answers: (unknown | Error)[]): AskJson & { prompts: string[] } {
  const prompts: string[] = [];
  const f: AskJson = async (_s, prompt) => {
    prompts.push(prompt);
    const next = answers.shift();
    if (next === undefined) throw new Error("no more fake answers");
    if (next instanceof Error) throw next;
    return typeof next === "string" ? next : JSON.stringify(next);
  };
  return Object.assign(f, { prompts });
}

describe("a. two-part goals are split in code", () => {
  it("splits on then / and then / after that / ; / ', ' + verb", () => {
    expect(splitGoal("open the menu, then go back")).toEqual(["open the menu", "go back"]);
    expect(splitGoal("open the menu and then go back")).toEqual(["open the menu", "go back"]);
    expect(splitGoal("start a quick wash; after that add a rinse")).toEqual([
      "start a quick wash",
      "add a rinse",
    ]);
    expect(splitGoal("open the menu, go back")).toEqual(["open the menu", "go back"]);
  });

  it("doesn't split plain 'and' or a comma before a non-verb", () => {
    expect(splitGoal("switch to heat and set it to 68")).toEqual([
      "switch to heat and set it to 68",
    ]);
    expect(splitGoal("cook for 2 minutes, at half power")).toEqual([
      "cook for 2 minutes, at half power",
    ]);
  });

  it("caps at 3 parts", () => {
    expect(splitGoal("press a, then press b, then press c, then press d")).toEqual([
      "press a",
      "press b",
      "press c, then press d",
    ]);
  });

  it("answers each part and joins the steps in order", async () => {
    const remote = map(
      [ctl("menu", "Menu", { group: "navigation" }), ctl("back", "Back", { group: "navigation" })],
      {
        recipes: [
          {
            id: "open_menu",
            goal: "open the menu",
            params: [],
            options: [],
            steps: [{ action: "press", controlId: "menu" }],
          },
          {
            id: "go_back",
            goal: "go back",
            params: [],
            options: [],
            steps: [{ action: "press", controlId: "back" }],
          },
        ],
      },
    );
    const a = await answerGoal(
      remote,
      "open the menu, then go back",
      fakeAsk([{ recipeId: "open_menu" }, { recipeId: "go_back" }]),
    );
    expect(a.parts).toHaveLength(2);
    expect(a.mode).toBe("recipe");
    expect(a.words.slice(0, 2)).toEqual(["Press Menu", "Press Back"]);
  });

  it("names a part it couldn't work out", async () => {
    const m = map([ctl("menu", "Menu")]);
    const a = await answerGoal(
      m,
      "open the menu, then make toast",
      fakeAsk([{ steps: [{ controlId: "menu", action: "press" }] }, "x", "y"]),
    );
    expect(a.words).toContain('I couldn\'t work out "make toast".');
    expect(a.mode).toBe("fallback");
  });
});

// A made-up dishwasher-like panel with two stepping option buttons.
const dish = map(
  [
    ctl("cycles", "Cycles", { group: "cycle", options: ["Normal", "Heavy"] }),
    ctl("dry", "Dry options", { group: "option", options: ["Heat Dry", "Extended Dry"] }),
    ctl("rinse", "Rinse options", { group: "option", options: ["Sani Rinse", "High Temp"] }),
    ctl("start", "Start", { group: "start" }),
  ],
  {
    recipes: [
      {
        id: "heavy_extended",
        goal: "heavy wash with extended dry",
        params: [],
        options: [],
        steps: [
          { action: "press_until", controlId: "cycles", until: "Heavy" },
          { action: "press_until", controlId: "dry", until: "Extended Dry" },
          { action: "press", controlId: "start" },
        ],
      },
    ],
  },
);

describe("b. the guard checks option and stepper lights", () => {
  it("flags a recipe that doesn't reach a named option", () => {
    const steps = [
      { controlId: "cycles", action: "press_until" as const, until: "Heavy" },
      { controlId: "dry", action: "press_until" as const, until: "Extended Dry" },
    ];
    expect(recipeMismatch(dish, "heavy wash with high temp", steps)).toBe(
      "doesn't reach high temp on Rinse options (asked)",
    );
    expect(recipeMismatch(dish, "heavy wash with heat dry", steps)).toBe(
      "sets Dry options → extended dry (not asked); doesn't reach heat dry on Dry options (asked)",
    );
    expect(recipeMismatch(dish, "heavy wash with extended dry", steps)).toBeNull();
  });

  it("falls back to compose instead of the wrong option recipe", async () => {
    const a = await answerGoal(
      dish,
      "heavy wash with high temp",
      fakeAsk([
        { recipeId: "heavy_extended" },
        {
          steps: [
            { controlId: "cycles", action: "press" },
            { controlId: "rinse", action: "press" },
            { controlId: "start", action: "press" },
          ],
        },
      ]),
    );
    expect(a.mode).toBe("fallback");
    expect(a.words.slice(0, 3)).toEqual([
      "Press Cycles until Heavy is lit",
      "Press Rinse options until High Temp is lit",
      "Press Start",
    ]);
  });
});

describe("c. 'turn' only on dials", () => {
  const m = map([
    ctl("fan", "Fan", { group: "mode" }),
    ctl("knob", "Heat", { kind: "dial", group: "temperature", options: ["Low", "High"] }),
    ctl("lever", "Speed", { kind: "slider", group: "other", options: ["1", "2", "3"] }),
  ]);
  it("rewrites turn on a button to press and on a slider to slide", () => {
    const r = applyRules(m, "fan on, speed 2", [
      { controlId: "fan", action: "turn_to" },
      { controlId: "lever", action: "turn_to", until: "2" },
      { controlId: "knob", action: "turn_to" },
    ]);
    // The dial with no position is dropped with a question (5a.2), never a bare "turn".
    expect(r.steps).toEqual([
      { controlId: "fan", action: "press" },
      { controlId: "lever", action: "slide", until: "2" },
    ]);
    expect(r.questions).toEqual([
      {
        text: "Which setting should Heat be turned to?",
        controlId: "knob",
        choices: ["Low", "High"],
      },
    ]);
    expect(r.fired).toContain("R0 turn only on dials");
    expect(stepWords(m, { controlId: "lever", action: "slide", until: "2" })).toBe(
      "Slide Speed to 2",
    );
  });

  it("never invents a dial: slide on a button becomes press", () => {
    expect(applyRules(m, "fan", [{ controlId: "fan", action: "slide" }]).steps).toEqual([
      { controlId: "fan", action: "press" },
    ]);
  });

  it("slides a slider to a named position", () => {
    const r = applyRules(m, "set speed to 3", [{ controlId: "lever", action: "slide" }]);
    expect(r.steps).toEqual([{ controlId: "lever", action: "slide", until: "3" }]);
    expect(r.fired).toContain("R4 slide to position");
  });
});

describe("d. mode buttons: press until the mode shows", () => {
  const m = map([ctl("system", "SYSTEM", { group: "mode", options: ["Heat", "Cool", "Off"] })]);
  it("rewrites a mode press to press-until and says 'shows'", () => {
    const r = applyRules(m, "switch to heat", [{ controlId: "system", action: "press" }]);
    expect(r.steps).toEqual([{ controlId: "system", action: "press_until", until: "Heat" }]);
    expect(r.fired).toContain("R4 press until mode shows");
    expect(stepWords(m, r.steps[0] ?? { controlId: "", action: "press" })).toBe(
      "Press SYSTEM until Heat shows",
    );
  });
});

describe("truncated on-device answers", () => {
  it("recognises truncation errors", () => {
    expect(isTruncation(new Error("The response exceeded output limits and was truncated."))).toBe(
      true,
    );
    expect(isTruncation(new Error("offline"))).toBe(false);
  });

  it("re-asks once for the steps only, then succeeds", async () => {
    const m = map([ctl("a", "A")]);
    const ask = fakeAsk([
      new Error("The response exceeded output limits and was truncated."),
      { steps: [{ controlId: "a", action: "press" }] },
    ]);
    const a = await answerGoal(m, "press a", ask);
    expect(a.mode).toBe("fallback");
    expect(ask.prompts[1]).toMatch(/steps only, at most 8/);
  });

  it("caps composed answers at 8 steps", () => {
    const m = map([ctl("a", "A")]);
    const steps = Array.from({ length: 9 }, () => ({ controlId: "a", action: "press" }));
    expect(validateCompose(m, { steps })).toBe("more than 8 steps");
  });
});
