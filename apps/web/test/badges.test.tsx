import { render, screen } from "@testing-library/preact";
import type { Control, PanelMap } from "@panel/core";
import { describe, expect, it } from "vitest";
import { leaderLine, placeBadges, type Rect } from "../src/ui/badges";
import { PAD_ID, photoTargets, stepNumbers } from "../src/ui/Ask";
import { PhotoBoxes } from "../src/ui/PhotoBoxes";

const ctl = (id: string, kind: Control["kind"], x: number, y: number): Control => ({
  id,
  label: id,
  kind,
  group: kind === "keypad_digit" ? "keypad" : "other",
  function: id,
  pressMode: "press",
  holdSeconds: null,
  holdFunction: null,
  options: [],
  isIconOnly: false,
  confidence: 1,
  mergedOrUncertain: false,
  box: { x, y, w: 0.05, h: 0.05 },
});
const map: PanelMap = {
  appliance: "microwave",
  display: { currentValue: null, unit: null },
  controls: [
    ...[1, 2, 3, 4, 5].map((d, n) => ctl(`digit_${d}`, "keypad_digit", 0.3 + n * 0.08, 0.4)),
    ...[6, 7, 8, 9, 0].map((d, n) => ctl(`digit_${d}`, "keypad_digit", 0.3 + n * 0.08, 0.48)),
    ctl("defrost", "button", 0.5, 0.3),
    ctl("start", "button", 0.6, 0.56),
  ],
  recipes: [],
};
const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('"Enter …" outlines the number pad, never one key', () => {
  const steps = [
    { controlId: "defrost", action: "press" as const },
    { controlId: "digit_1", action: "enter" as const, until: "the time" },
    { controlId: "start", action: "press" as const },
  ];

  it("maps the enter step to one pad outline around every digit key", () => {
    const t = photoTargets(map, steps);
    expect(t.steps.map((s) => s.controlId)).toEqual(["defrost", PAD_ID, "start"]);
    const pad = t.controls.find((c) => c.id === PAD_ID);
    expect(pad?.box.x).toBeCloseTo(0.3);
    expect(pad?.box.y).toBeCloseTo(0.4);
    expect((pad?.box.x ?? 0) + (pad?.box.w ?? 0)).toBeCloseTo(0.67);
    expect(stepNumbers(t.steps)).toEqual({ defrost: "1", [PAD_ID]: "2", start: "3" });
  });

  it("a '▲ or ▼' step numbers both arrows", () => {
    expect(
      stepNumbers([
        { controlId: "fridge_up", action: "press_until", until: "36°F", altId: "fridge_down" },
      ]),
      // One badge per step: both arrows ringed, the number on the first.
    ).toEqual({ fridge_up: "1", fridge_down: "" });
  });

  it("draws the pad dashed with one badge, and no box on the 1 key", () => {
    const t = photoTargets(map, steps);
    render(
      <PhotoBoxes
        url=""
        alt="photo"
        controls={t.controls}
        highlight={[...new Set(t.steps.map((s) => s.controlId))]}
        numbers={stepNumbers(t.steps)}
      />,
    );
    expect(screen.getByTestId(`box-${PAD_ID}`).className).toContain("box--group");
    expect(screen.getByTestId(`box-${PAD_ID}`).textContent).toBe("2");
    expect(screen.queryByTestId("box-digit_1")).toBeNull();
  });

  it("presses on digits the goal gave still outline the single keys", () => {
    const t = photoTargets(map, [{ controlId: "digit_2", action: "press" }]);
    expect(t.steps[0]?.controlId).toBe("digit_2");
    expect(t.controls.some((c) => c.id === PAD_ID)).toBe(false);
  });
});

describe("badge placement", () => {
  const W = 800;
  const H = 1000;
  const size = { w: 28, h: 28 };

  it("the crowded half-power keypad: no badge sits on another", () => {
    // Cook Time, 2, 0 (×2 → "3, 4"), Power Level right under Cook Time, 5 next to 0, Start below.
    const boxes: Rect[] = [
      { x: 240, y: 680, w: 60, h: 40 }, // cook time
      { x: 290, y: 510, w: 40, h: 40 }, // 2
      { x: 450, y: 550, w: 40, h: 40 }, // 0
      { x: 240, y: 728, w: 60, h: 40 }, // power level
      { x: 450, y: 505, w: 40, h: 40 }, // 5
      { x: 380, y: 590, w: 80, h: 40 }, // start
    ];
    const sizes = [size, size, { w: 44, h: 28 }, size, size, size];
    const out = placeBadges(boxes, sizes, { w: W, h: H });
    const rects = out.map((o, n) => ({
      x: (boxes[n] as Rect).x + o.dx,
      y: (boxes[n] as Rect).y + o.dy,
      ...(sizes[n] as { w: number; h: number }),
    }));
    for (let a = 0; a < rects.length; a++)
      for (let b = a + 1; b < rects.length; b++)
        expect(overlaps(rects[a] as Rect, rects[b] as Rect), `badges ${a} and ${b}`).toBe(false);
    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(W);
    }
  });

  it("keeps the badge above the box when there is room", () => {
    expect(placeBadges([{ x: 100, y: 100, w: 40, h: 40 }], [size], { w: W, h: H })).toEqual([
      { dx: 6, dy: -32 },
    ]);
  });

  it("moves a badge below a box at the top edge", () => {
    const [o] = placeBadges([{ x: 100, y: 2, w: 40, h: 40 }], [size], { w: W, h: H });
    expect(o?.dy).toBe(44);
  });
});

describe("5b.2 leader lines and the far ring", () => {
  it("a line runs from the badge centre to the nearest point of the box edge", () => {
    expect(leaderLine({ w: 40, h: 20 }, { dx: 6, dy: -32 }, { w: 28, h: 28 })).toEqual({
      x1: 20,
      y1: -18,
      x2: 20,
      y2: 0,
    });
    // Off a corner: to the corner.
    expect(leaderLine({ w: 40, h: 20 }, { dx: 50, dy: 30 }, { w: 20, h: 20 })).toEqual({
      x1: 60,
      y1: 40,
      x2: 40,
      y2: 20,
    });
  });

  it("a crowded row: every badge gets its own spot (the far ring when the near one is taken)", () => {
    // 6 small keys side by side, badges wider than the keys.
    const boxes = Array.from({ length: 6 }, (_, i) => ({ x: 100 + i * 22, y: 100, w: 20, h: 20 }));
    const sizes = boxes.map(() => ({ w: 28, h: 28 }));
    const out = placeBadges(boxes, sizes, { w: 400, h: 300 });
    const rects = out.map((o, i) => ({
      x: (boxes[i]?.x ?? 0) + o.dx,
      y: (boxes[i]?.y ?? 0) + o.dy,
      w: 28,
      h: 28,
    }));
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i] as Rect;
        const b = rects[j] as Rect;
        const overlap =
          Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) &&
          Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y);
        expect(overlap, `badges ${i + 1} and ${j + 1}`).toBe(false);
      }
  });

  it("the photo draws a leader line from each measured badge to its box", () => {
    // jsdom has no layout: give the photo and badges a size so placement runs.
    const rect = HTMLElement.prototype.getBoundingClientRect;
    const ow = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
    const oh = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
    HTMLElement.prototype.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        width: 400,
        height: 300,
        right: 400,
        bottom: 300,
      }) as DOMRect;
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
      configurable: true,
      get: () => 28,
    });
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get: () => 28,
    });
    try {
      const keys: Control[] = ["1", "2", "3"].map((d, i) => ({
        id: `digit_${d}`,
        label: d,
        kind: "keypad_digit",
        group: "keypad",
        function: d,
        pressMode: "press",
        holdSeconds: null,
        holdFunction: null,
        options: [],
        isIconOnly: false,
        confidence: 1,
        mergedOrUncertain: false,
        box: { x: 0.4 + i * 0.05, y: 0.5, w: 0.045, h: 0.06 },
      }));
      render(<PhotoBoxes url="x.jpg" alt="photo" controls={keys} />);
      expect(screen.getAllByTestId("leader")).toHaveLength(3);
    } finally {
      HTMLElement.prototype.getBoundingClientRect = rect;
      if (ow) Object.defineProperty(HTMLElement.prototype, "offsetWidth", ow);
      if (oh) Object.defineProperty(HTMLElement.prototype, "offsetHeight", oh);
    }
  });
});
