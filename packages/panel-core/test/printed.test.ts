// Any appliance, any language: printed text, meaning, icon; answers show both; read-aloud says the
// English and where to look; R6 reads non-Latin display text. Synthetic panels, no brands.
import { describe, expect, it } from "vitest";
import {
  answerGoal,
  applyRules,
  displayFromText,
  displayValue,
  fromRawMap,
  isLatinScript,
  languageName,
  MAP_SCHEMA,
  meaningOf,
  nameForModel,
  spokenWords,
  stepWords,
  workingLabel,
  type AskJson,
  type PanelMap,
  type Step,
} from "../src";
import {
  enNew,
  jaWasher,
  nlDryer,
  nlWasher,
  RAW_OLD,
  thermostat,
  thermostatNav,
  nlDishwasher,
  RAW_ICON_OVEN,
  iconOven,
  arrowFryer,
  zhHeater,
  zhMicrowave,
} from "./printed-fixtures";

const byId = <T extends { id: string }>(m: { controls: T[] }, id: string): T | undefined =>
  m.controls.find((c) => c.id === id);

function fakeAsk(answers: unknown[]): AskJson {
  return async () => {
    const next = answers.shift();
    if (next === undefined) throw new Error("no more fake answers");
    return JSON.stringify(next);
  };
}

describe("map schema and parsing", () => {
  it("asks for printedText, language, meaning, icon and printedOptions for each control", () => {
    const item = (MAP_SCHEMA.properties.controls as { items: { required: string[] } }).items;
    for (const f of ["printedText", "language", "meaning", "icon", "printedOptions"])
      expect(item.required).toContain(f);
    expect(item.required).not.toContain("label");
  });

  it("a Chinese control keeps its printed text; the working name is the English meaning", () => {
    const heat = byId(zhMicrowave, "heat");
    expect(heat).toMatchObject({
      label: "Heat",
      printedText: "加热",
      language: "Chinese",
      meaning: "Heat",
    });
    const power = byId(zhMicrowave, "power");
    expect(power).toMatchObject({
      options: ["High", "Medium", "Low"],
      printedOptions: ["高", "中", "低"],
    });
  });

  it("full-width digits become plain digit names", () => {
    expect(byId(zhMicrowave, "digit_3")?.label).toBe("3");
    expect(stepWords(zhMicrowave, { controlId: "digit_3", action: "press" })).toBe("Press 3");
  });

  it("English printed text is the name; an icon-only control is named by what it does; German uses the meaning", () => {
    expect(byId(enNew, "cycles")?.label).toBe("Cycles");
    expect(byId(enNew, "cycles")?.printedOptions).toBeUndefined(); // same as options: not stored
    expect(byId(enNew, "fastcool")?.label).toBe("Fast Cool");
    expect(byId(enNew, "auftauen")?.label).toBe("Defrost");
  });

  it("old saved maps still load: label is the name, meaning falls back to it", () => {
    const m = fromRawMap(RAW_OLD);
    const p = m.controls[0];
    expect(p?.label).toBe("Power");
    expect(p?.printedText).toBeUndefined();
    expect(p && meaningOf(p)).toBe("Power");
    expect(workingLabel({ label: "Cook Time" })).toBe("Cook Time");
    // Nothing printed, no icon, no meaning: "Blank button", never the raw id.
    expect(workingLabel({ printedText: "", id: "button_unknown" })).toBe("Blank button");
  });
});

describe("answers show both; read-aloud says the English", () => {
  const press = (id: string): Step => ({ controlId: id, action: "press" });

  it("Press 加热 (Heat) on screen; spoken with where to look", () => {
    expect(stepWords(zhMicrowave, press("heat"))).toBe("Press 加热 (Heat)");
    expect(stepWords(zhMicrowave, press("heat"), "speech")).toBe(
      "Press Heat (the button marked with Chinese characters)",
    );
    expect(stepWords(jaWasher, press("start"), "speech")).toBe(
      "Press Start/Pause (the button marked with Japanese characters)",
    );
  });

  it("a Latin-script name in another language is spoken as printed", () => {
    expect(stepWords(enNew, press("auftauen"))).toBe("Press Auftauen (Defrost)");
    expect(stepWords(enNew, press("auftauen"), "speech")).toBe(
      "Press Defrost (the button marked Auftauen)",
    );
  });

  it("English is unchanged; an icon-only control shows its icon and what it does, never brackets", () => {
    expect(stepWords(enNew, press("cycles"))).toBe("Press Cycles");
    expect(stepWords(enNew, press("cycles"), "speech")).toBe("Press Cycles");
    // What it does first, with a short icon hint (never the icon description as the name).
    expect(stepWords(enNew, press("fastcool"))).toBe("Press Fast Cool (snowflake button)");
    expect(stepWords(enNew, press("fastcool"), "speech")).toBe(
      "Press Fast Cool (snowflake button)",
    );
  });

  it("printed options are shown next to the English option", () => {
    const s: Step = { controlId: "power", action: "press_until", until: "Medium" };
    expect(stepWords(zhMicrowave, s)).toBe("Press 火力 (Power Level) until 中 (Medium) is lit");
    expect(stepWords(zhMicrowave, s, "speech")).toBe(
      "Press Power Level (the button marked with Chinese characters) until Medium is lit",
    );
    const course: Step = { controlId: "course", action: "press_until", until: "Quick" };
    expect(stepWords(jaWasher, course)).toBe("Press コース (Course) until お急ぎ (Quick) is lit");
  });

  it("heat for 1:30 on the Chinese microwave, composed, end to end", async () => {
    const a = await answerGoal(
      zhMicrowave,
      "heat for 1:30",
      fakeAsk([
        { recipeId: "none" },
        {
          steps: [
            press("heat"),
            press("digit_1"),
            press("digit_3"),
            press("digit_0"),
            press("start"),
          ],
        },
      ]),
    );
    expect(a.words.slice(0, 5)).toEqual([
      "Press 加热 (Heat)",
      "Press 1",
      "Press 3",
      "Press 0",
      "Press 开始 (Start)",
    ]);
    const spoken = spokenWords(zhMicrowave, a);
    expect(spoken[0]).toBe("Press Heat (the button marked with Chinese characters)");
    expect(spoken[1]).toBe("Press 1");
    expect(spoken.at(-1)).toBe("Check the display before pressing Start.");
  });
});

describe("display text in any script (R6)", () => {
  it("reads numbers and units from printed text", () => {
    expect(displayFromText("２２℃")).toEqual({ currentValue: 22, unit: "°C" });
    expect(displayFromText("温度 18度")).toEqual({ currentValue: 18, unit: "°C" });
    expect(displayFromText("35分")).toEqual({ currentValue: 35, unit: "min" });
    expect(displayFromText("１：３０")).toEqual({ currentValue: 90, unit: "time" });
    expect(displayFromText("解凍")).toEqual({ currentValue: null, unit: null });
    expect(displayFromText(null)).toEqual({ currentValue: null, unit: null });
  });

  it("the parsed map keeps the text and the number; a clock stays text only", () => {
    expect(zhHeater.display).toEqual({ currentValue: 22, unit: "°C", text: "温度 ２２℃" });
    expect(zhMicrowave.display).toEqual({ currentValue: null, unit: null, text: "０：００" });
    expect(displayValue(zhMicrowave)).toBeNull();
  });

  it("R6 counts presses from a non-Latin display", () => {
    const r = applyRules(zhHeater, "set it to 25", [{ controlId: "up", action: "press" }]);
    expect(r.steps).toEqual([{ controlId: "up", action: "press", times: 3 }]);
    // A saved map with only the text (no number) is read at answer time too.
    const textOnly = { ...zhHeater, display: { currentValue: null, unit: null, text: "２２℃" } };
    const r2 = applyRules(textOnly, "set it to 20", [{ controlId: "up", action: "press" }]);
    expect(r2.steps).toEqual([{ controlId: "down", action: "press", times: 2 }]);
  });
});

describe("helpers", () => {
  it("script and language names", () => {
    expect(isLatinScript("Start Pause 30 Sec °C")).toBe(true);
    expect(isLatinScript("加热")).toBe(false);
    expect(isLatinScript("スタート")).toBe(false);
    expect(languageName("zh")).toBe("Chinese");
    expect(languageName("japanese")).toBe("Japanese");
    expect(languageName("Chinese (Simplified)")).toBe("Chinese");
    expect(languageName(undefined)).toBe("other");
  });

  it("the model sees the meaning, the printed text and the icon", () => {
    const heat = byId(zhMicrowave, "heat");
    const fast = byId(enNew, "fastcool");
    expect(heat && nameForModel(heat)).toBe("Heat (printed: 加热)");
    expect(fast && nameForModel(fast)).toBe("Fast Cool (icon: snowflake icon)");
    const cyc = byId(enNew, "cycles");
    expect(cyc && nameForModel(cyc)).toBe("Cycles");
  });

  describe("real European panels (synthetic fixtures)", () => {
    const st = (controlId: string, action: Step["action"] = "press", until?: string): Step =>
      until === undefined ? { controlId, action } : { controlId, action, until };

    it("a dial named after its own Off position is 'the dial'; both names on screen", () => {
      const s = st("program", "turn_to", "Extra Fast 40'");
      expect(stepWords(nlDryer, s)).toBe("Turn the dial to Extra Snel 40' (Extra Fast 40')");
      expect(stepWords(nlDryer, s, "speech")).toBe(
        "Turn the dial to Extra Fast 40' (the setting marked Extra Snel 40)",
      );
    });

    it("printed text broken across lines is one name, not a translation", () => {
      expect(nlDryer.controls.find((c) => c.id === "start")?.label).toBe("Start Stop");
      expect(stepWords(nlDryer, st("start"))).toBe("Press Start Stop");
    });

    it("a dial is turned, never pressed; a blank dial is 'the dial'", () => {
      expect(stepWords(thermostat, st("dial", "press_until", "20°C"))).toBe(
        "Turn the dial until the display shows 20°C",
      );
      expect(stepWords(thermostat, st("dial"))).toBe("Turn the dial");
    });

    it("a stated temperature is set in the panel's own unit, never converted", () => {
      const r = applyRules(nlWasher, "quick wash at 30 degrees", [st("start")]);
      expect(r.steps).toEqual([st("temp", "press_until", "30°C"), st("start")]);
      expect(stepWords(nlWasher, r.steps[0] as Step)).toBe(
        "Press °C Temp. (Temperature) until the display shows 30°C",
      );
      // No temperature words: a bare number is not a temperature.
      expect(applyRules(nlWasher, "wash at 40", [st("start")]).steps).toEqual([st("start")]);
    });

    it("a blank button is never a guess: pressed only when the goal names it", () => {
      const r = applyRules(thermostat, "set it to 20 degrees", [st("dial"), st("right")]);
      expect(r.steps).toEqual([st("dial", "press_until", "20°C")]);
      expect(applyRules(thermostat, "select the right option", [st("right")]).steps).toEqual([
        st("right"),
      ]);
    });
  });
});

describe("a stated time picks the dial position printed with it", () => {
  const st = (controlId: string, action: Step["action"] = "press", until?: string): Step =>
    until === undefined ? { controlId, action } : { controlId, action, until };
  it("the 40 minute dry → Extra Snel 40'; a time no position prints → ask", () => {
    const r = applyRules(nlDryer, "the 40 minute dry", [st("program", "turn_to"), st("start")]);
    expect(r.steps).toEqual([st("program", "turn_to", "Extra Fast 40'"), st("start")]);
    const q = applyRules(nlDryer, "a 20 minute dry", [st("program", "turn_to"), st("start")]);
    expect(q.steps).toEqual([st("start")]);
    expect(q.questions?.[0]?.controlId).toBe("program");
  });
});

describe("stated values: a time, temperature or amount on a ring, dial or stepper", () => {
  const st = (controlId: string, action: Step["action"] = "press", until?: string): Step =>
    until === undefined ? { controlId, action } : { controlId, action, until };
  const words = (m: PanelMap, goal: string, steps: Step[]) =>
    applyRules(m, goal, steps).steps.map((s) => stepWords(m, s));

  it("a timer key then the ring, in the display's own format", () => {
    expect(words(iconOven, "set a 10 minute timer", [st("timer")])).toEqual([
      "Press Timer (hourglass button)",
      "Turn the ring until the display shows 10:00",
    ]);
  });
  it("a turn of the ring with no setting becomes the stated time (no question left)", () => {
    const r = applyRules(iconOven, "set a 10 minute timer", [
      st("timer"),
      st("ring", "turn_to", "10"),
    ]);
    expect(r.steps).toEqual([st("timer"), st("ring", "press_until", "10:00")]);
    expect(r.questions).toBeUndefined();
  });
  it("an amount keeps the goal's unit, never converted", () => {
    expect(words(iconOven, "set the weight to 500 grams", [st("weight")]).at(-1)).toBe(
      "Turn the ring until the display shows 500 g",
    );
  });
  it("a number that names a programme is not a setting", () => {
    const steps = [st("program", "turn_to", "Quick 15 min"), st("start")];
    expect(applyRules(iconOven, "the quick 15 min programme", steps).steps).toEqual(steps);
  });
  it("a stated time picks the one dial position printed with it", () => {
    const r = applyRules(iconOven, "the 15 minute programme", [
      st("program", "turn_to"),
      st("start"),
    ]);
    expect(r.steps).toEqual([st("program", "turn_to", "Quick 15 min"), st("start")]);
    expect(stepWords(iconOven, r.steps[0] as Step)).toBe(
      "Turn the dial to Snel 15' (Quick 15 min)",
    );
    // No position prints 20 minutes: ask, never guess.
    const q = applyRules(iconOven, "a 20 minute programme", [
      st("program", "turn_to"),
      st("start"),
    ]);
    expect(q.questions?.[0]?.text).toBe("Which cycle should the dial be on?");
  });
  it("a stepper: the time arrows, before Start", () => {
    expect(applyRules(arrowFryer, "cook for 15 minutes", [st("go")]).steps).toEqual([
      st("m_up", "press_until", "15:00"),
      st("go"),
    ]);
  });
  it("a thermostat whose only dial the Scan called a selection dial: the dial sets it", () => {
    const r = applyRules(thermostatNav, "set it to 20 degrees", [
      st("right"),
      st("dial"),
      st("dial"),
    ]);
    expect(r.steps).toEqual([st("dial", "press_until", "20°C")]);
    expect(stepWords(thermostatNav, r.steps[0] as Step)).toBe(
      "Turn the dial until the display shows 20°C",
    );
  });
  it("a temperature on the thermostat dial even when the answer had no steps", () => {
    expect(applyRules(thermostat, "set it to 20 degrees", []).steps).toEqual([
      st("dial", "press_until", "20°C"),
    ]);
  });
});

describe("order: programme, then options, then Start", () => {
  const st = (controlId: string, action: Step["action"] = "press"): Step => ({ controlId, action });
  const ids = (steps: Step[]) => steps.map((s) => s.controlId);
  it("moves the programme before an option the answer put first", () => {
    const r = applyRules(nlDishwasher, "quick wash with extra dry", [
      st("power"),
      st("dry"),
      st("quick"),
      st("start"),
    ]);
    expect(ids(r.steps)).toEqual(["power", "quick", "dry", "start"]);
  });
  it("adds Start for a wash on a dishwasher (the appliance's own verb)", () => {
    const r = applyRules(nlDishwasher, "quick wash with extra dry", [
      st("power"),
      st("quick"),
      st("dry"),
    ]);
    expect(ids(r.steps)).toEqual(["power", "quick", "dry", "start"]);
  });
  it("an option alone is not a run goal: no Start", () => {
    expect(ids(applyRules(nlDishwasher, "turn on extra dry", [st("dry")]).steps)).toEqual(["dry"]);
  });
});

describe("icon-only controls have no language", () => {
  it("drops a language the Scan gave to a control with nothing printed", () => {
    const m = fromRawMap(RAW_ICON_OVEN);
    expect(m.controls.find((c) => c.id === "timer")?.language).toBeUndefined();
    expect(m.controls.find((c) => c.id === "power")?.language).toBe("English");
    const said = fromRawMap({
      ...RAW_ICON_OVEN,
      controls: RAW_ICON_OVEN.controls.map((c) => ({ ...c, language: "English" })),
    });
    expect(said.controls.find((c) => c.id === "timer")?.language).toBeUndefined();
  });
});
