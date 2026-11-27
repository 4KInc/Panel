import { t } from "./strings";
import type { Box, Control } from "@panel/core";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { leaderLine, placeBadges, type Leader, type Offset, type Rect } from "./badges";
import { tidyBoxes } from "./tidy";

export interface PhotoBoxesProps {
  readonly url: string;
  readonly alt: string;
  readonly controls: readonly Control[];
  /** Ids to emphasise; ids that aren't in `controls` are never drawn. Omit to number every box. */
  readonly highlight?: readonly string[];
  /** Badge text per id (step numbers, e.g. "1, 3"); default: the control's list position. */
  readonly numbers?: Readonly<Record<string, string>>;
  /** A spot the person picked (0–1), drawn as a marker. */
  readonly spot?: { x: number; y: number } | null;
  /** Tap (or Enter / arrow keys on the focused photo) to pick a spot. */
  readonly onPick?: (spot: { x: number; y: number }) => void;
  /** What a screen reader hears for the pickable photo (default: the Quick check wording). */
  readonly pickLabel?: string;
  /** Guided step: zoom and pan the photo to this control (an instant cut with reduced motion). */
  readonly focus?: string | undefined;
}

/** How far a guided step zooms in, and where the photo sits (percent of the frame), clamped so
 *  the photo always fills the frame. */
export function focusFrame(box: Box): { scale: number; left: number; top: number } {
  const scale = Math.max(1.5, Math.min(3.2, 0.3 / Math.max(box.w, 0.01)));
  const clamp = (v: number) => Math.max((1 - scale) * 100, Math.min(0, v));
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return { scale, left: clamp((0.5 - cx * scale) * 100), top: clamp((0.5 - cy * scale) * 100) };
}

const pct = (n: number) => `${(Math.max(0, Math.min(1, n)) * 100).toFixed(2)}%`;
const style = (b: Box) => ({ left: pct(b.x), top: pct(b.y), width: pct(b.w), height: pct(b.h) });

/** The saved photo with numbered, thick-outlined boxes. Numbers follow the list order. */
export function PhotoBoxes({
  url,
  alt,
  controls,
  highlight,
  numbers,
  spot,
  onPick,
  pickLabel,
  focus,
}: PhotoBoxesProps) {
  const known = new Set(controls.map((c) => c.id));
  const shown = highlight
    ? highlight
        .filter((id) => known.has(id))
        .map((id) => controls.find((c) => c.id === id) as Control)
    : controls;
  const dim = Boolean(highlight);
  // Without a highlight this is the Scan reveal / Quick check: tidy outlines, landing in turn.
  const drawn = dim ? null : tidyBoxes(controls);
  const [ratio, setRatio] = useState(0);
  const focused = focus ? shown.find((c) => c.id === focus) : undefined;
  const frame = focused && ratio ? focusFrame(focused.box) : null;
  // Badges start above each box (CSS); once the photo and badges are measured, they move so no
  // badge sits on another one, on the photo's edge, or (where avoidable) on another outlined key.
  const root = useRef<HTMLDivElement>(null);
  const [offsets, setOffsets] = useState<Record<string, Offset & { line: Leader }>>({});
  const layoutKey = shown.map((c) => `${c.id}:${numbers?.[c.id] ?? ""}`).join("|");
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const place = () => {
      const r = el.getBoundingClientRect();
      const badges = [...el.querySelectorAll<HTMLElement>(".box__num")];
      if (!r.width || !r.height || badges.length !== shown.length) return;
      const sizes = badges.map((b) => ({ w: b.offsetWidth, h: b.offsetHeight }));
      if (sizes.some((z) => !z.w || !z.h)) return;
      const rects = shown.map((c) => {
        const b = drawn?.[c.id] ?? c.box;
        return { x: b.x * r.width, y: b.y * r.height, w: b.w * r.width, h: b.h * r.height };
      });
      const out = placeBadges(rects, sizes, { w: r.width, h: r.height });
      setOffsets(
        Object.fromEntries(
          shown.map((c, n) => {
            const at = out[n] as Offset;
            const line = leaderLine(rects[n] as Rect, at, sizes[n] as { w: number; h: number });
            return [c.id, { ...at, line }];
          }),
        ),
      );
    };
    place();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [layoutKey, url, Boolean(frame)]);
  const pick = (e: MouseEvent & { currentTarget: HTMLDivElement }) => {
    if (!onPick) return;
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width || !r.height) return;
    onPick({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  };
  const key = (e: KeyboardEvent) => {
    if (!onPick) return;
    const at = spot ?? { x: 0.5, y: 0.5 };
    const step = 0.03;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
      Enter: [0, 0],
      " ": [0, 0],
    };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    onPick({ x: Math.max(0, Math.min(1, at.x + m[0])), y: Math.max(0, Math.min(1, at.y + m[1])) });
  };
  return (
    <div
      class={`photo${dim ? " photo--press" : " photo--found"}${onPick ? " photo--pick" : ""}${frame ? " photo--focus" : ""}`}
      style={frame ? { aspectRatio: String(ratio) } : undefined}
      onClick={pick}
      onKeyDown={key}
      {...(onPick
        ? {
            tabIndex: 0,
            role: "application",
            "aria-label": pickLabel ?? t("add.photo"),
          }
        : {})}
    >
      <div
        ref={root}
        class="photo__plate"
        style={
          frame
            ? { width: `${frame.scale * 100}%`, left: `${frame.left}%`, top: `${frame.top}%` }
            : undefined
        }
      >
        {url ? (
          <img
            src={url}
            alt={alt}
            onLoad={(e) => {
              const im = e.currentTarget;
              if (im.naturalWidth && im.naturalHeight) setRatio(im.naturalWidth / im.naturalHeight);
            }}
          />
        ) : (
          <div class="photo__placeholder">{alt}</div>
        )}
        {shown.map((c, order) => {
          const n = numbers?.[c.id] ?? String(controls.indexOf(c) + 1);
          // The number sits outside the box (above it, or below when the box is at the top edge).
          const below = c.box.y < 0.06;
          const at = offsets[c.id];
          // A group outline (the whole number pad for "Enter …") is dashed: any of these keys.
          const group = c.id.startsWith("_");
          return (
            <div
              key={c.id}
              class={`box${group ? " box--group" : ""}${focused?.id === c.id ? " box--now" : ""}`}
              style={{ ...style(drawn?.[c.id] ?? c.box), "--i": String(order) }}
              data-testid={`box-${c.id}`}
              aria-hidden="true"
            >
              {at ? <Line line={at.line} /> : null}
              {/* One badge per step: a step's second control is ringed without a number. */}
              {n === "" ? null : (
                <span
                  class={`box__num${below ? " box__num--below" : ""}`}
                  style={
                    at
                      ? { left: `${at.dx}px`, top: `${at.dy}px`, bottom: "auto", transform: "none" }
                      : undefined
                  }
                >
                  {n}
                </span>
              )}
            </div>
          );
        })}
        {spot ? (
          <div
            class="spot"
            style={{ left: pct(spot.x), top: pct(spot.y) }}
            data-testid="spot"
            aria-hidden="true"
          />
        ) : null}
      </div>
    </div>
  );
}

/** A thin leader line (badge → box edge), drawn under the badge. Positions are box-relative px. */
function Line({ line }: { line: Leader }) {
  const len = Math.hypot(line.x2 - line.x1, line.y2 - line.y1);
  if (len < 1) return null;
  const angle = Math.atan2(line.y2 - line.y1, line.x2 - line.x1);
  return (
    <span
      class="box__line"
      data-testid="leader"
      style={{
        left: `${line.x1}px`,
        top: `${line.y1}px`,
        width: `${len}px`,
        transform: `rotate(${angle}rad)`,
      }}
    />
  );
}
