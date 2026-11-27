// A button with its own printed hold job ("Start" with "Hold 3 Sec To Cancel"): pressed to start,
// held only to cancel, even when the Scan called it hold-to-use.
import { describe, expect, it } from "vitest";
import { answerGoal, goalWantsHold, holdOnly, type AskJson } from "../src";
import { usDishwasherCancel } from "./printed-fixtures";

function fakeAsk(answers: unknown[]): AskJson {
  return async () => {
    const next = answers.shift();
    if (next === undefined) throw new Error("no more fake answers");
    return JSON.stringify(next);
  };
}
const start = usDishwasherCancel.controls.find((c) => c.id === "start");

describe("a separate hold job keeps the main job a press", () => {
  it("Start is pressed; holding it cancels", () => {
    expect(start?.pressMode).toBe("press");
    expect(start && holdOnly(start)).toBe(false);
    expect(start && goalWantsHold("cancel the wash", start)).toBe(true);
    expect(start && goalWantsHold("light wash", start)).toBe(false);
  });

  it("'light wash' presses Start, never holds it", async () => {
    const a = await answerGoal(
      usDishwasherCancel,
      "light wash",
      fakeAsk([
        { recipeId: "none" },
        {
          possible: true,
          steps: [
            { controlId: "cycle_select", action: "press" },
            { controlId: "start", action: "press" },
          ],
        },
      ]),
    );
    expect(a.words).toContain("Press Start");
    expect(a.words.some((w) => w.startsWith("Hold"))).toBe(false);
  });

  it("'cancel the wash' holds Start for 3 seconds", async () => {
    const a = await answerGoal(
      usDishwasherCancel,
      "cancel the wash",
      fakeAsk([
        { recipeId: "none" },
        { possible: true, steps: [{ controlId: "start", action: "press" }] },
      ]),
    );
    expect(a.words[0]).toBe("Hold Start for 3 seconds");
  });

  it("a hold the goal doesn't ask for still gets the named option", async () => {
    const a = await answerGoal(
      usDishwasherCancel,
      "heavy wash",
      fakeAsk([
        { recipeId: "none" },
        { possible: true, steps: [{ controlId: "cycle_select", action: "hold" }] },
      ]),
    );
    expect(a.words[0]).toBe("Press Cycle Select until Heavy is lit");
  });
});
