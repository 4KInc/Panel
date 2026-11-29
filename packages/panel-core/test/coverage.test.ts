/**
 * Never a stand-in program for a job the appliance doesn't do (coverage.ts): "quick dry" on a washer
 * is "This washer doesn't dry.", not its Quick/Mix wash; "quick wash with extra dry" on a dryer
 * offers the part it can do ("Extra dry"). A dishwasher's "quick wash with extra dry" and a
 * washer-dryer's drying still pass. Dials named after a position say "Dial · …" on the card, never
 * the position. Invented maps only. Writes shared/panel-vectors/coverage.json for Kotlin
 * (WRITE_VECTORS=1 rewrites it).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  answerGoal,
  guidedSteps,
  lacksFunction,
  stepDetail,
  type AskJson,
  type Lang,
  type PanelMap,
  type Step,
} from "../src";
import { ctl, map } from "./helpers";

const OUT = resolve(__dirname, "../../../shared/panel-vectors/coverage.json");
const at = (x: number, y = 0.4) => ({ x, y, w: 0.1, h: 0.1 });
const noModel: AskJson = async () => {
  throw new Error("decided in code: no model call");
};

const dial = (options: string[], printedOptions: string[], extra = {}) =>
  ctl("program", "Off", {
    kind: "dial",
    group: "cycle",
    printedText: "Uit",
    meaning: "Off",
    language: "Dutch",
    options,
    printedOptions,
    roles: ["dial", "programSelector", "off"],
    box: at(0.05),
    ...extra,
  });

const MAPS: Record<string, PanelMap> = {
  washer: map(
    [
      dial(
        ["Off", "Cotton", "Quick/Mix", "Rinse", "Spin/Drain", "Super 15/30 min"],
        ["Uit", "Katoen", "Snel + Mix", "Spoelen", "Centrifugeren/Pompen", "Extra snel 15'/30'"],
        {
          optionAliases: [
            { option: "Spin/Drain", aliases: ["spin dry", "spin only", "drain water"] },
            { option: "Super 15/30 min", aliases: ["speed wash", "fast wash"] },
          ],
        },
      ),
      ctl("spin", "Spin", { group: "option", roles: ["optionSelector"], box: at(0.5) }),
      ctl("start", "Start", { group: "start", roles: ["start", "cancel"], box: at(0.9) }),
    ],
    {
      appliance: "front-load washer",
      programWord: "program",
      usualJobs: ["spin", "rinse", "delay start", "child lock"],
      genericGoals: ["do laundry", "wash clothes"],
    },
  ),
  dryer: map(
    [
      dial(
        ["Off", "Cotton Extra Dry", "Cotton Cupboard Dry", "Super Quick 40'"],
        ["Uit", "kastdroog extra", "kastdroog", "Extra Snel 40'"],
        { box: at(0.45) },
      ),
      ctl("start", "Start Stop", { group: "start", roles: ["start", "cancel"], box: at(0.9) }),
    ],
    {
      appliance: "dryer",
      programWord: "cycle",
      usualJobs: ["anti crease", "delay start"],
      genericGoals: ["dry clothes", "dry laundry"],
    },
  ),
  dishwasher: map(
    [
      ctl("power", "On Off", { printedText: "Aan Uit", group: "power", box: at(0.05) }),
      ctl("quick", "Quick", { printedText: "Snel", group: "cycle", box: at(0.3) }),
      ctl("extra_dry", "Extra Dry", {
        printedText: "Extra Droog",
        group: "option",
        roles: ["optionSelector"],
        box: at(0.5),
      }),
      ctl("start", "Start", { group: "start", roles: ["start"], box: at(0.9) }),
    ],
    { appliance: "dishwasher", genericGoals: ["wash the dishes"] },
  ),
  washerDryer: map(
    [
      ctl("program", "Program", {
        kind: "dial",
        group: "cycle",
        options: ["Cotton", "Wash & Dry", "Dry Only", "Spin"],
        roles: ["dial", "programSelector"],
        box: at(0.1),
      }),
      ctl("start", "Start", { group: "start", roles: ["start"], box: at(0.9) }),
    ],
    { appliance: "washer dryer" },
  ),
  microwave: map(
    [
      ctl("time", "Cook Time", { group: "time", roles: ["setsTime"], box: at(0.2) }),
      ctl("start", "Start", { group: "start", roles: ["start"], box: at(0.9) }),
    ],
    { appliance: "microwave" },
  ),
};

/** [map, goal] — every one decided in code, before any model call. */
const CASES: [string, string][] = [
  // The two bugs found on the phone.
  ["washer", "Quick dry 40 minutes"],
  ["dryer", "Quick wash with extra dry"],
  // Still answered (no can't-do): the job is there.
  ["dishwasher", "quick wash with extra dry"],
  ["washerDryer", "quick wash and dry"],
  ["washerDryer", "dry only"],
  ["washer", "spin dry the towels"],
  ["washer", "quick wash"],
  ["dryer", "Snel drogen, 40 minuten"],
  ["microwave", "heat for 1 minute 30"],
  // Other languages ask for the same missing job.
  ["washer", "snel drogen, 40 minuten"],
  ["washer", "secar rápido"],
  ["washer", "schnell trocknen"],
  ["dryer", "wassen op 40 graden"],
  // Nothing close on a different kind of appliance.
  ["microwave", "dry my clothes"],
  ["dishwasher", "freeze the leftovers"],
];

/** [map, step]: the card's second line for a dial named after its Off position. */
const DETAILS: [string, Step][] = [
  ["washer", { controlId: "program", action: "turn_to", until: "Quick/Mix" }],
  ["dryer", { controlId: "program", action: "turn_to", until: "Cotton Extra Dry" }],
];
const LANGS: Lang[] = ["en", "nl", "es"];

async function build() {
  const cases = [];
  for (const [m, goal] of CASES) {
    const lacks = lacksFunction(MAPS[m] as PanelMap, goal);
    const a = lacks ? await answerGoal(MAPS[m] as PanelMap, goal, noModel) : null;
    cases.push({
      map: m,
      goal,
      expected: {
        lacks,
        ...(a ? { noAnswer: a.noAnswer ?? null, steps: a.steps.length, words: a.words } : {}),
      },
    });
  }
  const details = DETAILS.map(([m, step]) => ({
    map: m,
    step,
    expected: Object.fromEntries(
      LANGS.map((lang) => [
        lang,
        stepDetail(
          MAPS[m] as PanelMap,
          guidedSteps(MAPS[m] as PanelMap, [step], { lang })[0] as never,
          lang,
        ),
      ]),
    ),
  }));
  return {
    _about:
      "Jobs an appliance doesn't do are a can't-do naming the job, never a stand-in program; dials named after a position say what they are (Kotlin must match). Generated by packages/panel-core/test/coverage.test.ts.",
    maps: MAPS,
    cases,
    details,
  };
}

describe("a job the appliance doesn't do", () => {
  it("washer + quick dry: can't-do, names drying, offers a quick wash and says what spin does", async () => {
    const a = await answerGoal(MAPS["washer"] as PanelMap, "Quick dry 40 minutes", noModel);
    expect(a.noAnswer).toBe("cant");
    expect(a.steps).toEqual([]);
    expect(a.lacks).toEqual({ fn: "dry", verb: "dry", tryGoal: "Quick wash", spin: "Spin/Drain" });
    expect(a.words.slice(0, 2)).toEqual([
      "This front-load washer doesn't dry.",
      "Spin/Drain removes water, but it doesn't dry.",
    ]);
  });

  it("dryer + quick wash with extra dry: can't wash; offers the drying part on its own", async () => {
    const a = await answerGoal(MAPS["dryer"] as PanelMap, "Quick wash with extra dry", noModel);
    expect(a.noAnswer).toBe("cant");
    expect(a.lacks).toMatchObject({ fn: "wash", tryGoal: "Extra dry", spin: null });
    expect(a.words[0]).toBe("This dryer doesn't wash.");
  });

  it("still answered when the job is there (an option on a covering program counts)", () => {
    for (const [m, g] of [
      ["dishwasher", "quick wash with extra dry"],
      ["washerDryer", "quick wash and dry"],
      ["washer", "spin dry the towels"],
      ["dryer", "Snel drogen, 40 minuten"],
    ] as const)
      expect(lacksFunction(MAPS[m] as PanelMap, g), `${m}: ${g}`).toBeNull();
  });

  it("other languages, and nothing to suggest across kinds of appliance", () => {
    expect(lacksFunction(MAPS["washer"] as PanelMap, "secar rápido")?.fn).toBe("dry");
    expect(lacksFunction(MAPS["dryer"] as PanelMap, "wassen op 40 graden")?.fn).toBe("wash");
    expect(lacksFunction(MAPS["microwave"] as PanelMap, "dry my clothes")).toMatchObject({
      fn: "dry",
      tryGoal: null,
    });
  });

  it("a dial named after its Off position: 'Dial · …', never 'Off · …'", () => {
    const m = MAPS["washer"] as PanelMap;
    const step = DETAILS[0]?.[1] as Step;
    const d = stepDetail(m, guidedSteps(m, [step])[0] as never, "en");
    expect(d.startsWith("Dial · ")).toBe(true);
    expect(d).not.toMatch(/\bOff\b/);
  });

  it("shared/panel-vectors/coverage.json is current", async () => {
    const text = `${JSON.stringify(await build(), null, 2)}\n`;
    if (process.env["WRITE_VECTORS"] === "1" || !existsSync(OUT)) writeFileSync(OUT, text);
    expect(readFileSync(OUT, "utf8")).toBe(text);
  });
});
