/**
 * Guided steps ("Pilot Light"): the pure geometry and words behind the one-step-at-a-time view.
 * Presentation only: it reads the answer's steps and the saved map and never changes either.
 * Ported to Kotlin (Guided.kt) and held to it by shared/panel-vectors/guided.json.
 */
import { goalMentions } from "./goal";
import { languageName, printedDiffers } from "./printed";
import { byId } from "./steps";
import type { Box, Control, PanelMap, Step } from "./types";
import { isStartControl, stepWords } from "./words";

/** The visible window of the photo, in fractions of the photo (x, y may be < 0 when letterboxed). */
export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The photo's size in source pixels and the stage's size in dp / CSS px. */
export interface Stage {
  imageW: number;
  imageH: number;
  stageW: number;
  stageH: number;
}

export interface FrameOpts {
  /** The target's share of the stage width: aim for the middle of [widthMin, widthMax]. */
  widthMin?: number;
  widthMax?: number;
  /** Never draw the target smaller than this on screen (dp / px). */
  minTarget?: number;
  /** Never enlarge the photo beyond this many screen units per source pixel (no mush). */
  maxUpscale?: number;
  /** Where the target's centre sits, as a share of the stage height (upper middle). */
  anchorY?: number;
  /** A tall target (a whole number pad) is kept within this share of the stage height. */
  maxHeight?: number;
}

const DEFAULTS: Required<FrameOpts> = {
  widthMin: 0.28,
  widthMax: 0.4,
  minTarget: 72,
  maxUpscale: 4,
  anchorY: 0.45,
  maxHeight: 0.5,
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** 4 decimals: the same on both platforms (Math.round is floor(x + 0.5) in JS and Java). */
const r4 = (v: number) => Math.round(v * 10000) / 10000;

/** The window for screen scale k (screen units per source pixel), centred on (cx, cy) source px. */
function place(k: number, cx: number, cy: number, anchorY: number, s: Stage): Frame {
  const vw = s.stageW / k;
  const vh = s.stageH / k;
  const x0 = vw >= s.imageW ? (s.imageW - vw) / 2 : clamp(cx - vw / 2, 0, s.imageW - vw);
  const y0 = vh >= s.imageH ? (s.imageH - vh) / 2 : clamp(cy - anchorY * vh, 0, s.imageH - vh);
  return { x: r4(x0 / s.imageW), y: r4(y0 / s.imageH), w: r4(vw / s.imageW), h: r4(vh / s.imageH) };
}

/**
 * The window that lights one control: centred across, 45% down, the control at 28–40% of the stage
 * width, never under 72 on screen, never over 4× the photo's pixels, and filling the stage when it
 * can. Clamped to the photo's edges.
 */
export function frameFor(target: Box, s: Stage, opts: FrameOpts = {}): Frame {
  const o = { ...DEFAULTS, ...opts };
  const tw = Math.max(target.w * s.imageW, 1);
  const th = Math.max(target.h * s.imageH, 1);
  let k = (((o.widthMin + o.widthMax) / 2) * s.stageW) / tw;
  k = Math.min(k, (o.maxHeight * s.stageH) / th);
  k = Math.max(k, o.minTarget / tw);
  k = Math.min(k, o.maxUpscale);
  const cover = Math.max(s.stageW / s.imageW, s.stageH / s.imageH);
  // Fill the stage when that keeps the target within its share (else letterbox: the stage is dark).
  if (
    cover <= o.maxUpscale &&
    cover * tw <= o.widthMax * s.stageW &&
    cover * th <= o.maxHeight * s.stageH
  )
    k = Math.max(k, cover);
  const cx = (target.x + target.w / 2) * s.imageW;
  const cy = (target.y + target.h / 2) * s.imageH;
  return place(k, cx, cy, o.anchorY, s);
}

/** The window that shows a whole region (the control strip, the whole photo), centred, letterboxed. */
export function regionFrame(region: Box, s: Stage, fill = 0.92, maxUpscale = 4): Frame {
  const rw = Math.max(region.w * s.imageW, 1);
  const rh = Math.max(region.h * s.imageH, 1);
  const k = Math.min((fill * s.stageW) / rw, (fill * s.stageH) / rh, maxUpscale);
  const cx = (region.x + region.w / 2) * s.imageW;
  const cy = (region.y + region.h / 2) * s.imageH;
  return place(k, cx, cy, 0.5, s);
}

/** The whole photo, fitted (the establishing frame). */
export const wholeFrame = (s: Stage): Frame => regionFrame({ x: 0, y: 0, w: 1, h: 1 }, s, 1);

/** The smallest box around all of these. */
export function unionBox(boxes: readonly Box[]): Box {
  if (!boxes.length) return { x: 0, y: 0, w: 1, h: 1 };
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: r4(x0), y: r4(y0), w: r4(x1 - x0), h: r4(y1 - y0) };
}

/** A box grown by `frac` of its own size on every side, kept inside the photo. */
export function padBox(b: Box, frac: number): Box {
  const x0 = clamp(b.x - b.w * frac, 0, 1);
  const y0 = clamp(b.y - b.h * frac, 0, 1);
  const x1 = clamp(b.x + b.w * (1 + frac), 0, 1);
  const y1 = clamp(b.y + b.h * (1 + frac), 0, 1);
  return { x: r4(x0), y: r4(y0), w: r4(x1 - x0), h: r4(y1 - y0) };
}

/** Buttons a person presses (status lights are not). */
const pressable = (map: PanelMap): Control[] => map.controls.filter((c) => !c.statusLight);

/** The control strip: every button, 12% larger (6% each side). Home and Ask crops use it too. */
export function stripBox(map: PanelMap): Box {
  return padBox(unionBox(pressable(map).map((c) => c.box)), 0.06);
}

/** A box in stage units for a frame: where to draw the ring and the spotlight cutout. */
export function toStage(b: Box, f: Frame, stageW: number, stageH: number): Box {
  return {
    x: r4(((b.x - f.x) / f.w) * stageW),
    y: r4(((b.y - f.y) / f.h) * stageH),
    w: r4((b.w / f.w) * stageW),
    h: r4((b.h / f.h) * stageH),
  };
}

const ORD = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"];
const ordinal = (n: number) => ORD[n - 1] ?? `${n}th`;
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/**
 * Where to look, in words a person uses: "Top row, second from left". Rows are controls whose
 * centres line up (within half a typical button height). Number-pad keys say "On the number pad".
 */
export function locationHint(map: PanelMap, controlId: string): string {
  const c = byId(map, controlId);
  if (!c) return "";
  if (c.kind === "keypad_digit") return "On the number pad";
  const all = pressable(map).filter((x) => x.kind !== "keypad_digit");
  if (!all.some((x) => x.id === c.id)) return "";
  const heights = all.map((x) => x.box.h).sort((a, b) => a - b);
  const tol = (heights[Math.floor(heights.length / 2)] ?? 0.05) / 2;
  const cy = (x: Control) => x.box.y + x.box.h / 2;
  const cx = (x: Control) => x.box.x + x.box.w / 2;
  const rows: Control[][] = [];
  for (const x of [...all].sort((a, b) => cy(a) - cy(b) || cx(a) - cx(b))) {
    const row = rows[rows.length - 1];
    const mean = row ? row.reduce((s, y) => s + cy(y), 0) / row.length : 0;
    if (row && Math.abs(cy(x) - mean) <= tol) row.push(x);
    else rows.push([x]);
  }
  const ri = rows.findIndex((r) => r.some((x) => x.id === c.id));
  const row = (rows[ri] ?? []).sort((a, b) => cx(a) - cx(b));
  const n = row.length;
  const i = row.findIndex((x) => x.id === c.id);
  const rowWord =
    rows.length < 2
      ? ""
      : ri === 0
        ? "top row"
        : ri === rows.length - 1
          ? "bottom row"
          : rows.length === 3
            ? "middle row"
            : `row ${ri + 1} from the top`;
  const posWord =
    n < 2
      ? ""
      : i === 0
        ? "far left"
        : i === n - 1
          ? "far right"
          : n % 2 === 1 && i === (n - 1) / 2
            ? "in the middle"
            : i < n / 2
              ? `${ordinal(i + 1)} from left`
              : `${ordinal(n - i)} from right`;
  return cap([rowWord, posWord].filter(Boolean).join(", "));
}

/** What the guided card shows for one step: the verb, the lit controls, and its words. */
export type Verb = "press" | "pressN" | "hold" | "untilLit" | "turn" | "slide" | "enter" | "type";
export interface StepView {
  verb: Verb;
  /** "Press", "Hold", "Turn", "Slide", "Enter", "Type". */
  verbWord: string;
  /** The step as shown ("Press 加热 (Heat)"), the same words as the list. */
  words: string;
  /** The step as read aloud ("Press Heat (the button marked with Chinese characters)"). */
  spoken: string;
  /** The controls lit, in order (a typed number lights each key in turn). */
  targetIds: string[];
  /** Index of the first answer step this view covers (several when digits are typed together). */
  first: number;
  count: number;
  /** Press N×: N. */
  times: number | null;
  holdSeconds: number | null;
  /** Press until: the light or value to watch for. */
  until: string | null;
  /** Press until: a control on the map that is that light, to ring dashed. */
  watchId: string | null;
  /** The keycap: printed text exactly as printed, its language tag, and the English meaning. */
  keycap: string;
  lang: string | null;
  meaning: string | null;
  /** Icon-only control: the icon, for an inline crop's alt text. */
  icon: string | null;
  /** "Top row, second from left". */
  hint: string;
}

const LANG_TAG: Readonly<Record<string, string>> = {
  Chinese: "zh",
  Japanese: "ja",
  Korean: "ko",
  German: "de",
  French: "fr",
  Spanish: "es",
  Italian: "it",
  Russian: "ru",
  Greek: "el",
  Thai: "th",
  Hindi: "hi",
  Arabic: "ar",
};

/** A language tag for the printed text ("Chinese" → "zh"), or null when unknown or English. */
export function langTag(c: Control | undefined): string | null {
  if (!c?.language || !printedDiffers(c)) return null;
  return LANG_TAG[languageName(c.language)] ?? null;
}

function verbOf(s: Step, c?: Control): [Verb, string] {
  // A dial is turned, never pressed.
  if (c?.kind === "dial" && (s.action === "press" || s.action === "press_until"))
    return ["turn", "Turn"];
  switch (s.action) {
    case "hold":
      return ["hold", "Hold"];
    case "press_until":
      return ["untilLit", "Press"];
    case "turn_to":
      return ["turn", "Turn"];
    case "slide":
      return ["slide", "Slide"];
    case "enter":
      return ["enter", "Enter"];
    default:
      return (s.times ?? 1) > 1 ? ["pressN", "Press"] : ["press", "Press"];
  }
}

const isDigitPress = (map: PanelMap, s: Step) =>
  s.action === "press" && (s.times ?? 1) === 1 && byId(map, s.controlId)?.kind === "keypad_digit";

/**
 * The answer's steps as guided cards. With `groupDigits`, a run of number keys ("1, 3, 0") is one
 * card, "Type 1 3 0", lighting each key in turn; otherwise one key per card (the default: a longer
 * set of simple steps). An "Enter …" step lights the whole number pad.
 */
export function guidedSteps(
  map: PanelMap,
  steps: readonly Step[],
  opts: { groupDigits?: boolean } = {},
): StepView[] {
  const out: StepView[] = [];
  const pad = pressable(map).filter((c) => c.kind === "keypad_digit");
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i] as Step;
    const c = byId(map, s.controlId);
    if (opts.groupDigits && isDigitPress(map, s)) {
      let j = i;
      while (j + 1 < steps.length && isDigitPress(map, steps[j + 1] as Step)) j++;
      if (j > i) {
        const run = steps.slice(i, j + 1);
        const keys = run.map((x) => byId(map, x.controlId)?.label.trim() ?? "");
        out.push({
          verb: "type",
          verbWord: "Type",
          words: `Type ${keys.join(" ")}`,
          spoken: `Type ${keys.join(", ")} on the number pad`,
          targetIds: run.map((x) => x.controlId),
          first: i,
          count: run.length,
          times: null,
          holdSeconds: null,
          until: null,
          watchId: null,
          keycap: keys.join(" "),
          lang: null,
          meaning: null,
          icon: null,
          hint: "On the number pad",
        });
        i = j;
        continue;
      }
    }
    const [verb, verbWord] = verbOf(s, c);
    const until = s.until ?? null;
    const watch =
      verb === "untilLit" && until && !/^\d/.test(until)
        ? map.controls.find(
            (x) => x.id !== s.controlId && x.statusLight && goalMentions(until, x.label),
          )
        : undefined;
    const printed = c ? printedDiffers(c) : null;
    const isPad = s.action === "enter";
    out.push({
      verb,
      verbWord,
      words: stepWords(map, s),
      spoken: stepWords(map, s, "speech"),
      targetIds: isPad && pad.length ? pad.map((k) => k.id) : [s.controlId],
      first: i,
      count: 1,
      times: verb === "pressN" ? (s.times ?? 1) : null,
      holdSeconds: verb === "hold" ? (s.seconds ?? c?.holdSeconds ?? null) : null,
      until,
      watchId: watch?.id ?? null,
      keycap: isPad ? "0–9" : (printed ?? c?.label ?? s.controlId),
      lang: isPad ? null : langTag(c),
      meaning: printed && c ? (c.meaning ?? c.label) : null,
      icon: c?.isIconOnly ? (c.icon ?? c.label) : null,
      hint: isPad ? "On the number pad" : locationHint(map, s.controlId),
    });
  }
  return out;
}

/** What read-aloud says on entering a card: position, the step, then where to look. */
export function stepUtterance(v: StepView, index: number, total: number): string {
  const said = withIconNames(v.spoken).replace(/[.\s]+$/, "");
  return `Step ${index + 1} of ${total}. ${said}.${v.hint ? ` ${v.hint}.` : ""}`;
}

/** A crop of one control for a keycap: its box grown 15% each side, kept in the photo. */
export const keycapBox = (b: Box): Box => padBox(b, 0.15);

// ---------- Step card words (round 2): one headline, one secondary line ----------

/** Plain words for a few icon names the reader gives in long form. */
const ICON_WORDS: Readonly<Record<string, string>> = { refrigerator: "Fridge" };

/** "[refrigerator icon]" → "Fridge"; "[speaker icon]" → "Speaker". */
export function iconName(token: string): string {
  const w = token
    .trim()
    .replace(/^\[|\]$/g, "")
    .replace(/\s+icon$/i, "")
    .trim();
  const plain = ICON_WORDS[w.toLowerCase()] ?? w;
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

/** Every "[x icon]" in a sentence, as the icon's plain name. */
export function withIconNames(s: string): string {
  return s.replace(/\[([^\]]+)\]/g, (m) => iconName(m));
}

/**
 * The card's one headline: the step without the meaning in brackets (the secondary line has it)
 * and icons named in plain words. "Press 加热 时间", "Hold Fridge for 3 seconds".
 */
export function stepTitle(v: StepView): string {
  let w = v.words;
  const at = v.meaning ? w.indexOf(`${v.keycap} (`) : -1;
  if (at >= 0) {
    const open = at + v.keycap.length;
    const close = w.indexOf(")", open);
    if (close > open) w = w.slice(0, open) + w.slice(close + 1);
  }
  return withIconNames(w);
}

/** Where to look, short: "Row 4 from the top, far left" → "row 4, far left". */
function shortHint(h: string): string {
  return h.replace(/\b([Rr])ow (\d+) from the top\b/, "$1ow $2");
}

/** The secondary line: meaning or icon name, then where. "Cook time · row 4, far left". */
export function stepDetail(map: PanelMap, v: StepView): string {
  const c = byId(map, v.targetIds[0] ?? "");
  const iconOnly = c ? /^\[[^\]]+\]$/.test(c.label.trim()) : false;
  const name = v.meaning
    ? v.meaning.charAt(0).toUpperCase() + v.meaning.slice(1)
    : iconOnly && c
      ? `${iconName(c.label)} button`
      : "";
  const where = shortHint(v.hint);
  if (!name) return where.charAt(0).toUpperCase() + where.slice(1);
  return where ? `${name} · ${where.charAt(0).toLowerCase()}${where.slice(1)}` : name;
}

/** True when the step presses a Start control (by its English name or meaning). */
export function pressesStart(map: PanelMap, v: StepView): boolean {
  return v.targetIds.some((id) => isStartControl(map, id));
}

/**
 * The one card that carries the safety line: the first step that presses Start ("Check the
 * display before pressing Start."), else the last step ("Check the display shows the change.").
 */
export function safetyIndex(map: PanelMap, views: readonly StepView[]): number {
  const i = views.findIndex((v) => pressesStart(map, v));
  return i >= 0 ? i : views.length - 1;
}
