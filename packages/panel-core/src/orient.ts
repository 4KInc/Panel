/**
 * Rotated or sideways photos (2a): the Scan says how far the photo must turn for its printed text to
 * read normally (`upright`, degrees clockwise). The app turns the photo upright and moves every box
 * with it, before the second look and before anything is saved, so the person always sees the panel
 * upright and the highlights stay on their buttons.
 */
import type { Box, PanelMap } from "./types";

export type Upright = 0 | 90 | 180 | 270;

/** The Scan's answer as one of 0/90/180/270 (anything else: 0, leave the photo as it is). */
export function uprightOf(v: unknown): Upright {
  const n = typeof v === "number" ? (((Math.round(v / 90) * 90) % 360) + 360) % 360 : 0;
  return n === 90 || n === 180 || n === 270 ? n : 0;
}

const r4 = (n: number) => Math.round(n * 1e4) / 1e4;

/** A box (0–1 of the photo) after the photo turns `deg` clockwise. */
export function rotateBox(b: Box, deg: Upright): Box {
  const out =
    deg === 90
      ? { x: 1 - (b.y + b.h), y: b.x, w: b.h, h: b.w }
      : deg === 180
        ? { x: 1 - (b.x + b.w), y: 1 - (b.y + b.h), w: b.w, h: b.h }
        : deg === 270
          ? { x: b.y, y: 1 - (b.x + b.w), w: b.h, h: b.w }
          : b;
  return { x: r4(out.x), y: r4(out.y), w: r4(out.w), h: r4(out.h) };
}

/** The map after the photo turns `deg` clockwise: every box moved, nothing else changed. */
export function rotateMap(map: PanelMap, deg: Upright): PanelMap {
  const { upright: _drop, ...rest } = map;
  void _drop;
  if (!deg) return rest;
  return { ...rest, controls: map.controls.map((c) => ({ ...c, box: rotateBox(c.box, deg) })) };
}

/** The photo's size after turning `deg` clockwise. */
export const rotatedSize = (w: number, h: number, deg: Upright) =>
  deg === 90 || deg === 270 ? { width: h, height: w } : { width: w, height: h };
