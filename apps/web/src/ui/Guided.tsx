/**
 * Guided steps ("Pilot Light"), the default answer screen: the person's own photo framed on one
 * control and its neighbours, everything else dimmed, one amber ring, a small inset of the whole
 * panel, one headline and one secondary line. On a phone it fills the screen with Back / Next
 * pinned. Presentation only: it reads the answer's steps and the saved map.
 */
import { Rich } from "./Rich";
import { tl } from "./strings";
import {
  frameFor,
  guidedSteps,
  regionFrame,
  safetyIndex,
  stepDetail,
  stepTitle,
  stepUtterance,
  stripBox,
  unionBox,
  wholeFrame,
  type Box,
  type Frame,
  type PanelMap,
  type Step,
  type StepView,
  type Lang,
  type Voice,
} from "@panel/core";
import type { ComponentChildren, Ref } from "preact";
import { useEffect, useId, useMemo, useRef, useState } from "preact/hooks";
import { useImageSize } from "./crop";
import { Icon } from "./icons";
import { useLocalVoice } from "./ReadAloud";
import { reducedMotion, speak, stopSpeaking } from "./settings";

const PAD = 10; // spotlight padding around the control (px on screen)
const FEATHER = 12;
const HOP_MS = 700;
/** At most this many screen (device) pixels per photo pixel (spotlight.maxSourceScale). */
const MAX_SOURCE_SCALE = 2.5;

/** The controls a card lights, as boxes (an Enter step: the number pad as one box). */
function boxesOf(map: PanelMap, v: StepView): Box[] {
  return v.targetIds
    .map((id) => map.controls.find((c) => c.id === id)?.box)
    .filter(Boolean) as Box[];
}

/** One short vibration where supported. */
function tick(ms = 10) {
  try {
    globalThis.navigator?.vibrate?.(ms);
  } catch {
    // no haptics
  }
}

/** Keep the screen on while guiding (the person is at the appliance, hands busy). */
function useWakeLock() {
  useEffect(() => {
    let lock: { release(): Promise<void> } | null = null;
    let gone = false;
    const nav = globalThis.navigator as Navigator & {
      wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> };
    };
    void nav?.wakeLock
      ?.request("screen")
      .then((l) => {
        if (gone) void l.release();
        else lock = l;
      })
      .catch(() => undefined);
    return () => {
      gone = true;
      void lock?.release().catch(() => undefined);
    };
  }, []);
}

/** The stage's size in CSS px (a phone-shaped default until measured). */
function useSize(ref: { current: HTMLElement | null }) {
  const [size, setSize] = useState({ w: 412, h: 400 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setSize({ w: r.width, h: r.height });
    };
    measure();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  return size;
}

/** The photo's pixels, once loaded (null where canvas isn't available, e.g. tests). */
function usePixels(url: string): HTMLCanvasElement | null {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (!url || typeof Image === "undefined" || typeof document === "undefined") return;
    const im = new Image();
    im.onload = () => {
      const c = document.createElement("canvas");
      c.width = im.naturalWidth;
      c.height = im.naturalHeight;
      const g = c.getContext?.("2d", { willReadFrequently: true });
      if (!g || !c.width) return;
      g.drawImage(im, 0, 0);
      setCanvas(c);
    };
    im.src = url;
    return () => {
      im.onload = null;
    };
  }, [url]);
  return canvas;
}

interface Ring {
  box: Box;
  round: boolean;
}

/**
 * Ring fit for an icon-only key whose map box is much bigger than the icon: the bounding box of
 * the pixels that stand out from the box's own background, else a circle centred on the box.
 * Display only; the map is unchanged.
 */
function ringFor(px: HTMLCanvasElement | null, box: Box, iconOnly: boolean): Ring {
  if (!iconOnly || !px) return { box, round: false };
  const W = px.width;
  const H = px.height;
  const x0 = Math.max(0, Math.min(W - 1, Math.floor(box.x * W)));
  const y0 = Math.max(0, Math.min(H - 1, Math.floor(box.y * H)));
  const w = Math.max(1, Math.min(W - x0, Math.round(box.w * W)));
  const h = Math.max(1, Math.min(H - y0, Math.round(box.h * H)));
  const circle = (): Ring => {
    const side = Math.min(box.w * W, box.h * H);
    const cw = side / W;
    const ch = side / H;
    return {
      box: { x: box.x + (box.w - cw) / 2, y: box.y + (box.h - ch) / 2, w: cw, h: ch },
      round: true,
    };
  };
  let data: Uint8ClampedArray;
  try {
    data = (px.getContext("2d") as CanvasRenderingContext2D).getImageData(x0, y0, w, h).data;
  } catch {
    return circle();
  }
  const lum = new Array<number>(w * h);
  for (let k = 0; k < w * h; k++)
    lum[k] =
      ((data[k * 4] ?? 0) * 299 + (data[k * 4 + 1] ?? 0) * 587 + (data[k * 4 + 2] ?? 0) * 114) /
      1000;
  const median = [...lum].sort((a, b) => a - b)[Math.floor(lum.length / 2)] ?? 0;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  let n = 0;
  for (let yy = 0; yy < h; yy++)
    for (let xx = 0; xx < w; xx++)
      if (Math.abs((lum[yy * w + xx] ?? 0) - median) > 48) {
        n++;
        minX = Math.min(minX, xx);
        maxX = Math.max(maxX, xx);
        minY = Math.min(minY, yy);
        maxY = Math.max(maxY, yy);
      }
  if (n < 12 || maxX < minX) return circle();
  const fit = {
    x: (x0 + minX) / W,
    y: (y0 + minY) / H,
    w: (maxX - minX + 1) / W,
    h: (maxY - minY + 1) / H,
  };
  return fit.w * fit.h < 0.6 * box.w * box.h ? { box: fit, round: false } : { box, round: false };
}

export interface GuidedProps {
  map: PanelMap;
  url: string;
  steps: Step[];
  /** The goal in the person's own words, as the header ("To heat for 1:30", or a chip's words). */
  goal: string;
  /** Type a number on one card ("Type 1 3 0") instead of one key per card. */
  groupDigits?: boolean;
  /** Focused when the answer arrives. */
  heading: Ref<HTMLElement>;
  /** Questions asked back (a dial position), shown above the card. */
  asks?: ComponentChildren;
  /** The safety note, shown on the step that presses Start (else the last step). */
  safety: string;
  /** The fallback label and the hybrid chip, at the end of the card. */
  footer?: ComponentChildren;
  /** The answer language, and its on-device meanings (English when absent). */
  lang?: Lang;
  voice?: Voice;
  onShowAll: () => void;
}

export function Guided({
  map,
  url,
  steps,
  goal,
  groupDigits,
  heading,
  asks,
  safety,
  footer,
  onShowAll,
  lang = "en",
  voice: answerVoice,
}: GuidedProps) {
  const words = answerVoice ?? lang;
  const views = guidedSteps(map, steps, { groupDigits: Boolean(groupDigits), lang: words });
  // No local voice in the answer language: say so, and offer English (the English steps).
  const inLang = useLocalVoice(lang);
  const inEnglish = useLocalVoice("en");
  const readLang: Lang = inLang ? lang : "en";
  const english =
    lang === "en" || inLang
      ? views
      : guidedSteps(map, steps, { groupDigits: Boolean(groupDigits) });
  const [i, setI] = useState(0);
  const [replay, setReplay] = useState(0);
  const [hop, setHop] = useState(0);
  const [establish, setEstablish] = useState<"whole" | "strip" | null>(null);
  const [reading, setReading] = useState(false);
  const voice = inLang || inEnglish;
  const reduced = reducedMotion();
  const stage = useRef<HTMLDivElement>(null);
  const size = useSize(stage);
  const img = useImageSize(url);
  const pixels = usePixels(url);
  const id = useId();
  useWakeLock();
  const n = views.length;
  const v = views[Math.min(i, n - 1)] as StepView;
  const safeAt = safetyIndex(map, views);

  // A whole-appliance photo: show the whole thing, then the control strip, then the key (once).
  useEffect(() => {
    if (reduced || !img.known) return;
    const strip = stripBox(map);
    if (strip.w * strip.h > 0.35) return;
    setEstablish("whole");
    const a = setTimeout(() => setEstablish("strip"), 650);
    const b = setTimeout(() => setEstablish(null), 1350);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [img.known]);

  // A typed number lights each key in turn.
  useEffect(() => {
    setHop(0);
    if (v.verb !== "type" || reduced) return;
    const t = setInterval(() => {
      setHop((h) => (h + 1) % v.targetIds.length);
      tick();
    }, HOP_MS);
    return () => clearInterval(t);
  }, [i, v.verb]);

  useEffect(() => {
    if (reading)
      speak(
        readLang === lang
          ? stepUtterance(v, i, n, lang)
          : stepUtterance(english[Math.min(i, n - 1)] as StepView, i, n),
        readLang,
      );
  }, [i, reading]);
  useEffect(() => () => stopSpeaking(), []);

  const go = (to: number) => {
    if (to < 0 || to >= n || to === i) return;
    setI(to);
    tick();
  };

  // Keyboard: ← / → step, Space replays the zoom, R reads aloud, Escape shows all steps.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "ArrowRight") go(i + 1);
      else if (e.key === "ArrowLeft") go(i - 1);
      else if (e.key === " " && t?.tagName !== "BUTTON" && t?.tagName !== "SUMMARY")
        setReplay((r) => r + 1);
      else if (e.key.toLowerCase() === "r" && voice) setReading((on) => !on);
      else if (e.key === "Escape") onShowAll();
      else return;
      e.preventDefault();
    };
    globalThis.addEventListener?.("keydown", onKey);
    return () => globalThis.removeEventListener?.("keydown", onKey);
  }, [i, n, voice]);

  const stageIs = { imageW: img.w, imageH: img.h, stageW: size.w, stageH: size.h };
  // Never more than 2.5 device pixels per photo pixel: a tiny key zooms less.
  const dpr = globalThis.devicePixelRatio || 1;
  const opts = { maxUpscale: MAX_SOURCE_SCALE / dpr, widthMin: 0.25, widthMax: 0.35 };
  const boxes = boxesOf(map, v);
  const control = map.controls.find((c) => c.id === v.targetIds[0]);
  const iconOnly = Boolean(control && /^\[[^\]]+\]$/.test(control.label.trim()));
  const single = boxes[0];
  const fitted = useMemo(
    () => (single && boxes.length === 1 ? ringFor(pixels, single, iconOnly) : null),
    [pixels, single, iconOnly, boxes.length],
  );
  const lit: Ring | null =
    v.verb === "type"
      ? { box: (boxes[hop] ?? boxes[0]) as Box, round: false }
      : boxes.length > 1
        ? { box: unionBox(boxes), round: false }
        : fitted;
  const aim = boxes.length > 1 ? unionBox(boxes) : lit?.box;
  const frame: Frame =
    establish === "whole"
      ? wholeFrame(stageIs)
      : establish === "strip"
        ? regionFrame(stripBox(map), stageIs, 0.92, opts.maxUpscale)
        : aim
          ? frameFor(aim, stageIs, opts)
          : wholeFrame(stageIs);
  // Screen px per photo px at this frame: rings and padding stay the same size on screen.
  const k = size.w / (frame.w * img.w);
  const watch = v.watchId ? map.controls.find((c) => c.id === v.watchId) : undefined;
  const title = stepTitle(v);
  const detail = stepDetail(map, v, words);
  const name = detail.split(" · ")[0] || title;

  // Swipe on the photo: left = Next, right = Back.
  const down = useRef<number | null>(null);
  const ring = (b: Box, round = false) => {
    const p = PAD / k;
    const h = b.h * img.h + 2 * p;
    const w = b.w * img.w + 2 * p;
    return {
      x: b.x * img.w - p,
      y: b.y * img.h - p,
      width: w,
      height: h,
      rx: round ? Math.min(w, h) / 2 : Math.min(14 / k, h / 2),
    };
  };
  const cut = lit && !establish ? ring(lit.box, lit.round) : null;
  const last = i === n - 1;
  const strip = stripBox(map);
  const dot = aim ? { x: (aim.x + aim.w / 2) * img.w, y: (aim.y + aim.h / 2) * img.h } : null;

  return (
    <section class="guided" aria-label={tl(lang, "guided.label")}>
      <div class="guided__top">
        <div class="guided__head">
          <p class="guided__goal">{goal}</p>
          <p class="guided__count" ref={heading as never} tabIndex={-1}>
            {tl(lang, "guided.count", { i: i + 1, n })}
          </p>
        </div>
        {voice ? (
          <button
            type="button"
            class="icon-button"
            aria-label={inLang ? tl(lang, "guided.read") : tl(lang, "read.english")}
            aria-pressed={reading}
            onClick={() => {
              const on = !reading;
              setReading(on);
              if (!on) stopSpeaking();
            }}
          >
            <Icon name="speaker" />
          </button>
        ) : null}
        <button
          type="button"
          class="icon-button"
          aria-label={tl(lang, "result.showAll")}
          onClick={onShowAll}
        >
          <Icon name="list" />
        </button>
        <span class="segments" aria-hidden="true">
          {views.map((_, m) => (
            <i key={m} class={m < i ? "done" : m === i ? "now" : ""} />
          ))}
        </span>
      </div>
      <div
        ref={stage}
        class={`stage${reduced ? " stage--still" : ""}${establish ? " stage--establish" : ""}`}
        onPointerDown={(e) => {
          down.current = e.clientX;
        }}
        onPointerUp={(e) => {
          const from = down.current;
          down.current = null;
          if (from === null) return;
          const dx = e.clientX - from;
          if (Math.abs(dx) > 60) go(dx < 0 ? i + 1 : i - 1);
        }}
      >
        <div
          class="stage__plate"
          style={{
            aspectRatio: `${img.w} / ${img.h}`,
            transform: `translate(${((-frame.x / frame.w) * 100).toFixed(3)}%, ${((-frame.y / frame.w) * 100).toFixed(3)}%) scale(${(1 / frame.w).toFixed(4)})`,
          }}
        >
          {url ? <img src={url} alt={tl(lang, "guided.photoAlt", { name })} /> : null}
          <svg
            class="spotlight"
            viewBox={`0 0 ${img.w} ${img.h}`}
            preserveAspectRatio="none"
            aria-hidden="true"
            focusable="false"
          >
            <defs>
              <filter id={`${id}f`} x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation={FEATHER / 2 / k} />
              </filter>
              <mask
                id={`${id}m`}
                maskUnits="userSpaceOnUse"
                x={-img.w}
                y={-img.h}
                width={img.w * 3}
                height={img.h * 3}
              >
                <rect x={-img.w} y={-img.h} width={img.w * 3} height={img.h * 3} fill="white" />
                {cut ? <rect {...cut} fill="black" filter={`url(#${id}f)`} /> : null}
              </mask>
            </defs>
            <rect
              class="spotlight__scrim"
              x={-img.w}
              y={-img.h}
              width={img.w * 3}
              height={img.h * 3}
              mask={`url(#${id}m)`}
            />
            {cut ? (
              <>
                <rect class="spotlight__halo" {...cut} />
                <rect
                  class={`spotlight__ring${v.verb === "enter" ? " spotlight__ring--group" : ""}`}
                  {...cut}
                  data-testid={`box-${control?.id ?? ""}`}
                />
                {reduced ? null : <rect key={`${i}-${replay}`} class="spotlight__pulse" {...cut} />}
              </>
            ) : null}
            {watch && !establish ? (
              <rect class="spotlight__ring spotlight__ring--watch" {...ring(watch.box)} />
            ) : null}
          </svg>
        </div>
        {/* Inset: the whole control panel, with an amber dot where this step is. */}
        {url ? (
          <svg
            class="inset"
            viewBox={`${strip.x * img.w} ${strip.y * img.h} ${strip.w * img.w} ${strip.h * img.h}`}
            preserveAspectRatio="xMidYMid meet"
            aria-hidden="true"
            focusable="false"
          >
            <image href={url} x="0" y="0" width={img.w} height={img.h} />
            {dot ? (
              <circle
                class="inset__dot"
                cx={dot.x}
                cy={dot.y}
                r={(Math.max(strip.w * img.w, strip.h * img.h) / 72) * 5}
              />
            ) : null}
          </svg>
        ) : null}
      </div>
      {asks}
      <section class="guided__card" aria-labelledby={`${id}h`} aria-live="polite">
        <h3 id={`${id}h`} class="step-card">
          {title}
        </h3>
        {detail ? (
          <p class="guided__detail" {...(v.lang ? { lang: "en" } : {})}>
            <Icon name="pin" />
            {detail}
          </p>
        ) : null}
        <StepControl v={v} lang={lang} key={i} />
        {i === safeAt ? (
          <p class="note">
            <Icon name="info" />
            {safety}
          </p>
        ) : null}
        {footer}
      </section>
      <div class="step-nav" role="group" aria-label={tl(lang, "guided.nav")}>
        <button
          type="button"
          class="button button--secondary step-nav__back"
          disabled={i === 0}
          onClick={() => go(i - 1)}
        >
          <Icon name="back" />
          {tl(lang, "guided.back")}
        </button>
        {last ? (
          <button
            type="button"
            class="button button--primary step-nav__next"
            onClick={() => {
              tick(20);
              onShowAll();
            }}
          >
            {tl(lang, "guided.done")}
            <Icon name="check" />
          </button>
        ) : (
          <button
            type="button"
            class="button button--primary step-nav__next"
            onClick={() => go(i + 1)}
          >
            {tl(lang, "guided.next")}
            <Icon name="next" />
          </button>
        )}
      </div>
    </section>
  );
}

/** The step's own control: tap-to-count pips, a hold button to practise with, the light to watch. */
function StepControl({ v, lang }: { v: StepView; lang: Lang }) {
  const [count, setCount] = useState(0);
  if (v.verb === "pressN" && v.times)
    return (
      <div class="modifier">
        <span>{tl(lang, "guided.countLabel")}</span>
        <span
          class="pips"
          role="group"
          aria-label={tl(lang, "guided.pips", { count, times: v.times })}
        >
          {Array.from({ length: v.times }, (_, m) => (
            <button
              key={m}
              type="button"
              class={`pip${m < count ? " pip--on" : ""}`}
              aria-label={tl(lang, "guided.press", { n: m + 1 })}
              aria-pressed={m < count}
              onClick={() => {
                setCount(m < count ? m : m + 1);
                tick();
              }}
            />
          ))}
        </span>
      </div>
    );
  if (v.verb === "hold" && v.holdSeconds) return <HoldToTry secs={v.holdSeconds} lang={lang} />;
  if (v.verb === "untilLit" && v.until && !/^\d/.test(v.until))
    return (
      <div class="modifier">
        <span class="lamp" aria-hidden="true" />
        <p>
          <Rich text={tl(lang, "guided.watch", { light: v.until })} />
        </p>
      </div>
    );
  return null;
}

/** One round hold button: amber fills it over the hold time while pressed; a tick at the end. */
function HoldToTry({ secs, lang }: { secs: number; lang: Lang }) {
  const [p, setP] = useState(0);
  const [done, setDone] = useState(false);
  const raf = useRef<number | null>(null);
  const t0 = useRef(0);
  const stopLoop = () => {
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    raf.current = null;
  };
  useEffect(() => stopLoop, []);
  const start = () => {
    if (raf.current !== null || typeof requestAnimationFrame === "undefined") return;
    setDone(false);
    t0.current = performance.now();
    const step = (now: number) => {
      const f = Math.min(1, (now - t0.current) / (secs * 1000));
      setP(f);
      if (f >= 1) {
        raf.current = null;
        setDone(true);
        tick(30);
        return;
      }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  const stop = () => {
    stopLoop();
    if (!done) setP(0);
  };
  const label = tl(lang, "guided.hold", { s: secs });
  return (
    <div class="modifier">
      <button
        type="button"
        class={`hold${done ? " hold--done" : ""}`}
        style={{ "--p": String(done ? 1 : p) } as Record<string, string>}
        aria-label={label}
        onPointerDown={start}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !e.repeat) {
            e.preventDefault();
            start();
          }
        }}
        onKeyUp={stop}
      >
        <Icon name={done ? "check" : "hold"} />
      </button>
      <span aria-hidden="true">{done ? tl(lang, "guided.held", { s: secs }) : label}</span>
      <span class="visually-hidden" aria-live="polite">
        {done ? tl(lang, "guided.heldSpoken", { s: secs }) : ""}
      </span>
    </div>
  );
}
