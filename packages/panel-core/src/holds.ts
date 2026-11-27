/**
 * Two-button holds (2c): "hold Spin and Ready in together for 3 seconds" (a key symbol and "3 sec."
 * printed across both buttons). The Scan marks each button with the other (`holdWith`); a goal that
 * asks for the hold's job gets one step holding both, decided in code (no model call).
 */
import { goalWantsHold } from "./goal";
import { byId } from "./steps";
import type { Control, PanelMap, Step } from "./types";

/** The pairs on this panel, each once, in map order. */
export function holdPairs(map: PanelMap): [Control, Control][] {
  const out: [Control, Control][] = [];
  const seen = new Set<string>();
  for (const c of map.controls) {
    const o = c.holdWith ? byId(map, c.holdWith) : undefined;
    if (!o || o.id === c.id || seen.has(c.id) || seen.has(o.id)) continue;
    seen.add(c.id).add(o.id);
    out.push([c, o]);
  }
  return out;
}

/** The one two-button hold the goal asks for ("lock the controls" → the child-lock pair), or null. */
export function pairHold(map: PanelMap, goal: string): Step | null {
  const hits = holdPairs(map).filter(([a, b]) => goalWantsHold(goal, a) || goalWantsHold(goal, b));
  if (hits.length !== 1) return null;
  const [a, b] = hits[0] as [Control, Control];
  const seconds = a.holdSeconds ?? b.holdSeconds ?? null;
  return { controlId: a.id, action: "hold", withId: b.id, seconds };
}

/** A hold step on one button of a pair holds both: never half a two-button hold. */
export function withPairs(map: PanelMap, steps: readonly Step[]): Step[] {
  const out: Step[] = [];
  for (const s of steps) {
    const c = byId(map, s.controlId);
    const other = c?.holdWith ? byId(map, c.holdWith) : undefined;
    if (s.action === "hold" && other && !s.withId) {
      // The partner as its own step right before or after is the same hold.
      const prev = out[out.length - 1];
      if (prev?.controlId === other.id) out.pop();
      out.push({ ...s, withId: other.id, seconds: s.seconds ?? c?.holdSeconds ?? null });
      continue;
    }
    const last = out[out.length - 1];
    if (last?.withId === s.controlId && (s.action === "hold" || s.action === "press")) continue;
    out.push(s);
  }
  return out;
}

/** Scan output: keep only pairs that point at another control, and mark both sides. */
export function linkHoldPairs(controls: Control[]): Control[] {
  const ids = new Map(controls.map((c) => [c.id, c]));
  const out = controls.map((c) => {
    if (!c.holdWith || c.holdWith === c.id || !ids.has(c.holdWith)) {
      const { holdWith: _drop, ...rest } = c;
      void _drop;
      return rest as Control;
    }
    return c;
  });
  return out.map((c) => {
    if (c.holdWith) return c;
    const from = out.find((o) => o.holdWith === c.id);
    if (!from) return c;
    return {
      ...c,
      holdWith: from.id,
      holdSeconds: c.holdSeconds ?? from.holdSeconds,
      holdFunction: c.holdFunction ?? from.holdFunction,
    };
  });
}
