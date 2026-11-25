import type { Box, Control } from "@panel/core";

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
}: PhotoBoxesProps) {
  const known = new Set(controls.map((c) => c.id));
  const shown = highlight
    ? highlight
        .filter((id) => known.has(id))
        .map((id) => controls.find((c) => c.id === id) as Control)
    : controls;
  const dim = Boolean(highlight);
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
      class={`photo${dim ? " photo--dim" : ""}${onPick ? " photo--pick" : ""}`}
      onClick={pick}
      onKeyDown={key}
      {...(onPick
        ? {
            tabIndex: 0,
            role: "application",
            "aria-label": "Photo. Tap the button's spot, or use the arrow keys to move the marker.",
          }
        : {})}
    >
      {url ? <img src={url} alt={alt} /> : <div class="photo__placeholder">{alt}</div>}
      {shown.map((c) => {
        const n = numbers?.[c.id] ?? String(controls.indexOf(c) + 1);
        // The number sits outside the box (above it, or below when the box is at the top edge).
        const below = c.box.y < 0.06;
        return (
          <div
            key={c.id}
            class="box"
            style={style(c.box)}
            data-testid={`box-${c.id}`}
            aria-hidden="true"
          >
            <span class={`box__num${below ? " box__num--below" : ""}`}>{n}</span>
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
  );
}
