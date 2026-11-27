// "heat for 1:30" (5i): a pick or a composed answer that ignores the goal's stated time is re-asked
// once; a second bad answer is "I couldn't work that out", never "Press Start Pause" alone.
import { describe, expect, it } from "vitest";
import { answerGoal, timelessCompose, timePickProblem, type AskJson, type PanelMap } from "../src";
import { microwave } from "./helpers";

// The test microwave, with its quick task written the way real Scans write it.
const mw: PanelMap = {
  ...microwave,
  recipes: microwave.recipes.map((r) =>
    r.id === "quick_30" ? { ...r, goal: "cook for 30 seconds" } : r,
  ),
};
const START = { possible: true, steps: [{ controlId: "start_pause", action: "press" }] };

function fakeAsk(answers: unknown[]): AskJson & { prompts: string[] } {
  const prompts: string[] = [];
  const f: AskJson = async (_s, prompt) => {
    prompts.push(prompt);
    const next = answers.shift();
    if (next === undefined) throw new Error("no more fake answers");
    return JSON.stringify(next);
  };
  return Object.assign(f, { prompts });
}

describe("a stated time is never dropped", () => {
  it("'none' for a timed goal is asked again, naming the tasks that take a time", () => {
    expect(timePickProblem(mw, "heat for 1:30", { recipeId: "none" })).toMatch(/cook_timed/);
    expect(timePickProblem(mw, "make toast", { recipeId: "none" })).toBeNull();
    expect(
      timePickProblem(mw, "heat for 1:30", { recipeId: "cook_timed", minutes: 1, seconds: 30 }),
    ).toBeNull();
  });

  it("a fixed-time task that contradicts the goal's time is rejected", () => {
    expect(timePickProblem(mw, "heat for 1:30", { recipeId: "quick_30" })).toMatch(/30 s/);
    expect(timePickProblem(mw, "cook for 30 seconds", { recipeId: "quick_30" })).toBeNull();
  });

  it("the failing raw output: none, then a re-ask that picks the timed task → the right steps", async () => {
    const ask = fakeAsk([
      { recipeId: "none" },
      { recipeId: "cook_timed", minutes: 1, seconds: 30 },
    ]);
    const a = await answerGoal(mw, "heat for 1:30", ask);
    expect(a.mode).toBe("recipe");
    expect(a.steps.map((s) => s.controlId)).toEqual([
      "cook_time",
      "digit_1",
      "digit_3",
      "digit_0",
      "start_pause",
    ]);
    expect(ask.prompts[1]).toMatch(/rejected: the goal gives a time/);
  });

  it("the 30-second task for 1:30, even twice, is never the answer", async () => {
    const a = await answerGoal(
      mw,
      "heat for 1:30",
      fakeAsk([{ recipeId: "quick_30" }, { recipeId: "quick_30" }, START, START]),
    );
    expect(a.steps.map((s) => s.controlId)).not.toContain("add_30");
  });

  it("a composed answer with no time step is asked again; twice → no answer, not a guess", async () => {
    expect(timelessCompose(mw, "heat for 1:30", START)).toMatch(/no step sets it/);
    expect(timelessCompose(mw, "make toast", START)).toBeNull();
    expect(timelessCompose(mw, "heat for 1:30", { possible: false, steps: [] })).toBeNull();
    const twice = await answerGoal(
      mw,
      "heat for 1:30",
      fakeAsk([{ recipeId: "none" }, { recipeId: "none" }, START, START]),
    );
    expect(twice.steps).toEqual([]);
    expect(twice.noAnswer).toBe("unclear");
    const fixed = await answerGoal(
      mw,
      "heat for 1:30",
      fakeAsk([
        { recipeId: "none" },
        { recipeId: "none" },
        START,
        {
          steps: ["cook_time", "digit_1", "digit_3", "digit_0", "start_pause"].map((controlId) => ({
            controlId,
            action: "press",
          })),
        },
      ]),
    );
    expect(fixed.steps.map((s) => s.controlId)).toEqual([
      "cook_time",
      "digit_1",
      "digit_3",
      "digit_0",
      "start_pause",
    ]);
  });
});
