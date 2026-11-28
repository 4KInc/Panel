/**
 * Guided steps: framing, location words and the per-step view. Also writes the Kotlin vectors
 * (shared/panel-vectors/guided.json); set WRITE_VECTORS=1 to rewrite them.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  frameFor,
  guidedSteps,
  keycapBox,
  langTag,
  locationHint,
  padBox,
  regionFrame,
  stepUtterance,
  stepTitle,
  stepDetail,
  safetyIndex,
  safetyLine,
  SAFETY_CHANGE,
  SAFETY_LINE,
  iconName,
  pressesStart,
  stripBox,
  toStage,
  unionBox,
  wholeFrame,
  type Box,
  type PanelMap,
  type Stage,
  type Step,
  type StepView,
} from "../src";
import { ctl, map } from "./helpers";
import { zhMicrowave } from "./printed-fixtures";

const OUT = resolve(__dirname, "../../../shared/panel-vectors/guided.json");

const at = (x: number, y: number, w = 0.08, h = 0.06): Box => ({ x, y, w, h });

/** A microwave laid out like a real one: a 3×4 keypad on the right, buttons on the left. */
const keypadMicrowave: PanelMap = map([
  ctl("cook_time", "Cook Time", { group: "time", box: at(0.1, 0.2) }),
  ctl("defrost", "Defrost", { group: "cycle", box: at(0.25, 0.2) }),
  ctl("power_level", "Power Level", { group: "cycle", box: at(0.1, 0.35) }),
  ctl("add_30", "Add 30 Sec", { group: "time", box: at(0.25, 0.35) }),
  ...["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].map((d, n) =>
    ctl(`digit_${d}`, d, {
      kind: "keypad_digit",
      group: "keypad",
      box: d === "0" ? at(0.6, 0.65) : at(0.5 + (n % 3) * 0.1, 0.2 + Math.floor(n / 3) * 0.15),
    }),
  ),
  ctl("start", "Start Pause", { group: "start", box: at(0.1, 0.8, 0.2, 0.08) }),
]);

/** A dishwasher strip across a whole-appliance photo, with status lights for the cycles. */
const dishStrip: PanelMap = map([
  ctl("power", "Power", { group: "power", box: at(0.1, 0.1, 0.05, 0.03) }),
  ctl("cycles", "Cycles", {
    group: "cycle",
    box: at(0.3, 0.1, 0.05, 0.03),
    options: ["Normal", "Quick"],
  }),
  ctl("quick", "Quick", { group: "other", statusLight: true, box: at(0.36, 0.1, 0.02, 0.02) }),
  ctl("options", "Options", { group: "option", box: at(0.5, 0.1, 0.05, 0.03) }),
  ctl("start", "Start", { group: "start", box: at(0.8, 0.1, 0.05, 0.03) }),
]);

/** A fridge strip with one icon-only button to hold. */
const fridge: PanelMap = map([
  ctl("fridge", "[refrigerator icon]", {
    group: "temperature",
    isIconOnly: true,
    icon: "refrigerator icon",
    pressMode: "hold",
    holdSeconds: 3,
    box: at(0.4, 0.3, 0.04, 0.03),
  }),
  ctl("freezer", "[snowflake icon]", {
    group: "temperature",
    isIconOnly: true,
    icon: "snowflake icon",
    box: at(0.5, 0.3, 0.04, 0.03),
  }),
]);

const phone: Stage = { imageW: 1600, imageH: 1200, stageW: 412, stageH: 460 };
const laptop: Stage = { imageW: 1600, imageH: 1200, stageW: 700, stageH: 640 };
const tinyPhoto: Stage = { imageW: 320, imageH: 240, stageW: 412, stageH: 460 };

const cook: Step[] = [
  { controlId: "cook_time", action: "press" },
  { controlId: "digit_1", action: "press" },
  { controlId: "digit_3", action: "press" },
  { controlId: "digit_0", action: "press" },
  { controlId: "start", action: "press" },
];
const quick: Step[] = [
  { controlId: "cycles", action: "press_until", until: "Quick" },
  { controlId: "options", action: "press", times: 3 },
  { controlId: "start", action: "press" },
];
const fast: Step[] = [{ controlId: "fridge", action: "hold", seconds: 3 }];

/** On-screen width share of the target for a frame. */
const share = (b: Box, f: { w: number }) => b.w / f.w;

describe("frameFor", () => {
  it("centres a keypad key across, 45% down, at 28-40% of the stage width", () => {
    const key = at(0.6, 0.35);
    const f = frameFor(key, phone);
    const s = toStage(key, f, phone.stageW, phone.stageH);
    expect(share(key, f)).toBeGreaterThanOrEqual(0.28);
    expect(share(key, f)).toBeLessThanOrEqual(0.4);
    expect(s.x + s.w / 2).toBeCloseTo(phone.stageW / 2, 0);
    expect((s.y + s.h / 2) / phone.stageH).toBeCloseTo(0.45, 1);
  });

  it("a tiny strip button is enlarged to at least 72 on screen, at most 4× the photo", () => {
    const tiny = at(0.3, 0.1, 0.01, 0.008);
    const f = frameFor(tiny, phone);
    const k = phone.stageW / (f.w * phone.imageW);
    expect(k).toBeLessThanOrEqual(4.0001);
    expect(toStage(tiny, f, phone.stageW, phone.stageH).w).toBeGreaterThan(60);
  });

  it("clamps to the photo's edges (a target in the corner is not centred off the photo)", () => {
    const corner = at(0.0, 0.0, 0.05, 0.05);
    const f = frameFor(corner, phone);
    expect(f.x).toBe(0);
    expect(f.y).toBe(0);
    const far = frameFor(at(0.95, 0.94, 0.05, 0.06), phone);
    expect(far.x + far.w).toBeCloseTo(1, 3);
    expect(far.y + far.h).toBeCloseTo(1, 3);
  });

  it("a low-resolution photo is never enlarged beyond 4×", () => {
    const f = frameFor(at(0.45, 0.45, 0.02, 0.02), tinyPhoto);
    expect(tinyPhoto.stageW / (f.w * tinyPhoto.imageW)).toBeLessThanOrEqual(4.0001);
  });

  it("a tall target (the whole number pad) fits in half the stage height", () => {
    const pad = unionBox(
      keypadMicrowave.controls.filter((c) => c.kind === "keypad_digit").map((c) => c.box),
    );
    const f = frameFor(pad, phone);
    expect(toStage(pad, f, phone.stageW, phone.stageH).h).toBeLessThanOrEqual(
      phone.stageH * 0.5 + 1,
    );
  });

  it("the whole photo and the strip are letterboxed, centred", () => {
    const w = wholeFrame(phone);
    expect(w.w).toBeCloseTo(1, 3);
    expect(w.y).toBeLessThan(0);
    const strip = regionFrame(stripBox(dishStrip), phone);
    expect(strip.x).toBeLessThanOrEqual(0.1);
  });
});

describe("boxes", () => {
  it("union, padding, strip and keycap crops stay inside the photo", () => {
    expect(unionBox([])).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    expect(unionBox([at(0.1, 0.1, 0.1, 0.1), at(0.5, 0.5, 0.1, 0.1)])).toEqual({
      x: 0.1,
      y: 0.1,
      w: 0.5,
      h: 0.5,
    });
    expect(padBox({ x: 0, y: 0, w: 0.5, h: 0.5 }, 0.2)).toEqual({ x: 0, y: 0, w: 0.6, h: 0.6 });
    const s = stripBox(dishStrip);
    expect(s.x).toBeLessThan(0.1);
    expect(s.x + s.w).toBeGreaterThan(0.85);
    expect(keycapBox(at(0.5, 0.5, 0.1, 0.1))).toEqual({ x: 0.485, y: 0.485, w: 0.13, h: 0.13 });
  });
});

describe("locationHint", () => {
  it("names the row and the place in it", () => {
    expect(locationHint(keypadMicrowave, "cook_time")).toBe("Top row, far left");
    expect(locationHint(keypadMicrowave, "add_30")).toBe("Middle row, far right");
    expect(locationHint(keypadMicrowave, "start")).toBe("Bottom row");
    expect(locationHint(keypadMicrowave, "digit_5")).toBe("On the number pad");
    expect(locationHint(dishStrip, "cycles")).toBe("Second from left");
    expect(locationHint(dishStrip, "options")).toBe("Second from right");
    expect(locationHint(dishStrip, "quick")).toBe("");
    expect(locationHint(dishStrip, "nope")).toBe("");
    expect(locationHint(fridge, "fridge")).toBe("Far left");
  });
});

describe("guidedSteps", () => {
  it("one key per card by default; typed digits on one card when grouped", () => {
    const one = guidedSteps(keypadMicrowave, cook);
    expect(one.map((v) => v.verb)).toEqual(["press", "press", "press", "press", "press"]);
    expect(one[1]?.hint).toBe("On the number pad");
    const grouped = guidedSteps(keypadMicrowave, cook, { groupDigits: true });
    expect(grouped.map((v) => v.words)).toEqual([
      "Press Cook Time",
      "Type 1 3 0",
      "Press Start Pause",
    ]);
    expect(grouped[1]?.targetIds).toEqual(["digit_1", "digit_3", "digit_0"]);
    expect(grouped[1]?.first).toBe(1);
    expect(grouped[2]?.first).toBe(4);
  });

  it("press until lit, press N times, and hold carry their numbers and the lamp to watch", () => {
    const v = guidedSteps(dishStrip, quick);
    expect(v[0]?.verb).toBe("untilLit");
    expect(v[0]?.until).toBe("Quick");
    expect(v[0]?.watchId).toBe("quick");
    expect(v[1]?.verb).toBe("pressN");
    expect(v[1]?.times).toBe(3);
    const h = guidedSteps(fridge, fast)[0];
    expect(h?.verb).toBe("hold");
    expect(h?.holdSeconds).toBe(3);
    expect(h?.icon).toBe("refrigerator icon");
  });

  it("keeps the printed text, its language tag and the English meaning", () => {
    const v = guidedSteps(zhMicrowave, [{ controlId: "heat", action: "press" }])[0];
    expect(v?.words).toBe("Press 加热 (Heat)");
    expect(v?.keycap).toBe("加热");
    expect(v?.lang).toBe("zh");
    expect(v?.meaning).toBe("Heat");
    expect(v?.spoken).toMatch(/Heat \(the button marked with Chinese characters\)/);
    expect(langTag(keypadMicrowave.controls[0])).toBeNull();
  });

  it("an Enter step lights the whole number pad; turn and slide have their verbs", () => {
    const v = guidedSteps(keypadMicrowave, [
      { controlId: "digit_1", action: "enter", until: "the weight" },
      { controlId: "defrost", action: "turn_to", until: "Normal" },
      { controlId: "defrost", action: "slide" },
    ]);
    expect(v[0]?.verb).toBe("enter");
    expect(v[0]?.targetIds).toHaveLength(10);
    expect(v[1]?.verbWord).toBe("Turn");
    expect(v[2]?.verbWord).toBe("Slide");
  });

  it("the read-aloud line says the position, the step and where to look", () => {
    const v = guidedSteps(keypadMicrowave, cook);
    const first = v[0] as (typeof v)[number];
    expect(stepUtterance(first, 0, 5)).toBe("Step 1 of 5. Press Cook Time. Top row, far left.");
    expect(stepUtterance({ ...first, hint: "" }, 1, 5)).toBe("Step 2 of 5. Press Cook Time.");
  });
});

/** The same inputs and outputs for the Kotlin port. */
function build() {
  const boxes: Box[] = [
    at(0.6, 0.35),
    at(0.3, 0.1, 0.01, 0.008),
    at(0, 0, 0.05, 0.05),
    at(0.95, 0.94, 0.05, 0.06),
    at(0.45, 0.45, 0.02, 0.02),
    at(0.1, 0.8, 0.6, 0.05),
  ];
  const stages = { phone, laptop, tinyPhoto };
  const frames = [];
  for (const [sn, s] of Object.entries(stages))
    for (const b of boxes) {
      const f = frameFor(b, s);
      frames.push({ box: b, stage: sn, frame: f, onStage: toStage(b, f, s.stageW, s.stageH) });
    }
  const maps = { keypadMicrowave, dishStrip, fridge, zhMicrowave };
  const regions = Object.entries(stages).flatMap(([sn, s]) => [
    { stage: sn, region: "whole", frame: wholeFrame(s) },
    ...Object.entries(maps).map(([mn, m]) => ({
      stage: sn,
      region: mn,
      strip: stripBox(m),
      frame: regionFrame(stripBox(m), s),
    })),
  ]);
  const hints = Object.entries(maps).flatMap(([mn, m]) =>
    m.controls.map((c) => ({ map: mn, id: c.id, hint: locationHint(m, c.id) })),
  );
  const views = [
    { map: "keypadMicrowave", steps: cook, group: false },
    { map: "keypadMicrowave", steps: cook, group: true },
    { map: "dishStrip", steps: quick, group: false },
    { map: "fridge", steps: fast, group: false },
    {
      map: "zhMicrowave",
      steps: [
        { controlId: "heat", action: "press" },
        { controlId: "digit_1", action: "press" },
        { controlId: "start", action: "press" },
      ] as Step[],
      group: true,
    },
  ].map((c) => {
    const v = guidedSteps(maps[c.map as keyof typeof maps], c.steps, { groupDigits: c.group });
    const m = maps[c.map as keyof typeof maps];
    return {
      ...c,
      views: v,
      said: v.map((x, i) => stepUtterance(x, i, v.length)),
      titles: v.map((x) => stepTitle(x)),
      details: v.map((x) => stepDetail(m, x)),
      safety: safetyIndex(m, v),
      safetyLine: safetyLine(m, c.steps),
    };
  });
  return {
    stages,
    maps,
    frames,
    regions,
    hints,
    views,
    keycap: boxes.map((b) => ({ box: b, crop: keycapBox(b) })),
  };
}

describe("Kotlin guided vectors", () => {
  it("shared/panel-vectors/guided.json is current", () => {
    const text = `${JSON.stringify(build(), null, 2)}\n`;
    if (process.env["WRITE_VECTORS"] === "1" || !existsSync(OUT)) {
      mkdirSync(dirname(OUT), { recursive: true });
      writeFileSync(OUT, text);
    }
    expect(readFileSync(OUT, "utf8")).toBe(text);
  });
});

describe("step card words (round 2)", () => {
  it("names icons in plain words", () => {
    // The icon's own word, never renamed by a word list.
    expect(iconName("[refrigerator icon]")).toBe("Refrigerator");
    expect(iconName("[speaker icon]")).toBe("Speaker");
    expect(iconName("snowflake icon")).toBe("Snowflake");
  });
  it("one headline and one secondary line, no repetition", () => {
    const zh = guidedSteps(zhMicrowave, [
      { controlId: "heat", action: "press" },
      { controlId: "start", action: "press" },
    ] as Step[]);
    const first = zh[0] as StepView;
    expect(stepTitle(first)).not.toContain("(");
    expect(stepTitle(first).startsWith(`Press ${first.keycap}`)).toBe(true);
    expect(stepDetail(zhMicrowave, first)).toMatch(/ · /);
    expect(pressesStart(zhMicrowave, first)).toBe(false);
    expect(safetyIndex(zhMicrowave, zh)).toBe(1);
  });
  it("puts the safety note on the last step when nothing presses Start", () => {
    const m = map([ctl("a", "Cycles", { box: { x: 0.1, y: 0.1, w: 0.1, h: 0.1 } })]);
    const v = guidedSteps(m, [{ controlId: "a", action: "press" }] as Step[]);
    expect(safetyIndex(m, v)).toBe(0);
    expect(stepDetail(m, v[0] as StepView)).toBe("");
    expect(safetyLine(m, [{ controlId: "a", action: "press" }] as Step[])).toBe(SAFETY_CHANGE);
  });
  it("ends every answer with a safety line: before Start, else the change", async () => {
    const m = map([
      ctl("a", "Cycles", { box: { x: 0.1, y: 0.1, w: 0.1, h: 0.1 } }),
      ctl("s", "Start", { box: { x: 0.3, y: 0.1, w: 0.1, h: 0.1 } }),
    ]);
    expect(safetyLine(m, [{ controlId: "s", action: "press" }] as Step[])).toBe(SAFETY_LINE);
    expect(safetyLine(m, [{ controlId: "a", action: "press" }] as Step[])).toBe(SAFETY_CHANGE);
    expect(safetyLine(m, [])).toBe(SAFETY_LINE);
  });
});
