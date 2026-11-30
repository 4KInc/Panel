// Learned once and stable (two of three agree), checked in plain code, with a safety floor that
// learning can only add to.
import { describe, expect, it } from "vitest";
import {
  answerGoal,
  checkSemantics,
  consensus,
  learnedMap,
  missingByLearned,
  missingFunction,
  namedFunction,
  needsSemantics,
  noSubstitute,
  semanticsReask,
  stepperMatch,
  usualJobsOf,
  type AskJson,
  type Control,
} from "../src";
import { ctl, map } from "./helpers";

const at = (x: number, y: number) => ({ box: { x, y, w: 0.1, h: 0.05 } });
const run = (target: string, aliases: string[], jobs: [string, string][]) => ({
  programWord: "program",
  usualJobs: jobs.map(([job, kind]) => ({ job, kind })),
  genericGoals: ["bake some bread"],
  controls: [
    {
      id: "go",
      target,
      aliases,
      roles: ["start"],
      offOptions: [],
      optionAliases: [],
      noun: "button",
    },
  ],
});

describe("learned once, never by version", () => {
  it("only a map with no semantics needs them", () => {
    const m = map([ctl("go", "Start")]);
    expect(needsSemantics(m)).toBe(true);
    expect(needsSemantics({ ...m, semantics: 1 })).toBe(false);
    expect(needsSemantics({ ...m, semantics: 2 })).toBe(false);
  });
});

describe("usual jobs are actions", () => {
  it("foods and objects are rejected; plain strings count as actions", () => {
    expect(
      usualJobsOf([
        { job: "keep warm", kind: "action" },
        { job: "chicken", kind: "food" },
        { job: "basket", kind: "object" },
        { job: "dehydrate" },
        "delay start",
      ]),
    ).toEqual({ kept: ["keep warm", "delay start"], rejected: ["chicken", "basket", "dehydrate"] });
  });
  it("a run with a food among its jobs, or under three jobs, is asked again", () => {
    const good: [string, string][] = [
      ["keep warm", "action"],
      ["bake", "action"],
      ["delay start", "action"],
    ];
    expect(semanticsReask(run("baking", [], good))).toBeNull();
    expect(semanticsReask(run("baking", [], [...good, ["fries", "food"]]))).toMatch(/fries/);
    expect(semanticsReask(run("baking", [], good.slice(0, 2)))).toMatch(/three/);
    expect(semanticsReask({ controls: "x" })).toMatch(/list/);
  });
});

describe("two of three agree", () => {
  const jobs = (...j: string[]) => j.map((x) => [x, "action"] as [string, string]);
  it("keeps what two runs share, drops what only one says", () => {
    const merged = consensus([
      run("baking", ["start it", "bake now", "go"], jobs("keep warm", "bake", "delay start")),
      run("Baking", ["start it", "begin"], [...jobs("keep warm", "bake"), ["bread", "food"]]),
      run("the loaf", ["bake now", "start it"], jobs("crust colour", "bake")),
    ]) as {
      usualJobs: { job: string }[];
      controls: { target: string; aliases: string[]; roles: string[] }[];
      programWord: string;
    };
    expect(merged.controls[0]?.target).toBe("baking");
    expect(merged.controls[0]?.aliases).toEqual(["start it", "bake now"]);
    expect(merged.controls[0]?.roles).toEqual(["start"]);
    expect(merged.usualJobs.map((j) => j.job)).toEqual(["keep warm", "bake"]);
    expect(merged.programWord).toBe("program");
  });
  it("no two targets agree → no target", () => {
    const merged = consensus([run("a", [], []), run("b", [], []), run("c", [], [])]) as {
      controls: { target: string }[];
    };
    expect(merged.controls[0]?.target).toBe("");
  });
  it("unusable runs are left out", () => {
    const merged = consensus([null, run("baking", ["go"], []), { controls: "x" }]) as {
      controls: { aliases: string[] }[];
    };
    expect(merged.controls[0]?.aliases).toEqual(["go"]);
  });
});

describe("checked in plain code before saving", () => {
  const arrows = (target: string): Control[] => [
    ctl("fridge_label", "Refrigerator", { statusLight: true, ...at(0.6, 0.0) }),
    ctl("fridge_up", "Refrigerator temperature up", {
      kind: "arrow_up",
      group: "temperature",
      printedText: "",
      icon: "up arrow",
      target,
      aliases: ["fridge warmer"],
      ...at(0.6, 0.07),
    }),
  ];
  it("a target that shares a word with the label, the group or the nearest label is kept", () => {
    const { map: m, problems } = checkSemantics(map(arrows("refrigerator temperature")));
    expect(m.controls[1]?.target).toBe("refrigerator temperature");
    expect(problems).toEqual([]);
  });
  it("a target with no such word falls back to the control's meaning, logged", () => {
    const { map: m, problems } = checkSemantics(map(arrows("ice maker")));
    expect(m.controls[1]?.target).toBe("Refrigerator temperature up");
    expect(problems[0]).toMatch(/fridge_up: target "ice maker"/);
  });
  it("the nearest label counts (arrows with no words of their own)", () => {
    const bare = [
      ctl("heading", "Freezer", { statusLight: true, ...at(0.2, 0.0) }),
      ctl("far", "Light", { ...at(0.9, 0.9) }),
      ctl("up", "▲", {
        kind: "arrow_up",
        target: "freezer setting",
        aliases: ["x"],
        ...at(0.2, 0.06),
      }),
    ];
    expect(checkSemantics(map(bare)).problems).toEqual([]);
  });
  it("a printed label is always among the aliases", () => {
    const c = ctl("quick", "Quick", {
      printedText: "Snel",
      meaning: "Quick",
      aliases: ["fast wash", "short program"],
    });
    const { map: m, problems } = checkSemantics(map([c]));
    expect(m.controls[0]?.aliases).toEqual(["Snel", "fast wash", "short program"]);
    expect(problems).toEqual(['quick: printed label "Snel" added to its aliases']);
  });
  it("learnedMap merges, adds and checks; no usable run leaves the map as it was", () => {
    const m = map([ctl("go", "Start", { printedText: "Start" })]);
    const jobs: [string, string][] = [
      ["keep warm", "action"],
      ["bake", "action"],
      ["delay start", "action"],
    ];
    const r = learnedMap(m, [run("start", ["go"], jobs), run("start", ["go"], jobs), null]);
    expect(r.map.usualJobs).toEqual(["keep warm", "bake", "delay start"]);
    expect(r.map.controls[0]?.aliases).toEqual(["Start", "go"]);
    expect(learnedMap(m, [null]).map).toBe(m);
  });
});

describe("safety floor: learning may add matches, never remove the built-in ones", () => {
  const oven = map(
    [
      ctl("on_off", "On Off", { group: "power" }),
      ctl("bake", "Bake", { group: "cycle" }),
      ctl("start", "Start", { group: "start" }),
    ],
    { usualJobs: ["bake", "broil", "self clean"], semantics: 3 },
  );
  it("a function the learned jobs leave out is still missing (popcorn on an oven)", () => {
    expect(missingByLearned(oven, "make popcorn")).toBeNull();
    expect(missingFunction(oven, "make popcorn")).toBe("popcorn");
    const r = noSubstitute(oven, "make popcorn", [
      { controlId: "bake", action: "press" },
      { controlId: "start", action: "press" },
    ]);
    expect(r.steps).toEqual([]);
    expect(r.missing).toBe("popcorn");
    expect(r.fired).toContain("safety floor: no stand-in");
  });
  it("a learned job with no button of its own is not missing when the floor's words find one", () => {
    const fryer = map(
      [
        ctl("warm", "[steam icon]", { meaning: "keep warm", icon: "steam icon" }),
        ctl("go", "Start"),
      ],
      { usualJobs: ["keep food warm"], semantics: 3 },
    );
    expect(missingByLearned(fryer, "keep food warm")).toBe("keep food warm");
    expect(missingFunction(fryer, "keep food warm")).toBeNull();
    expect(namedFunction(fryer, "keep food warm")?.controls.map((c) => c.id)).toEqual(["warm"]);
  });
  it("the learned words and the floor agree: nothing logged", () => {
    const fryer = map([ctl("warm", "Keep Warm"), ctl("go", "Start")], {
      usualJobs: ["keep warm"],
      semantics: 3,
    });
    const r = noSubstitute(fryer, "keep warm", [{ controlId: "go", action: "press" }]);
    expect(r.steps).toEqual([{ controlId: "warm", action: "press" }]);
    expect(r.fired).not.toContain("safety floor: no stand-in");
  });
  it("arrows the learned words don't find: the floor's lookup, logged", async () => {
    const fridge = map([
      ctl("f_up", "Refrigerator temperature up", {
        kind: "arrow_up",
        group: "temperature",
        meaning: "Refrigerator temperature up",
        aliases: ["warmer"],
        roles: [],
      }),
      ctl("f_down", "Refrigerator temperature down", {
        kind: "arrow_down",
        group: "temperature",
        meaning: "Refrigerator temperature down",
        aliases: ["colder"],
        roles: [],
      }),
    ]);
    expect(stepperMatch(fridge, "set the fridge to 36 degrees")?.floor).toBe(true);
    const never: AskJson = async () => {
      throw new Error("no model call for arrows");
    };
    const a = await answerGoal(fridge, "set the fridge to 36 degrees", never);
    expect(a.steps.map((s) => s.controlId)).toEqual(["f_up"]);
    expect(a.fired).toContain("safety floor: arrow pair");
  });
});

describe("a dial's target: its printed positions count, never an off position", () => {
  const dial = (target: string, extra: Partial<Control> = {}) =>
    map(
      [
        ctl("program_dial", "Off", {
          kind: "dial",
          group: "cycle",
          printedText: "Uit",
          meaning: "Off",
          options: ["Off", "Easy-Care Extra Dry", "Iron Dry", "Super Quick 40'"],
          printedOptions: [
            "Uit",
            "Kreukherstellend kastdroog extra",
            "Strijkdroog",
            "Extra Snel 40'",
          ],
          offOptions: ["Off"],
          roles: ["dial", "programSelector", "off"],
          target,
          ...extra,
        }),
      ],
      { appliance: "dryer" },
    );
  it("a target from its positions passes", () => {
    const r = checkSemantics(dial("drying cycle"));
    expect(r.map.controls[0]?.target).toBe("drying cycle");
    expect(r.problems).toEqual([]);
  });
  it("printed positions count too", () => {
    expect(checkSemantics(dial("strijkdroog setting")).problems).toEqual([]);
  });
  it("an off position is never the target: the neutral program dial", () => {
    for (const t of ["Off", "uit", "0"]) {
      const r = checkSemantics(dial(t));
      expect(r.map.controls[0]?.target, t).toBe("dryer program dial");
    }
  });
  it("nothing passes and the meaning is off: the neutral program dial, logged", () => {
    const r = checkSemantics(dial("laundry heat"));
    expect(r.map.controls[0]?.target).toBe("dryer program dial");
    expect(r.problems[0]).toMatch(
      /program_dial: target "laundry heat" not kept.*"dryer program dial" used/,
    );
  });
  it("a button that isn't a selector keeps the meaning fallback", () => {
    const m = map([ctl("go", "Start", { target: "laundry heat" })], { appliance: "dryer" });
    expect(checkSemantics(m).map.controls[0]?.target).toBe("Start");
  });
});
