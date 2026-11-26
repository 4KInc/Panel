import type { Box, Control } from "@panel/core";

/**
 * Display only (the Scan reveal and the Quick check): controls in one group are drawn the same
 * size, centred on their own spot, and shrunk together until no two outlines overlap. The saved
 * map is never changed, and a guided step always rings the control's own box.
 */
export function tidyBoxes(controls: readonly Control[], gap = 0.006): Record<string, Box> {
  const out: Record<string, Box> = {};
  const groups = new Map<string, Control[]>();
  for (const c of controls) {
    const key = c.group || c.id;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  const median = (xs: number[]) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
  for (const g of groups.values()) {
    if (g.length < 2) {
      for (const c of g) out[c.id] = c.box;
      continue;
    }
    const w0 = median(g.map((c) => c.box.w));
    const h0 = median(g.map((c) => c.box.h));
    const at = (c: Control, f: number): Box => {
      const w = w0 * f;
      const h = h0 * f;
      return { x: c.box.x + c.box.w / 2 - w / 2, y: c.box.y + c.box.h / 2 - h / 2, w, h };
    };
    const hit = (a: Box, b: Box) =>
      a.x < b.x + b.w + gap &&
      b.x < a.x + a.w + gap &&
      a.y < b.y + b.h + gap &&
      b.y < a.y + a.h + gap;
    let f = 1;
    const overlaps = () => g.some((a, i) => g.some((b, j) => j > i && hit(at(a, f), at(b, f))));
    while (f > 0.4 && overlaps()) f *= 0.95;
    for (const c of g) out[c.id] = at(c, f);
  }
  return out;
}
