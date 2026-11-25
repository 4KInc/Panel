/**
 * Where each step-number badge goes, so badges never sit on each other on a crowded keypad.
 * Pure: pixel boxes in, badge offsets (relative to each box's top-left) out. PhotoBoxes measures
 * the photo and the badges, then applies these offsets.
 */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
export interface Offset {
  readonly dx: number;
  readonly dy: number;
}

const overlap = (a: Rect, b: Rect): number => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
};

/** Candidate spots around a box, in order of preference: above, below, right, left, corners. */
function candidates(box: Rect, b: { w: number; h: number }, gap: number): Offset[] {
  const cx = (box.w - b.w) / 2;
  const cy = (box.h - b.h) / 2;
  const above = -b.h - gap;
  const below = box.h + gap;
  return [
    { dx: cx, dy: above },
    { dx: cx, dy: below },
    { dx: box.w + gap, dy: cy },
    { dx: -b.w - gap, dy: cy },
    { dx: -b.w / 2, dy: above },
    { dx: box.w - b.w / 2, dy: above },
    { dx: -b.w / 2, dy: below },
    { dx: box.w - b.w / 2, dy: below },
  ];
}

/**
 * Greedy placement in step order: each badge takes the first candidate spot with the least
 * overlap with badges already placed (worst), the photo's edge, and other outlined boxes.
 */
export function placeBadges(
  boxes: readonly Rect[],
  sizes: readonly { w: number; h: number }[],
  bounds: { w: number; h: number },
  gap = 4,
): Offset[] {
  const placed: Rect[] = [];
  return boxes.map((box, i) => {
    const size = sizes[i] ?? { w: 28, h: 28 };
    let best: Offset | null = null;
    let bestCost = Infinity;
    for (const c of candidates(box, size, gap)) {
      const r: Rect = { x: box.x + c.dx, y: box.y + c.dy, w: size.w, h: size.h };
      const inside = overlap(r, { x: 0, y: 0, w: bounds.w, h: bounds.h });
      const outside = size.w * size.h - inside;
      const onBadges = placed.reduce((n, p) => n + overlap(r, p), 0);
      const onBoxes = boxes.reduce((n, b, j) => (j === i ? n : n + overlap(r, b)), 0);
      const cost = onBadges * 1000 + outside * 100 + onBoxes * 10;
      if (cost < bestCost) {
        bestCost = cost;
        best = c;
      }
      if (cost === 0) break;
    }
    const chosen = best ?? { dx: 0, dy: -size.h - gap };
    placed.push({ x: box.x + chosen.dx, y: box.y + chosen.dy, w: size.w, h: size.h });
    return chosen;
  });
}
