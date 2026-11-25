// 5e: "What does holding X do?" in the confirm step, saved as the hold function.
import { describe, expect, it } from "vitest";
import {
  applyCorrections,
  applyRules,
  asksHold,
  confirmQuestions,
  holdChoices,
  holdPatch,
} from "../src";
import { ctl, firstStep, map } from "./helpers";

// The live fridge read: hold text seen under the speaker and °C/°F only; the rest are icons.
const fridge = map([
  ctl("sound", "[speaker icon]", { isIconOnly: true, pressMode: "hold", holdSeconds: 3 }),
  ctl("fridge", "[fridge icon]", { isIconOnly: true, function: "adjust fridge temperature" }),
  ctl("freezer", "[freezer icon]", { isIconOnly: true, function: "adjust freezer temperature" }),
  ctl("unit", "°C/°F", { kind: "toggle", pressMode: "hold", holdSeconds: 3 }),
]);

describe("hold question", () => {
  it("asks for printed hold text, and for icon buttons on a panel that prints hold text", () => {
    const ids = confirmQuestions(fridge)
      .filter((q) => q.id.endsWith(":hold"))
      .map((q) => q.id);
    expect(ids).toEqual(["sound:hold", "fridge:hold", "freezer:hold", "unit:hold"]);
    expect(confirmQuestions(fridge).find((q) => q.id === "fridge:hold")?.question).toBe(
      "What does holding [fridge icon] do?",
    );
  });

  it("doesn't ask about icons when nothing on the panel prints hold text", () => {
    const plain = map([ctl("a", "[star icon]", { isIconOnly: true }), ctl("b", "Start")]);
    expect(plain.controls.some((c) => asksHold(plain, c))).toBe(false);
  });

  it("asks for a printed second name or a lock in the name; never for dials or a known unknown", () => {
    const m = map([
      ctl("clock", "Set Clock", { holdSeconds: 3, holdFunction: "lock control panel" }),
      ctl("lock", "Child Lock"),
      ctl("dial", "Cycle", { kind: "dial", holdSeconds: 3 }),
      ctl("mute", "Mute", { holdSeconds: 3, holdUnknown: true }),
    ]);
    expect(m.controls.filter((c) => asksHold(m, c)).map((c) => c.id)).toEqual(["clock", "lock"]);
  });

  it("offers printed hold names as choices, this control's first", () => {
    const m = map([
      ctl("a", "A", { holdSeconds: 3, holdFunction: "fast freeze" }),
      ctl("b", "B", { holdSeconds: 3, holdFunction: "lock" }),
    ]);
    expect(holdChoices(m, firstStep(m.controls.slice(1)))).toEqual(["lock", "fast freeze"]);
    expect(holdChoices(fridge, firstStep(fridge.controls))).toEqual([]);
  });

  it("saves a named job as the hold function; not sure marks it unknown", () => {
    expect(holdPatch("fast cool")).toEqual({
      holdFunction: "fast cool",
      holdUnknown: false,
      pressMode: "press",
    });
    expect(holdPatch(null)).toEqual({ holdFunction: null, holdUnknown: true });
    expect(holdPatch("  ")).toEqual({ holdFunction: null, holdUnknown: true });
  });

  it("then 'turn on fast cool' holds the fridge button, and pressing stays the main job", () => {
    const m = applyCorrections(fridge, {
      rename: {
        fridge: holdPatch("fast cool"),
        freezer: holdPatch("fast freeze"),
        unit: holdPatch("lock"),
        sound: holdPatch(null),
      },
    });
    const fast = applyRules(m, "turn on fast cool", [{ controlId: "fridge", action: "press" }]);
    expect(fast.steps.map((s) => [s.controlId, s.action])).toEqual([["fridge", "hold"]]);
    const plain = applyRules(m, "make the fridge colder", [
      { controlId: "fridge", action: "press" },
    ]);
    expect(plain.steps.map((s) => s.action)).toEqual(["press"]);
    // Answered questions aren't asked again on a re-Teach of the corrected map.
    expect(m.controls.filter((c) => asksHold(m, c))).toEqual([]);
  });
});
