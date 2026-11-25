// Corrections keyed by printed label survive a re-Teach whose ids differ.
import { describe, expect, it } from "vitest";
import { applyCorrections, controlKeys, keyCorrections, labelKey, matchCorrections } from "../src";
import { ctl, map } from "./helpers";

describe("confirm-step corrections: add and remove", () => {
  const m = map([ctl("start", "Start"), ctl("clean", "Clean")]);
  it("adds a missed button around a tap and removes status lights", () => {
    const box = { x: 0.4, y: 0.4, w: 0.1, h: 0.1 };
    const c = applyCorrections(m, {
      add: [
        { label: "Delay Start", box },
        { label: "Start", box },
      ],
      remove: ["clean"],
    });
    expect(c.controls.map((x) => x.id)).toEqual(["start", "delay_start", "start_2"]);
    expect(c.controls[1]).toMatchObject({
      label: "Delay Start",
      box,
      kind: "button",
      confirmed: true,
    });
  });
});

const at = (x: number) => ({ box: { x, y: 0.1, w: 0.1, h: 0.1 } });

describe("5b.4 split buttons get ids from their names", () => {
  it("heat_dry and high_temp; a name already used gets _2; no name falls back to <id>_<n>", () => {
    const m = map([
      ctl("start", "Start"),
      ctl("opts", "Options", { box: { x: 0, y: 0, w: 0.2, h: 0.1 } }),
    ]);
    const ids = (parts: { label?: string }[]) =>
      applyCorrections(m, { split: { opts: parts } }).controls.map((c) => c.id);
    expect(ids([{ label: "Heat Dry" }, { label: "High Temp" }])).toEqual([
      "start",
      "heat_dry",
      "high_temp",
    ]);
    expect(ids([{ label: "Start" }, { label: "Heat Dry" }])).toEqual([
      "start",
      "start_2",
      "heat_dry",
    ]);
    expect(ids([{}, {}])).toEqual(["start", "opts_1", "opts_2"]);
  });
});

describe("label keys", () => {
  it("normalizes case, spaces and punctuation", () => {
    expect(labelKey("START Resume")).toBe(labelKey("Start/Resume"));
    expect(labelKey("Add 30 Sec")).toBe("add30sec");
  });
  it("two controls that print the same label get #2 left to right", () => {
    const m = map([
      ctl("b", "Options", at(0.6)),
      ctl("a", "Options", at(0.2)),
      ctl("s", "Start", at(0.9)),
    ]);
    expect(Object.fromEntries(controlKeys(m))).toEqual({
      a: "options",
      b: "options#2",
      s: "start",
    });
  });
});

describe("re-Teach: corrections follow the label, not the id", () => {
  const first = map([
    ctl("sound_button", "Sound", { ...at(0.1), group: "other" }),
    ctl("bulb", "[bulb icon]", { ...at(0.3), isIconOnly: true }),
    ctl("opts", "Options", at(0.5)),
    ctl("clean_light", "Clean", at(0.7)),
    ctl("start", "START Resume", at(0.9)),
  ]);
  const owner = {
    rename: {
      sound_button: { pressMode: "press" as const, holdUnknown: true },
      bulb: { label: "Light", function: "light on or off" },
    },
    split: { opts: [{ label: "Heat Dry" }, { label: "High Temp" }] },
    remove: ["clean_light"],
  };
  const saved = keyCorrections(first, owner);

  it("saves them keyed by printed label, with names to show", () => {
    expect(Object.keys(saved.rename ?? {})).toEqual(["sound", "bulbicon"]);
    expect(Object.keys(saved.split ?? {})).toEqual(["options"]);
    expect(saved.remove).toEqual(["clean"]);
    expect(saved.labels?.["bulbicon"]).toBe("Light");
  });

  it("a new read with new ids gets every correction back", () => {
    const again = map([
      ctl("btn_1", "SOUND", at(0.1)),
      ctl("btn_2", "[Bulb Icon]", at(0.3)),
      ctl("btn_3", "Options", at(0.5)),
      ctl("btn_4", "Clean", at(0.7)),
      ctl("btn_5", "Start/Resume", at(0.9)),
    ]);
    const { corr, missing } = matchCorrections(again, saved);
    expect(missing).toEqual([]);
    const fixed = applyCorrections(again, corr);
    expect(fixed.controls.find((c) => c.id === "btn_1")).toMatchObject({ holdUnknown: true });
    expect(fixed.controls.find((c) => c.id === "btn_2")?.label).toBe("Light");
    expect(fixed.controls.map((c) => c.label)).toEqual([
      "SOUND",
      "Light",
      "Heat Dry",
      "High Temp",
      "Start/Resume",
    ]);
  });

  it("a split the new read already found apart becomes renames of those buttons", () => {
    const apart = map([
      ctl("x", "Sound", at(0.1)),
      ctl("y", "[bulb icon]", at(0.3)),
      ctl("hd", "Heat Dry", at(0.45)),
      ctl("ht", "High Temp", at(0.55)),
    ]);
    const { corr, missing } = matchCorrections(apart, saved);
    expect(missing).toEqual([]);
    expect(Object.keys(corr.rename ?? {}).sort()).toEqual(["hd", "ht", "x", "y"]);
  });

  it("a correction whose button isn't on the new read is shown, never dropped", () => {
    const less = map([ctl("y", "[bulb icon]", at(0.3)), ctl("z", "Options", at(0.5))]);
    const { missing, leftover } = matchCorrections(less, saved);
    expect(missing).toEqual([{ key: "sound", label: "Sound", kind: "rename" }]);
    expect(leftover.rename?.["sound"]).toEqual({ pressMode: "press", holdUnknown: true });
    expect(leftover.labels).toEqual({ sound: "Sound" });
  });

  it("a renamed button also matches by the name the person gave it", () => {
    const named = map([ctl("l", "Light", at(0.3))]);
    const { corr } = matchCorrections(named, saved);
    expect(corr.rename?.["l"]).toMatchObject({ label: "Light" });
  });

  it("an added button the new read found becomes a rename; otherwise it's added again", () => {
    const withAdd = keyCorrections(first, {
      add: [{ label: "Lock", function: "lock", box: { x: 0.8, y: 0.8, w: 0.1, h: 0.1 } }],
    });
    const found = matchCorrections(map([ctl("k", "LOCK", at(0.8))]), withAdd);
    expect(found.corr.rename?.["k"]).toEqual({ label: "Lock", function: "lock" });
    expect(matchCorrections(map([]), withAdd).corr.add).toHaveLength(1);
  });

  it("nothing saved → nothing to do", () => {
    expect(matchCorrections(first, undefined)).toEqual({ corr: {}, missing: [], leftover: {} });
  });

  it("a split saved from a merged read renames the buttons a later read found apart", () => {
    const merged = map([ctl("m", "Options", { ...at(0.5), mergedOrUncertain: true })]);
    const saved2 = keyCorrections(merged, {
      split: { m: [{ label: "Options (Heat Dry)" }, { label: "Options (High Temp)" }] },
    });
    const apart = map([ctl("o1", "Options", at(0.4)), ctl("o2", "Options", at(0.6))]);
    const { corr, missing } = matchCorrections(apart, saved2);
    expect(missing).toEqual([]);
    expect(corr.split).toBeUndefined();
    expect(applyCorrections(apart, corr).controls.map((c) => c.label)).toEqual([
      "Options (Heat Dry)",
      "Options (High Temp)",
    ]);
  });

  it("renames saved for two same-label buttons split a later read that merged them", () => {
    const apart = map([ctl("o1", "Options", at(0.4)), ctl("o2", "Options", at(0.6))]);
    const saved2 = keyCorrections(apart, {
      rename: {
        o1: { label: "Options (Heat Dry)", options: ["Heat Dry"] },
        o2: { label: "Options (High Temp)", options: ["High Temp"] },
      },
    });
    const merged = map([ctl("m", "Options", { ...at(0.5), mergedOrUncertain: true })]);
    const { corr, missing } = matchCorrections(merged, saved2);
    expect(missing).toEqual([]);
    expect(applyCorrections(merged, corr).controls.map((c) => [c.label, c.options])).toEqual([
      ["Options (Heat Dry)", ["Heat Dry"]],
      ["Options (High Temp)", ["High Temp"]],
    ]);
  });

  it("a button read under another label is found by where it was on the photo", () => {
    const box = (x: number) => ({ box: { x, y: 0.2, w: 0.1, h: 0.08 } });
    const read1 = map([ctl("hd", "Heat Dry", box(0.4)), ctl("ed", "Extended Dry", box(0.6))]);
    const saved2 = keyCorrections(read1, {
      rename: {
        hd: { label: "Options (Heat Dry / Extended Dry)" },
        ed: { label: "Options (Sani Rinse / High Temp)" },
      },
    });
    const read2 = map([
      ctl("o1", "Options", { box: { x: 0.41, y: 0.21, w: 0.1, h: 0.08 } }),
      ctl("o2", "Options", { box: { x: 0.59, y: 0.2, w: 0.1, h: 0.07 } }),
    ]);
    const { corr, missing } = matchCorrections(read2, saved2);
    expect(missing).toEqual([]);
    expect(applyCorrections(read2, corr).controls.map((c) => c.label)).toEqual([
      "Options (Heat Dry / Extended Dry)",
      "Options (Sani Rinse / High Temp)",
    ]);
    // And the other way: one merged box covering both saved positions is split into them.
    const merged = map([ctl("m", "Options", { box: { x: 0.38, y: 0.18, w: 0.35, h: 0.12 } })]);
    const back = matchCorrections(merged, saved2);
    expect(back.missing).toEqual([]);
    expect(applyCorrections(merged, back.corr).controls.map((c) => c.label)).toEqual([
      "Options (Heat Dry / Extended Dry)",
      "Options (Sani Rinse / High Temp)",
    ]);
  });
});
