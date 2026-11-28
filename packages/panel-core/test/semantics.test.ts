// Per-appliance semantics (meaning, aliases, target, roles) learned at Scan, never fixed lists.
import { describe, expect, it } from "vitest";
import {
  answerGoal,
  enterWhat,
  fromRawMap,
  isStartControl,
  needsSemantics,
  panelMatches,
  semanticsPrompt,
  stepperFor,
  stepperMatch,
  withSemantics,
  type AskJson,
} from "../src";
import { ctl, map } from "./helpers";
import { usFridgeDispenser, usFridgeDispenserOld } from "./printed-fixtures";

/** A model that can't help: no task fits, and composing says impossible. */
const cantModel: AskJson = async (_s, p) =>
  JSON.stringify(
    String(p).includes("possible") ? { possible: false, steps: [] } : { recipeId: "none" },
  );

describe("semantics written once per map (text only)", () => {
  const m = map([
    ctl("go", "Begin"),
    ctl("halt", "Halt", { group: "cancel" }),
    ctl("crust", "Crust", { options: ["Light", "Medium", "Dark", "Off"] }),
  ]);
  const out = {
    programWord: "Program",
    usualJobs: ["keep warm", "bake", "  bake ", 7],
    genericGoals: ["bake some bread"],
    controls: [
      {
        id: "go",
        target: "baking",
        aliases: ["start it", "bake now"],
        roles: ["start", "nope"],
        offOptions: [],
        optionAliases: [],
        noun: "button",
      },
      {
        id: "crust",
        target: "crust colour",
        aliases: ["darker"],
        roles: ["optionSelector"],
        offOptions: ["Off", "Never"],
        optionAliases: [
          { option: "Dark", aliases: ["burnt", "well done"] },
          { option: "Nope", aliases: ["x"] },
        ],
        noun: "knob",
      },
      {
        id: "ghost",
        target: "nothing",
        aliases: [],
        roles: [],
        offOptions: [],
        optionAliases: [],
        noun: "",
      },
    ],
  };

  it("adds them, keeps only known ids, roles, options; marks the map", () => {
    expect(needsSemantics(m)).toBe(true);
    const s = withSemantics(m, out);
    expect(needsSemantics(s)).toBe(false);
    expect(s.programWord).toBe("program");
    expect(s.usualJobs).toEqual(["keep warm", "bake"]);
    const [go, halt, crust] = s.controls;
    expect(go).toMatchObject({
      roles: ["start"],
      target: "baking",
      aliases: ["start it", "bake now"],
      noun: "button",
    });
    expect(halt?.roles).toBeUndefined();
    expect(crust).toMatchObject({
      offOptions: ["Off"],
      optionAliases: [{ option: "Dark", aliases: ["burnt", "well done"] }],
      noun: "knob",
    });
    expect(s.controls).toHaveLength(3);
  });

  it("a bad reply leaves the map as it was (never crashes)", () => {
    expect(withSemantics(m, null)).toBe(m);
    expect(withSemantics(m, { controls: "x" })).toBe(m);
  });

  it("the prompt is the map as text, with no photo and no appliance list", () => {
    const p = semanticsPrompt(m);
    expect(p).toContain("go | button | other | Begin");
    expect(p).toContain("options: Light, Medium, Dark, Off");
  });
});

describe("roles from the Scan; words only as a fallback", () => {
  it("Start is the start role; the word check only when no control has the role", () => {
    const roled = map([
      { ...ctl("go", "Begin"), roles: ["start"] },
      { ...ctl("s", "Start Timer"), roles: ["setsTime"] },
    ]);
    expect(isStartControl(roled, "go")).toBe(true);
    expect(isStartControl(roled, "s")).toBe(false);
    // No control has the role (old map): "start" in the name still counts, so the line never goes.
    const old = map([ctl("go", "Begin"), ctl("s", "Start")]);
    expect(isStartControl(old, "s")).toBe(true);
  });

  it("what a typed value is comes from the roles; old maps read the words", () => {
    expect(enterWhat({ ...ctl("w", "Menu"), roles: ["setsAmount", "setsTime"] })).toBe(
      "the amount or time",
    );
    expect(enterWhat({ ...ctl("p", "Level"), roles: ["setsPower"] })).toBe("the power level");
    expect(enterWhat(ctl("d", "Defrost Weight/Time"))).toBe("the weight or time");
  });

  it("an answer on an old map says it used the word fallback", async () => {
    const a = await answerGoal(usFridgeDispenserOld, "make toast", cantModel);
    expect(a.fired).toContain("word fallback: controls without roles");
  });
});

describe("can't only when nothing on the panel matches", () => {
  it("a goal sharing a word with a control's names or options is never can't", async () => {
    expect(panelMatches(usFridgeDispenser, "fix the refrigerator")).toBe(true);
    expect(panelMatches(usFridgeDispenser, "make toast")).toBe(false);
    expect((await answerGoal(usFridgeDispenser, "make toast", cantModel)).noAnswer).toBe("cant");
    // "fridge" is one of the Scan's everyday words for the refrigerator arrows.
    expect((await answerGoal(usFridgeDispenser, "is the fridge ok", cantModel)).noAnswer).toBe(
      "unclear",
    );
  });

  it("the fridge's own words find its arrows; an old map gets them from the safety floor", () => {
    expect(stepperFor(usFridgeDispenser, "set the fridge to 36 degrees")?.target).toBe(
      "Refrigerator",
    );
    // An old map (no learned words): the safety floor still finds them, and says so.
    expect(stepperMatch(usFridgeDispenserOld, "set the fridge to 36 degrees")).toMatchObject({
      stepper: { target: "Refrigerator" },
      floor: true,
    });
    expect(stepperMatch(usFridgeDispenser, "set the fridge to 36 degrees")?.floor).toBe(false);
    expect(stepperFor(usFridgeDispenserOld, "set the refrigerator to 36")?.target).toBe(
      "Refrigerator",
    );
  });

  it("roles and target from the photo Scan are parsed and cleaned", () => {
    const m = fromRawMap({
      appliance: "bread maker",
      controls: [
        {
          id: "go",
          printedText: "Begin",
          language: "English",
          meaning: "Begin",
          icon: null,
          kind: "button",
          group: "start",
          function: "starts baking",
          pressMode: "press",
          holdSeconds: null,
          holdFunction: null,
          options: [],
          isIconOnly: false,
          confidence: 1,
          mergedOrUncertain: false,
          roles: ["start", "bogus"],
          target: "  baking ",
          box_2d: [0, 0, 10, 10],
        },
      ],
    } as Parameters<typeof fromRawMap>[0]);
    expect(m.controls[0]).toMatchObject({ roles: ["start"], target: "baking" });
  });
});
