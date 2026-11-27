// Rotated or sideways photos (2a): the photo is turned upright and every box moves with it.
import { describe, expect, it } from "vitest";
import {
  fromRawMap,
  rotateBox,
  rotateMap,
  rotatedSize,
  pickedTurn,
  uprightFromTextTop,
  uprightOf,
} from "../src";
import { RAW_NL_WASHER_LOCK } from "./printed-fixtures";

const b = { x: 0.1, y: 0.2, w: 0.3, h: 0.1 };

describe("orientation", () => {
  it("reads the Scan's answer as 0/90/180/270", () => {
    expect([90, 180, 270, 0, -90, 360, 95, "90", null].map(uprightOf)).toEqual([
      90, 180, 270, 0, 270, 0, 90, 0, 0,
    ]);
  });

  it("the turn comes from the edge the tops of the letters point to", () => {
    expect(
      ["top", "right", "bottom", "left", "Right ", "sideways"].map(uprightFromTextTop),
    ).toEqual([0, 270, 180, 90, 270, 0]);
    // textTop wins over a degrees answer (older prompt) when both are present.
    expect(fromRawMap({ ...RAW_NL_WASHER_LOCK, textTop: "right", upright: 90 }).upright).toBe(270);
  });

  it("the sideways pick: A is turned 90°, B 270°", () => {
    expect(pickedTurn('{"upright":"A"}')).toBe(90);
    expect(pickedTurn('```json\n{"upright":"B"}\n```')).toBe(270);
    expect(pickedTurn('{"upright":"C"}')).toBeNull();
    expect(pickedTurn("not json")).toBeNull();
  });

  it("moves a box with the photo", () => {
    expect(rotateBox(b, 90)).toEqual({ x: 0.7, y: 0.1, w: 0.1, h: 0.3 });
    expect(rotateBox(b, 180)).toEqual({ x: 0.6, y: 0.7, w: 0.3, h: 0.1 });
    expect(rotateBox(b, 270)).toEqual({ x: 0.2, y: 0.6, w: 0.1, h: 0.3 });
    expect(rotateBox(rotateBox(b, 90), 270)).toEqual(b);
    expect(rotateBox(rotateBox(b, 180), 180)).toEqual(b);
    expect(rotatedSize(1536, 864, 90)).toEqual({ width: 864, height: 1536 });
  });

  it("a sideways Scan: upright kept only until the map is turned, then dropped", () => {
    const side = fromRawMap({ ...RAW_NL_WASHER_LOCK, upright: 90 });
    expect(side.upright).toBe(90);
    expect(fromRawMap({ ...RAW_NL_WASHER_LOCK, upright: 0 }).upright).toBeUndefined();
    const up = rotateMap(side, 90);
    expect(up.upright).toBeUndefined();
    const spin = (m: typeof up) => m.controls.find((c) => c.id === "spin")?.box;
    expect(spin(up)).toEqual(rotateBox(spin(side) ?? b, 90));
    // Everything but the boxes is unchanged.
    expect(up.controls.map((c) => c.label)).toEqual(side.controls.map((c) => c.label));
  });
});
