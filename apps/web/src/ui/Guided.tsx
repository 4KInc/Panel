/**
 * Guided steps ("Pilot Light"), the default answer screen: the person's own photo, zoomed to one
 * control, everything else dimmed, one amber ring, and a big step card with a crop of the real key.
 * Presentation only: it reads the answer's steps and the saved map.
 */
import {
  frameFor,
  guidedSteps,
  regionFrame,
  stepUtterance,
  stripBox,
  unionBox,
  wholeFrame,
  type Box,
  type Frame,
  type PanelMap,
  type Step,
  type StepView,
} from "@panel/core";
import type { ComponentChildren, Ref } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { Crop, useImageSize, WithKeys } from "./crop";
import { Icon } from "./icons";
import { useLocalVoice } from "./ReadAloud";
import { reducedMotion, speak, stopSpeaking } from "./settings";

const PAD = 10; // spotlight padding around the control (px on screen)
const FEATHER = 12;
const HOP_MS = 700;

/** The controls a card lights, as boxes (an Enter step: the number pad as one box). */
function boxesOf(map: PanelMap, v: StepView): Box[] {
  return v.targetIds
    .map((id) => map.controls.find((c) => c.id === id)?.box)
    .filter(Boolean) as Box[];
}

/** One short vibration where supported (step change). */
function tick() {
  try {
    globalThis.navigator?.vibrate?.(10);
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
  const [size, setSize] = useState({ w: 412, h: 440 });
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

export interface GuidedProps {
  map: PanelMap;
  url: string;
  steps: Step[];
  /** Type a number on one card ("Type 1 3 0") instead of one key per card. */
  groupDigits?: boolean;
  /** Focused when the answer arrives. */
  heading: Ref<HTMLElement>;
  /** Questions asked back (a dial position), shown above the card. */
  asks?: ComponentChildren;
  /** The safety line, the fallback label, the hybrid chip: under the card. */
  footer?: ComponentChildren;
  onShowAll: () => void;
}

export function Guided({
  map,
  url,
  steps,
  groupDigits,
  heading,
  asks,
  footer,
  onShowAll,
}: GuidedProps) {
  const views = guidedSteps(map, steps, { groupDigits: Boolean(groupDigits) });
  const [i, setI] = useState(0);
  const [replay, setReplay] = useState(0);
  const [hop, setHop] = useState(0);
  const [establish, setEstablish] = useState<"whole" | "strip" | null>(null);
  const [reading, setReading] = useState(false);
  const voice = useLocalVoice();
  const reduced = reducedMotion();
  const stage = useRef<HTMLDivElement>(null);
  const size = useSize(stage);
  const img = useImageSize(url);
  const id = useId();
  useWakeLock();
  const n = views.length;
  const v = views[Math.min(i, n - 1)] as StepView;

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
    if (reading) speak(stepUtterance(v, i, n));
  }, [i, reading]);
  useEffect(() => () => stopSpeaking(), []);

  const go = (to: number) => {
    if (to < 0 || to >= n || to === i) return;
    setI(to);
    tick();
  };

  // Keyboard: ← / → step, Space replays the zoom, R reads aloud (not while typing).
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
      else return;
      e.preventDefault();
    };
    globalThis.addEventListener?.("keydown", onKey);
    return () => globalThis.removeEventListener?.("keydown", onKey);
  }, [i, n, voice]);

  const stageIs = { imageW: img.w, imageH: img.h, stageW: size.w, stageH: size.h };
  const boxes = boxesOf(map, v);
  const lit =
    v.verb === "type" ? (boxes[hop] ?? boxes[0]) : boxes.length > 1 ? unionBox(boxes) : boxes[0];
  const aim = boxes.length > 1 ? unionBox(boxes) : lit;
  const frame: Frame =
    establish === "whole"
      ? wholeFrame(stageIs)
      : establish === "strip"
        ? regionFrame(stripBox(map), stageIs)
        : aim
          ? frameFor(aim, stageIs)
          : wholeFrame(stageIs);
  // Screen px per photo px at this frame: rings and padding stay the same size on screen.
  const k = size.w / (frame.w * img.w);
  const control = map.controls.find((c) => c.id === v.targetIds[0]);
  const watch = v.watchId ? map.controls.find((c) => c.id === v.watchId) : undefined;
  const name = v.meaning ?? control?.label ?? v.keycap;
  const ratio = img.w / img.h;

  // Swipe on the photo: left = Next, right = Back.
  const down = useRef<number | null>(null);
  const ring = (b: Box) => {
    const p = PAD / k;
    const h = b.h * img.h + 2 * p;
    return {
      x: b.x * img.w - p,
      y: b.y * img.h - p,
      width: b.w * img.w + 2 * p,
      height: h,
      rx: Math.min(16 / k, h / 2),
    };
  };
  const cut = lit && !establish ? ring(lit) : null;
  const last = i === n - 1;

  return (
    <section class="guided" aria-label="Steps, one at a time">
      <div class="guided__top">
        <span class="segments" aria-hidden="true">
          {views.map((_, m) => (
            <i key={m} class={m < i ? "done" : m === i ? "now" : ""} />
          ))}
        </span>
        <p class="guided__count stepcount" ref={heading as never} tabIndex={-1}>
          Step {i + 1} of {n}
        </p>
        {voice ? (
          <button
            type="button"
            class="button button--secondary button--small guided__read"
            aria-pressed={reading}
            onClick={() => {
              const on = !reading;
              setReading(on);
              if (!on) stopSpeaking();
            }}
          >
            {reading ? "Reading aloud" : "Read aloud"}
          </button>
        ) : null}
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
          {url ? <img src={url} alt={`Photo of your panel, ${name} button highlighted`} /> : null}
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
      </div>
      {asks}
      <section class="guided__card" aria-labelledby={`${id}h`} aria-live="polite">
        <div class="guided__say">
          <VerbGlyph verb={v.verb} />
          <h3 id={`${id}h`} class="step-card">
            <WithKeys text={v.words} url={url} box={control?.box} ratio={ratio} />
          </h3>
        </div>
        <div class="keyrow">
          <button
            type="button"
            class="keycap"
            aria-label={`Show ${name} on the photo again`}
            onClick={() => setReplay((r) => r + 1)}
          >
            {v.verb === "type" ? (
              boxes.map((b, m) => (
                <Crop
                  key={m}
                  url={url}
                  box={b}
                  ratio={ratio}
                  class={m === hop ? "crop--now" : ""}
                />
              ))
            ) : control && v.verb !== "enter" ? (
              <Crop url={url} box={control.box} ratio={ratio} />
            ) : null}
          </button>
          <div class="keyrow__text">
            <p
              class={`keycap__label${v.icon ? " keycap__label--icon" : ""}`}
              {...(v.lang ? { lang: v.lang } : {})}
            >
              {v.icon ? v.icon.replace(/^\[|\]$/g, "") : v.keycap}
            </p>
            {v.meaning ? <p class="keycap__meaning">{v.meaning}</p> : null}
            {v.hint ? (
              <p class="keycap__hint">
                <Icon name="pin" />
                {v.hint}
              </p>
            ) : null}
          </div>
        </div>
        <Modifier v={v} key={i} />
        <div class="step-nav" role="group" aria-label="Steps">
          <button
            type="button"
            class="button button--secondary step-nav__back"
            disabled={i === 0}
            onClick={() => go(i - 1)}
          >
            <Icon name="back" />
            Back
          </button>
          {last ? (
            <button type="button" class="button button--primary step-nav__next" onClick={onShowAll}>
              Done
              <Icon name="check" />
            </button>
          ) : (
            <button
              type="button"
              class="button button--primary step-nav__next"
              onClick={() => go(i + 1)}
            >
              Next
              <Icon name="next" />
            </button>
          )}
        </div>
        <div class="guided__quiet">
          <button type="button" class="button button--link" onClick={onShowAll}>
            Show all steps
          </button>
        </div>
        {footer}
      </section>
    </section>
  );
}

/** The card's extra row: "3×" with tap-to-count pips, a hold countdown, the light to watch. */
function Modifier({ v }: { v: StepView }) {
  const [count, setCount] = useState(0);
  const [left, setLeft] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
    },
    [],
  );
  if (v.verb === "pressN" && v.times)
    return (
      <div class="modifier">
        <span class="counter" aria-hidden="true">
          {v.times}×
        </span>
        <span class="pips" role="group" aria-label={`Count your presses: ${count} of ${v.times}`}>
          {Array.from({ length: v.times }, (_, m) => (
            <button
              key={m}
              type="button"
              class={`pip${m < count ? " pip--on" : ""}`}
              aria-label={`Press ${m + 1}`}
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
  if (v.verb === "hold" && v.holdSeconds) {
    const secs = v.holdSeconds;
    const start = () => {
      if (timer.current) clearInterval(timer.current);
      setLeft(secs);
      timer.current = setInterval(() => {
        setLeft((l) => {
          const next = (l ?? secs) - 1;
          tick();
          if (next <= 0 && timer.current) clearInterval(timer.current);
          return Math.max(0, next);
        });
      }, 1000);
    };
    const stop = () => {
      if (timer.current) clearInterval(timer.current);
      setLeft((l) => (l === 0 ? 0 : null));
    };
    return (
      <div class="modifier modifier--hold">
        <span class="counter" aria-hidden="true">
          {left === null ? `${secs} s` : left === 0 ? "Done" : `0:0${left}`}
        </span>
        <button
          type="button"
          class="button button--secondary hold-assist"
          onPointerDown={start}
          onPointerUp={stop}
          onPointerLeave={stop}
          onKeyDown={(e) => {
            if ((e.key === " " || e.key === "Enter") && !e.repeat) start();
          }}
          onKeyUp={stop}
        >
          Practise: hold here for {secs} seconds
        </button>
        <span class="visually-hidden" aria-live="polite">
          {left === 0 ? `That's ${secs} seconds.` : ""}
        </span>
      </div>
    );
  }
  if (v.verb === "untilLit" && v.until && !/^\d/.test(v.until))
    return (
      <div class="modifier">
        <span class="lamp" aria-hidden="true" />
        <p>
          Watch for the <strong>{v.until}</strong> light.
        </p>
      </div>
    );
  return null;
}

/** A 48 px line glyph for the verb (decorative: the words carry it). */
function VerbGlyph({ verb }: { verb: StepView["verb"] }) {
  const holdish = verb === "hold";
  return (
    <svg class={`verb verb--${verb}`} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      {verb === "turn" ? (
        <>
          <circle cx="24" cy="26" r="13" />
          <path d="M24 13v8" class="verb__accent" />
          <path d="M33 8a19 19 0 0 1 8 10M41 18l-6-1M41 18l1-6" />
        </>
      ) : verb === "type" || verb === "enter" ? (
        <>
          {[0, 1, 2].map((r) =>
            [0, 1, 2].map((c) => (
              <rect
                key={`${r}${c}`}
                x={9 + c * 11}
                y={8 + r * 11}
                width="8"
                height="8"
                rx="2"
                class={r === 1 && c === 1 ? "verb__accent" : ""}
              />
            )),
          )}
        </>
      ) : (
        <>
          <rect x="8" y="28" width="32" height="12" rx="4" class="verb__key" />
          <path d="M24 6v16M18 16l6 6 6-6" class="verb__accent" />
          {holdish ? <circle cx="38" cy="12" r="7" class="verb__hold" /> : null}
          {verb === "untilLit" ? <circle cx="40" cy="12" r="4" class="verb__lamp" /> : null}
          {verb === "pressN" ? <path d="M36 8v8M40 8v8" class="verb__accent" /> : null}
        </>
      )}
    </svg>
  );
}
