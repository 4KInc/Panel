// The visual layer from design/tokens.json: display-only geometry and the Home "Ask again".
import { fireEvent, render, screen } from "@testing-library/preact";
import { describe, expect, it, vi } from "vitest";
import type { SavedPanel } from "../src/store/panels";
import { cropStyle, Home } from "../src/ui/Home";
import { focusFrame } from "../src/ui/PhotoBoxes";
import { tidyBoxes } from "../src/ui/tidy";
import { ctl, madeUpMap } from "./fakes";

const panel = (extra: Partial<SavedPanel> = {}): SavedPanel => ({
  id: "p1",
  name: "Microwave",
  map: madeUpMap(),
  photo: new Blob(["x"], { type: "image/jpeg" }),
  tasks: [],
  recipes: "ready",
  createdAt: 1,
  updatedAt: 1,
  ...extra,
});

describe("tidy reveal boxes", () => {
  it("draws one group at one size, centred on each key, with no overlaps", () => {
    const keys = [
      ctl("k1", "1", { group: "keypad", box: { x: 0.1, y: 0.1, w: 0.08, h: 0.05 } }),
      ctl("k2", "2", { group: "keypad", box: { x: 0.17, y: 0.1, w: 0.12, h: 0.05 } }),
      ctl("k3", "3", { group: "keypad", box: { x: 0.3, y: 0.1, w: 0.08, h: 0.05 } }),
      ctl("solo", "Start", { group: "start", box: { x: 0.5, y: 0.5, w: 0.2, h: 0.1 } }),
    ];
    const out = tidyBoxes(keys);
    const [a, b, c] = ["k1", "k2", "k3"].map((id) => out[id]);
    if (!a || !b || !c) throw new Error("missing box");
    expect(a.w).toBeCloseTo(b.w);
    expect(b.w).toBeCloseTo(c.w);
    expect(a.x + a.w).toBeLessThan(b.x);
    expect(b.x + b.w).toBeLessThan(c.x);
    // Each stays centred on its own key.
    expect(b.x + b.w / 2).toBeCloseTo(0.17 + 0.06);
    // A control alone in its group keeps its own box.
    expect(out["solo"]).toEqual(keys[3]?.box);
  });
});

describe("guided zoom", () => {
  it("zooms in on a small control and keeps the photo filling the frame", () => {
    const f = focusFrame({ x: 0.9, y: 0.9, w: 0.05, h: 0.05 });
    expect(f.scale).toBeGreaterThan(1.5);
    // Clamped: never pans past the photo's edge.
    expect(f.left).toBeCloseTo((1 - f.scale) * 100);
    expect(f.top).toBeCloseTo((1 - f.scale) * 100);
    const g = focusFrame({ x: 0, y: 0, w: 0.05, h: 0.05 });
    expect(g.left).toBe(0);
    expect(g.top).toBe(0);
  });
});

describe("Home cards", () => {
  it("crops each card to its buttons", () => {
    const s = cropStyle(panel());
    expect(s["objectPosition"]).toMatch(/%/);
    expect(s["transform"]).toMatch(/^scale\(/);
    expect(cropStyle(panel({ map: { ...madeUpMap(), controls: [] } }))).toEqual({});
  });

  it("offers Ask again with the last goal, and the card itself opens the panel", () => {
    const onOpen = vi.fn();
    const onAskAgain = vi.fn();
    const p = panel({ lastGoal: "heat for 1:30" });
    render(<Home panels={[p]} onTeach={() => {}} onOpen={onOpen} onAskAgain={onAskAgain} />);
    expect(screen.getByText("Last time: “heat for 1:30”")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ask again: heat for 1:30" }));
    expect(onAskAgain).toHaveBeenCalledWith(p, "heat for 1:30");
    fireEvent.click(screen.getByRole("button", { name: "Microwave" }));
    expect(onOpen).toHaveBeenCalledWith(p);
  });

  it("has no Ask again before anything was asked", () => {
    render(<Home panels={[panel()]} onTeach={() => {}} onOpen={() => {}} />);
    expect(screen.queryByRole("button", { name: /Ask again/ })).toBeNull();
    expect(screen.getByText("5 buttons")).toBeTruthy();
  });
});
