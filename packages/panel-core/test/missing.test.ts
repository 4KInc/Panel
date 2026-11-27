// Never substitute a control: a named function is pressed with its own button or not at all.
import { describe, expect, it } from "vitest";
import {
  addSpotControl,
  answerGoal,
  fromRawMap,
  missingFunction,
  noSubstitute,
  spotCrop,
  spotPrompt,
  type AskJson,
} from "../src";
import { ctl, microwave } from "./helpers";
import { arrowFryer } from "./printed-fixtures";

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

// The look at a tapped spot, as the cloud returns it (one control, box in the crop).
const look = fromRawMap({
  appliance: "air fryer",
  display: null,
  controls: [
    {
      id: "keep_warm",
      label: "",
      printedText: "",
      meaning: "keep warm",
      icon: "circle with heat waves",
      kind: "button",
      group: "mode",
      function: "keep food warm",
      box_2d: [300, 300, 700, 700],
      pressMode: "press",
      holdSeconds: null,
      holdFunction: null,
      options: [],
      isIconOnly: true,
      confidence: 0.8,
      mergedOrUncertain: false,
    },
  ],
});
const crop = { x: 0.4, y: 0.6, w: 0.2, h: 0.3 };
// The usual jobs a Scan writes for each appliance (model-written per map, never a fixed list).
const fryer = { ...arrowFryer, usualJobs: ["keep warm", "preheat", "dehydrate", "reheat"] };
const mw = { ...microwave, usualJobs: ["defrost", "reheat", "keep warm", "child lock"] };

describe("no matching control → no substitute", () => {
  it("names the missing function and never asks the model", async () => {
    expect(missingFunction(fryer, "keep warm")).toBe("keep warm");
    expect(missingFunction(fryer, "keep it warm")).toBe("keep warm");
    // The model would press Start/Pause as a stand-in; it is never asked.
    const ask = fakeAsk([{ possible: true, steps: [{ controlId: "go", action: "press" }] }]);
    const a = await answerGoal(fryer, "keep warm", ask);
    expect(a.steps).toEqual([]);
    expect(a.noAnswer).toBe("missing");
    expect(a.missingFunction).toBe("keep warm");
    expect(a.words[0]).toBe("I couldn't find a keep warm button.");
    expect(ask.calls).toBe(0);
  });

  it("a function the panel has is answered as usual", () => {
    expect(missingFunction(mw, "defrost chicken")).toBeNull();
    expect(missingFunction(fryer, "cook for 15 minutes")).toBeNull();
    expect(missingFunction(fryer, "make toast")).toBeNull();
  });

  it("hybrid: without usual jobs, the built-in backstop still finds a missing function", () => {
    // A map whose semantics were never written (or a Scan that left the job out).
    expect(missingFunction(arrowFryer, "keep warm")).toBe("keep warm");
    expect(missingFunction(arrowFryer, "cook for 15 minutes")).toBeNull();
    // The appliance's own job decides first; the backstop only when none is named.
    const own = { ...arrowFryer, usualJobs: ["keep warm"] };
    expect(missingFunction(own, "keep warm")).toBe("keep warm");
    // A control is the function by the backstop's words too ("Warm" on the label).
    const warm = { ...arrowFryer, controls: [...arrowFryer.controls, ctl("w", "Warm")] };
    expect(missingFunction(warm, "keep warm")).toBeNull();
    expect(noSubstitute(arrowFryer, "keep warm", []).fired).toEqual([
      "no control for the named function (backstop)",
    ]);
  });

  it("present but not pressed: its own button, not Power or Start", () => {
    const m = { ...mw, controls: [...mw.controls, ctl("warm", "Keep Warm")] };
    const start = microwave.controls.find((c) => c.group === "start")?.id ?? "start";
    const r = noSubstitute(m, "keep warm", [{ controlId: start, action: "press" }]);
    expect(r.steps).toEqual([{ controlId: "warm", action: "press" }]);
    expect(r.missing).toBeNull();
    // Already pressing it: unchanged.
    const ok = [
      { controlId: "warm", action: "press" as const },
      { controlId: start, action: "press" as const },
    ];
    expect(noSubstitute(m, "keep warm", ok).steps).toEqual(ok);
  });

  it("a tapped spot becomes a confirmed control, and the answer uses it", async () => {
    expect(spotPrompt("keep warm", "air fryer")).toMatch(/"keep warm" button/);
    const added = addSpotControl(fryer, look, crop);
    // The crop's middle 40% (box_2d 300–700), placed back in the whole photo.
    expect(added?.control).toMatchObject({ id: "keep_warm", confirmed: true });
    const b = added?.control.box;
    expect([b?.x, b?.y, b?.w, b?.h].map((n) => Number(n?.toFixed(3)))).toEqual([
      0.46, 0.69, 0.08, 0.12,
    ]);
    const m = added?.map ?? fryer;
    expect(missingFunction(m, "keep warm")).toBeNull();
    // Even if the model still picks Start/Pause, the named button is the answer.
    const ask = fakeAsk([{ possible: true, steps: [{ controlId: "go", action: "press" }] }]);
    const a = await answerGoal(m, "keep warm", ask);
    expect(a.steps).toEqual([{ controlId: "keep_warm", action: "press" }]);
    expect(a.noAnswer).toBeNull();
  });

  it("the person's word wins when the look calls the button something else", () => {
    const other = {
      ...look,
      controls: look.controls.map((c) => ({ ...c, meaning: "airflow", function: "fan mode" })),
    };
    const added = addSpotControl(fryer, other, crop, "keep warm");
    expect(added?.control).toMatchObject({
      meaning: "keep warm",
      function: "fan mode",
      confirmed: true,
    });
    expect(missingFunction(added?.map ?? fryer, "keep warm")).toBeNull();
    // Without the person's word, the look is kept as it is.
    expect(addSpotControl(fryer, other, crop)?.control.meaning).toBe("airflow");
  });

  it("tapping a button already on the map updates it, never doubles it", () => {
    const first = addSpotControl(fryer, look, crop)?.map ?? fryer;
    const again = addSpotControl(first, look, crop, "keep warm");
    expect(again?.map.controls).toHaveLength(first.controls.length);
    expect(again?.control.id).toBe("keep_warm");
  });

  it("a look that found no button adds nothing", () => {
    expect(addSpotControl(fryer, { ...look, controls: [] }, crop)).toBeNull();
  });

  it("the crop is a square around the tap, inside the photo", () => {
    expect(spotCrop({ x: 0.5, y: 0.5 }, 1000, 500)).toEqual({ x: 0.425, y: 0.35, w: 0.15, h: 0.3 });
    expect(spotCrop({ x: 0.99, y: 0.01 }, 1000, 1000)).toEqual({ x: 0.7, y: 0, w: 0.3, h: 0.3 });
  });
});
