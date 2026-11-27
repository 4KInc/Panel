// Two-button holds (2c): "hold Spin and Ready in together for 3 seconds".
import { describe, expect, it } from "vitest";
import {
  answerGoal,
  guidedSteps,
  holdPairs,
  pairHold,
  stepWords,
  withPairs,
  type AskJson,
} from "../src";
import { nlWasherLock } from "./printed-fixtures";

const noModel: AskJson = async () => {
  throw new Error("no model call expected");
};

describe("two-button holds", () => {
  it("the Scan's one-sided pair is linked both ways, with the same seconds and job", () => {
    const spin = nlWasherLock.controls.find((c) => c.id === "spin");
    const ready = nlWasherLock.controls.find((c) => c.id === "ready_in");
    expect(spin?.holdWith).toBe("ready_in");
    expect(ready).toMatchObject({ holdWith: "spin", holdSeconds: 3, holdFunction: "child lock" });
    // Holding one half alone does nothing: neither becomes a hold-to-use button.
    expect(spin?.pressMode).toBe("press");
    expect(holdPairs(nlWasherLock).map(([a, b]) => [a.id, b.id])).toEqual([["spin", "ready_in"]]);
  });

  it("'lock the controls': one step holding both, in code, with both names", async () => {
    expect(pairHold(nlWasherLock, "lock the controls")).toEqual({
      controlId: "spin",
      action: "hold",
      withId: "ready_in",
      seconds: 3,
    });
    expect(pairHold(nlWasherLock, "quick wash")).toBeNull();
    const a = await answerGoal(nlWasherLock, "lock the controls", noModel);
    expect(a.words[0]).toBe(
      "Hold Centrifugeren (Spin) and Klaar in (Ready in) together for 3 seconds",
    );
    expect(
      stepWords(nlWasherLock, a.steps[0] ?? { controlId: "x", action: "hold" }, "speech"),
    ).toMatch(/^Hold Spin \(.*\) and Ready in/);
  });

  it("the card rings both buttons and shows the hold", () => {
    const step = pairHold(nlWasherLock, "child lock");
    const [card] = guidedSteps(nlWasherLock, step ? [step] : []);
    expect(card?.targetIds).toEqual(["spin", "ready_in"]);
    expect(card?.verb).toBe("hold");
    expect(card?.holdSeconds).toBe(3);
  });

  it("a model's hold on one half becomes the pair; never half a hold", () => {
    expect(
      withPairs(nlWasherLock, [{ controlId: "ready_in", action: "hold", seconds: 3 }]),
    ).toEqual([{ controlId: "ready_in", action: "hold", seconds: 3, withId: "spin" }]);
    expect(
      withPairs(nlWasherLock, [
        { controlId: "spin", action: "press" },
        { controlId: "ready_in", action: "hold", seconds: 3 },
      ]),
    ).toEqual([{ controlId: "ready_in", action: "hold", seconds: 3, withId: "spin" }]);
    // Pressing one of them for its own job is unchanged.
    expect(withPairs(nlWasherLock, [{ controlId: "spin", action: "press" }])).toEqual([
      { controlId: "spin", action: "press" },
    ]);
  });
});
