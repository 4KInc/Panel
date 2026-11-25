import type { Control, PanelMap } from "../src";

export function firstStep<T>(steps: readonly T[]): T {
  const s = steps[0];
  if (s === undefined) throw new Error("expected at least one step");
  return s;
}

// ---------- synthetic maps (no holdout photos) ----------
export const box = { x: 0, y: 0, w: 0.1, h: 0.1 };
export function ctl(id: string, label: string, extra: Partial<Control> = {}): Control {
  return {
    id,
    label,
    kind: "button",
    group: "other",
    function: label.toLowerCase(),
    box,
    pressMode: "press",
    holdSeconds: null,
    holdFunction: null,
    options: [],
    isIconOnly: false,
    confidence: 0.9,
    mergedOrUncertain: false,
    ...extra,
  };
}
export function map(controls: Control[], extra: Partial<PanelMap> = {}): PanelMap {
  return {
    appliance: "test appliance",
    display: { currentValue: null, unit: null },
    controls,
    recipes: [],
    ...extra,
  };
}
