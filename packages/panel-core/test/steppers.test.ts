// Arrow pairs under one heading (Freezer ▲/▼, Refrigerator ▲/▼): named after what they set, a
// stated value or "colder" on the named one, and never "can't do" when the goal names a target.
import { describe, expect, it } from "vitest";
import {
  answerGoal,
  namedArrows,
  spokenName,
  stepperAnswer,
  stepperFor,
  steppers,
  type AskJson,
} from "../src";
import { usFridgeDispenser, usFridgeDispenserF } from "./printed-fixtures";

/** A model that can't help: no task fits, and composing says impossible. */
const cantModel: AskJson = async (_s, p) =>
  JSON.stringify(
    String(p).includes("possible") ? { possible: false, steps: [] } : { recipeId: "none" },
  );
const never: AskJson = async () => {
  throw new Error("no model call expected");
};

describe("arrow pairs named after what they set", () => {
  it("pairs by target and names them 'Freezer ▲'", () => {
    expect(steppers(usFridgeDispenser).map((s) => [s.target, s.up?.id, s.down?.id])).toEqual([
      ["Freezer", "freezer_up", "freezer_down"],
      ["Refrigerator", "fridge_up", "fridge_down"],
    ]);
    const m = namedArrows(usFridgeDispenser);
    expect(m.controls.slice(0, 4).map((c) => c.label)).toEqual([
      "Freezer ▲",
      "Freezer ▼",
      "Refrigerator ▲",
      "Refrigerator ▼",
    ]);
    expect(spokenName(m.controls[3], m.controls[3]?.label ?? "")).toBe("Refrigerator down");
    expect(stepperFor(usFridgeDispenser, "set the fridge to 36 degrees")?.target).toBe(
      "Refrigerator",
    );
    expect(stepperFor(usFridgeDispenser, "lock the controls")).toBeNull();
  });

  it("a stated value: ▲ or ▼ until the display shows it, in the panel's unit", async () => {
    const a = await answerGoal(usFridgeDispenserF, "set the fridge to 36 degrees", never);
    expect(a.words[0]).toBe("Press Refrigerator ▲ or Refrigerator ▼ until the display shows 36°F");
    expect(a.noAnswer).toBeNull();
    // No unit printed anywhere: the number with a degree sign, never a guessed unit.
    expect(stepperAnswer(usFridgeDispenser, "set the freezer to 0 degrees")?.[0]).toEqual({
      controlId: "freezer_up",
      action: "press_until",
      until: "0°",
      altId: "freezer_down",
    });
  });

  it("colder is ▼ on the named one, warmer is ▲, with no count", async () => {
    expect((await answerGoal(usFridgeDispenser, "make the freezer colder", never)).words[0]).toBe(
      "Press Freezer ▼",
    );
    expect((await answerGoal(usFridgeDispenser, "make the fridge colder", never)).words[0]).toBe(
      "Press Refrigerator ▼",
    );
    expect((await answerGoal(usFridgeDispenser, "make the fridge warmer", never)).words[0]).toBe(
      "Press Refrigerator ▲",
    );
  });

  it("never 'can't' when the goal names a target, even if the model says impossible", async () => {
    const a = await answerGoal(usFridgeDispenser, "fix the refrigerator", cantModel);
    expect(a.noAnswer).toBe("unclear");
    // A goal that names nothing on the panel still can't.
    expect((await answerGoal(usFridgeDispenser, "make toast", cantModel)).noAnswer).toBe("cant");
  });

  it("leaves a single pair alone (a heater's Temperature ▲/▼)", () => {
    const one = {
      ...usFridgeDispenser,
      controls: usFridgeDispenser.controls.filter((c) => !c.id.startsWith("freezer")),
    };
    expect(namedArrows(one)).toBe(one);
  });
});
