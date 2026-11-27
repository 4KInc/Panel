// Robustness fixes (general, not tuned to one photo): units (2e), vague goals (2h), icon-only names
// (2d). Synthetic maps only.
import { describe, expect, it } from "vitest";
import {
  answerGoal,
  convertGoalUnits,
  cycleChoices,
  noteUnits,
  panelClock,
  panelTempUnit,
  panelWeightUnit,
  refinedGoal,
  stepWords,
  vagueQuestion,
  type AskJson,
  type PanelMap,
} from "../src";
import { buttonDryer, ctl, map, microwave } from "./helpers";
import { arrowFryer, enNew, nlDryer, thermostat } from "./printed-fixtures";

function fakeAsk(answers: unknown[]): AskJson & { calls: number } {
  const f = Object.assign(
    (async () => {
      f.calls++;
      const next = answers.shift();
      if (next === undefined) throw new Error("no more fake answers");
      return JSON.stringify(next);
    }) as AskJson,
    { calls: 0 },
  );
  return f;
}

const kgMicrowave: PanelMap = {
  ...microwave,
  controls: microwave.controls.map((c) =>
    c.id === "defrost" ? { ...c, label: "Defrost kg", function: "defrost by weight in kg" } : c,
  ),
};

describe("units: the panel's own, converted and said (2e)", () => {
  it("reads the panel's units from what it shows", () => {
    expect(panelTempUnit(thermostat)).toBe("°C");
    expect(panelClock(thermostat)).toBe("24h");
    expect(panelWeightUnit(kgMicrowave)).toBe("kg");
    // A °C/°F switch alone says nothing about which one the panel is on.
    const both = map([ctl("units", "°C/°F")]);
    expect(panelTempUnit(both)).toBeNull();
  });

  it("converts the other unit and leaves the panel's own alone", () => {
    expect(convertGoalUnits(thermostat, "set it to 68 degrees Fahrenheit")).toEqual({
      goal: "set it to 20 degrees",
      notes: [{ shown: "20 °C", asked: "68 °F" }],
    });
    expect(convertGoalUnits(thermostat, "set it to 20 degrees").notes).toEqual([]);
    expect(convertGoalUnits(thermostat, "set it to 21°C").notes).toEqual([]);
    expect(convertGoalUnits(kgMicrowave, "defrost 1 pound of chicken")).toEqual({
      goal: "defrost 0.5 kg of chicken",
      notes: [{ shown: "0.5 kg", asked: "1 lb" }],
    });
    expect(convertGoalUnits(thermostat, "set the clock to 3:30 pm").goal).toBe(
      "set the clock to 15:30",
    );
    // Unknown panel unit: never a guessed conversion.
    expect(convertGoalUnits(map([ctl("go", "Start")]), "heat to 68 °F").notes).toEqual([]);
  });

  it("says it where the value appears, else on its own line", () => {
    const steps = [{ controlId: "dial", action: "turn_to" as const, until: "20°C" }];
    expect(noteUnits(steps, [{ shown: "20 °C", asked: "68 °F" }]).steps[0]?.until).toBe(
      "20°C (68 °F)",
    );
    expect(noteUnits([], [{ shown: "20 °C", asked: "68 °F" }]).unplaced).toHaveLength(1);
  });

  it("the answer: 68 °F on a °C thermostat → 20 °C (68 °F), never 68 °C", async () => {
    const a = await answerGoal(
      thermostat,
      "set it to 68 degrees Fahrenheit",
      fakeAsk([{ possible: true, steps: [{ controlId: "dial", action: "turn_to" }] }]),
    );
    expect(a.words[0]).toBe("Turn the dial until the display shows 20°C (68 °F)");
    expect(a.unitNotes).toEqual([{ shown: "20 °C", asked: "68 °F" }]);
    expect(a.words.join(" ")).not.toMatch(/68\s*°C/);
  });
});

// What a Scan writes for each appliance: its word for its programs, the requests that only say the
// kind of job, and which dial positions mean off (model-written per map, never a fixed list).
const dryer: PanelMap = {
  ...buttonDryer,
  programWord: "cycle",
  genericGoals: ["dry my clothes", "dry a load", "do the laundry", "run the dryer"],
};
const nlDryerWorded: PanelMap = {
  ...nlDryer,
  programWord: "program",
  genericGoals: ["dry a load", "dry my clothes"],
  controls: nlDryer.controls.map((c) => (c.id === "program" ? { ...c, offOptions: ["Off"] } : c)),
};

describe("vague goals: one short question with tap choices (2h)", () => {
  it("a goal that only says the kind of job asks which cycle, from the panel's own", () => {
    const q = vagueQuestion(dryer, "dry my clothes");
    expect(q).toEqual({ text: "Which cycle?", choices: cycleChoices(dryer), refine: true });
    expect(q?.choices?.length).toBeGreaterThanOrEqual(2);
    // A dial's positions, printed text first, never the one the Scan marked off.
    const nl = vagueQuestion(nlDryerWorded, "dry a load");
    expect(nl?.text).toBe("Which program?");
    expect(nl?.choices?.[0]).not.toMatch(/^(Off|Uit)/);
    // A map whose generic requests were never written asks nothing (the model answers as usual).
    expect(vagueQuestion(buttonDryer, "dry my clothes")).toBeNull();
  });

  it("anything named is not vague", () => {
    for (const g of [
      "quick dry",
      "dry for 40 minutes",
      "turn it on",
      "make toast",
      "dry delicates",
    ])
      expect(vagueQuestion(dryer, g), g).toBeNull();
    // One program: nothing to ask.
    expect(
      vagueQuestion(
        { ...map([ctl("go", "Start", { group: "start" })]), genericGoals: ["wash my clothes"] },
        "wash my clothes",
      ),
    ).toBeNull();
  });

  it("asked before any model call; the tapped choice asks again with it", async () => {
    const ask = fakeAsk([]);
    const a = await answerGoal(dryer, "dry my clothes", ask);
    expect(ask.calls).toBe(0);
    expect(a.steps).toEqual([]);
    expect(a.noAnswer ?? null).toBeNull();
    expect(a.questions?.[0]?.refine).toBe(true);
    expect(refinedGoal("dry my clothes", "Delicates")).toBe("dry my clothes, Delicates");
  });
});

describe("icon-only controls: what it does, never a bracketed placeholder (2d)", () => {
  it("the meaning comes from the icon when the Scan gave none", () => {
    for (const c of arrowFryer.controls) {
      expect(c.label).not.toMatch(/^\[|\]$/);
      if (c.isIconOnly) expect(c.meaning).toBeTruthy();
    }
  });

  it("shown with its icon; read aloud by what it does", () => {
    const s = { controlId: "fastcool", action: "press" as const };
    expect(stepWords(enNew, s)).toBe("Press Snowflake (Fast Cool)");
    expect(stepWords(enNew, s, "speech")).toBe(
      "Press Fast Cool (the button with the snowflake icon)",
    );
  });

  it("an older map's bracketed name is said in plain words", () => {
    const old = map([ctl("fc", "[snowflake icon]", { isIconOnly: true })]);
    expect(stepWords(old, { controlId: "fc", action: "press" })).toBe("Press Snowflake");
  });
});
