// Round 4: chips in plain words, the goal echoed in the person's own words (as Android SuggestionsTest).
import { describe, expect, it } from "vitest";
import type { PanelMap } from "@panel/core";
import { chipLabel, choiceParts, echoGoal, goalFor, suggestionChips } from "../src/ui/suggest";

const map = (...goals: string[]): PanelMap => ({
  appliance: "dryer",
  display: { currentValue: null, unit: null },
  controls: [],
  recipes: goals.map((goal, i) => ({ id: `r${i}`, goal, params: [], options: [], steps: [] })),
});

describe("suggestion chips", () => {
  it("are the words a person would say", () => {
    expect(chipLabel("toggle gentle drying")).toBe("Gentle drying");
    expect(chipLabel("enable gentle drying")).toBe("Gentle drying");
    expect(chipLabel("lock or unlock controls")).toBe("Lock the buttons");
    expect(chipLabel("reset water filter indicator")).toBe("Reset water filter");
    expect(chipLabel("toggle door alarm")).toBe("Door alarm");
    expect(chipLabel("turn dispenser light on or off")).toBe("Dispenser light");
    expect(chipLabel("Quick dry, 40 min")).toBe("Quick dry, 40 min");
  });

  it("no near-duplicates, no machine verbs, at most four; a chip asks its how-to's goal", () => {
    const chips = suggestionChips(
      map(
        "pause drying",
        "resume drying",
        "toggle gentle drying",
        "enable gentle drying",
        "dry for {minutes} min",
        "lock or unlock controls",
        "reset filter indicator",
      ),
      [],
    );
    expect(chips.map((c) => c.label)).toEqual([
      "Pause drying",
      "Resume drying",
      "Gentle drying",
      "Lock the buttons",
    ]);
    expect(chips.some((c) => /toggle|indicator|enable/i.test(c.label))).toBe(false);
    expect(chips[2]?.goal).toBe("toggle gentle drying");
    expect(goalFor("Gentle drying", chips)).toBe("toggle gentle drying");
    expect(goalFor("dry my clothes", chips)).toBe("dry my clothes");
  });

  it("the echo uses the person's words, never the how-to's", () => {
    expect(
      echoGoal("Set the fridge to 36 degrees", "Set the fridge to 36 degrees", "To {goal}"),
    ).toBe("To set the fridge to 36 degrees");
    expect(echoGoal("toggle door alarm", "Door alarm", "To {goal}")).toBe("Door alarm");
    // "To …" only when the goal starts with a verb; otherwise as typed, capitalised.
    expect(echoGoal("TV volume", "TV volume", "To {goal}")).toBe("TV volume");
    expect(echoGoal("highest fan speed", "highest fan speed", "To {goal}")).toBe(
      "Highest fan speed",
    );
    expect(echoGoal("turn on auto mode", "turn on auto mode", "To {goal}")).toBe(
      "To turn on auto mode",
    );
    expect(
      echoGoal(
        "dry my clothes, kastdroog extra (Easy-Care Extra Dry)",
        "dry my clothes, Easy-Care Extra Dry",
        "To {goal}",
      ),
    ).toBe("To dry my clothes, Easy-Care Extra Dry");
  });

  it("choices show the English first, the printed words below", () => {
    expect(choiceParts("Kreukherstellend kastdroog extra (Easy-Care Extra Dry)")).toEqual([
      "Easy-Care Extra Dry",
      "Kreukherstellend kastdroog extra",
    ]);
    expect(choiceParts("Sport")).toEqual(["Sport", null]);
    expect(choiceParts("Cottons (cottons)")).toEqual(["Cottons", null]);
  });
});
