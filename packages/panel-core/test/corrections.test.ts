import { describe, expect, it } from "vitest";
import { applyCorrections } from "../src";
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
