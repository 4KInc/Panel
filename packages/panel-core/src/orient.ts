/**
 * Rotated or sideways photos (2a): the Scan says which edge of the photo the tops of the printed
 * letters point to (`textTop`), which gives how far the photo must turn (`upright`, clockwise). The app turns the photo upright and moves every box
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

/**
 * The turn that makes the text upright, from the edge the tops of the letters point to (asked
 * instead of degrees: models mix up clockwise and counter-clockwise). Letters topped toward the
 * right edge: turn 270° clockwise (90° back); toward the left: 90°; toward the bottom: 180°.
 */
export function uprightFromTextTop(edge: unknown): Upright {
  const e = typeof edge === "string" ? edge.trim().toLowerCase() : "";
  return e === "right" ? 270 : e === "left" ? 90 : e === "bottom" ? 180 : 0;
}

/**
 * Sideways photos: the Scan reliably says a photo is sideways but not always which way (90 vs 270),
 * so the app sends two small copies, turned 90° (A) and 270° (B), and asks which one reads normally.
 */
export const UPRIGHT_PICK_PROMPT =
  "Two copies of the same photo of an appliance control panel, turned different ways. In which one does the printed text on the panel read normally, left to right, with the letters the right way up? Answer A or B.";
export const UPRIGHT_PICK_SCHEMA = {
  type: "object",
  properties: { upright: { type: "string", enum: ["A", "B"] } },
  required: ["upright"],
} as const;
/** The longest side of each copy sent to the pick. */
export const UPRIGHT_PICK_SIZE = 768;

/** The pick's answer (JSON text) → the turn: A = 90, B = 270; null if unreadable. */
export function pickedTurn(text: unknown): 90 | 270 | null {
  try {
    const v = (
      JSON.parse(String(text).replace(/^```(?:json)?\s*|\s*```$/g, "")) as { upright?: unknown }
    ).upright;
    return v === "A" ? 90 : v === "B" ? 270 : null;
  } catch {
    return null;
  }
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
