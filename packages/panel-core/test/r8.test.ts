// R8 Start goes last, and the confirm step's "what does it step through" question. Synthetic maps only.
import { describe, expect, it } from "vitest";
import { applyCorrections, applyRules, confirmQuestions } from "../src";
import { ctl, map } from "./helpers";

const washer = map([
  ctl("power", "Power", { group: "power" }),
  ctl("cotton", "Cotton", { group: "cycle" }),
  ctl("rinse", "Extra Rinse", { group: "option" }),
  ctl("signal", "Signal", { group: "option" }),
  ctl("go", "Hold to Start", { group: "start", pressMode: "hold" }),
]);
const P = (controlId: string) => ({ controlId, action: "press" as const });

describe("R8 Start goes last", () => {
  it("moves a named step from after Start to before it", () => {
    const r = applyRules(washer, "wash cotton with an extra rinse", [
      P("power"),
      P("cotton"),
      P("go"),
      P("rinse"),
    ]);
    expect(r.steps.map((s) => s.controlId)).toEqual(["power", "cotton", "rinse", "go"]);
    expect(r.fired).toContain("R8 named step moved before Start");
  });

  it("drops an unasked step after Start", () => {
    // R2 off: since 5g it would drop the unasked Signal setting first; this checks R8 alone.
    const r = applyRules(washer, "wash cotton", [P("power"), P("cotton"), P("go"), P("signal")], {
      R2: false,
    });
    expect(r.steps.map((s) => s.controlId)).toEqual(["power", "cotton", "go"]);
    expect(r.fired).toContain("R8 unasked step after Start dropped");
    // With every rule on, R2 drops it before R8 sees it.
    const all = applyRules(washer, "wash cotton", [P("power"), P("cotton"), P("go"), P("signal")]);
    expect(all.steps.map((s) => s.controlId)).toEqual(["power", "cotton", "go"]);
  });

  it("leaves answers without Start alone, and can be switched off", () => {
    expect(applyRules(washer, "add a rinse", [P("rinse")]).steps).toEqual([P("rinse")]);
    const off = applyRules(washer, "wash cotton", [P("power"), P("cotton"), P("go"), P("signal")], {
      R2: false,
      R8: false,
    });
    expect(off.steps.map((s) => s.controlId)).toEqual(["power", "cotton", "go", "signal"]);
  });
});

describe("confirm step: what does a stepping button step through?", () => {
  const m = map([
    ctl("system", "SYSTEM", { group: "mode", function: "select system mode" }),
    ctl("cycles", "Cycles", { group: "cycle", function: "select wash cycle", options: ["Normal"] }),
    ctl("prog", "Program", { group: "cycle", function: "choose a program" }),
    ctl("start", "Start", { group: "start" }),
    ctl("popcorn", "Popcorn", { group: "cycle", function: "start popcorn cooking cycle" }),
    ctl("temp", "Temp", { group: "option", function: "cycles through Low, Medium, High" }),
    ctl("heat", "Heat", { group: "temperature", function: "select drying temperature" }),
    ctl("go", "Go", { group: "start", function: "select to start" }),
  ]);

  it("asks only about mode/stepper buttons with no options", () => {
    const qs = confirmQuestions(m);
    expect(qs.map((q) => q.id)).toEqual([
      "_all",
      "system:options",
      "prog:options",
      "temp:options",
      "heat:options",
    ]);
    expect(qs[1]?.question).toBe("What does SYSTEM step through? (for example: Heat, Cool, Off)");
  });

  it("stores the answer as the control's options, confirmed", () => {
    const c = applyCorrections(m, { rename: { system: { options: ["Heat", "Cool", "Off"] } } });
    expect(c.controls[0]).toMatchObject({ options: ["Heat", "Cool", "Off"], confirmed: true });
    expect(confirmQuestions(c).map((q) => q.id)).not.toContain("system:options");
    expect(applyRules(c, "switch to heat", [P("system")]).steps).toEqual([
      { controlId: "system", action: "press_until", until: "Heat" },
    ]);
  });
});
