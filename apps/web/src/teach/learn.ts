/**
 * Teach 1 and Teach 3 behind the kill switch. The UI only sees these two functions and calm
 * TeachProblems; the Firebase calls live in services.ts (and are faked in tests).
 */
import {
  addSpotControl,
  mergeMissing,
  spotCrop,
  spotPrompt,
  mergeRecipeParts,
  needsSecondPass,
  pickedTurn,
  rotateMap,
  UPRIGHT_PICK_SIZE,
  RECIPE_PARTS,
  tasksForPart,
  needsSemantics,
  learnedMap,
  semanticsReask,
  SEMANTICS_RUNS,
  type PanelMap,
  type RecipePart,
} from "@panel/core";
import { cropPhoto, photoSize, preparePhoto, rotatePhoto, type PreparedPhoto } from "./photo";
import { classifyProblem, TeachProblem } from "./problems";

export interface TeachServices {
  /** Remote Config `cloud_checks_enabled`: false pauses every cloud call. */
  cloudEnabled(): Promise<boolean>;
  /** False when App Check couldn't start (no token / no site key): cloud calls would fail. */
  appCheckReady(): boolean;
  /** One fast-map call (ONLY_IN_CLOUD). Must honour the signal and the timeout. */
  mapPhoto(
    photo: PreparedPhoto,
    opts: { signal: AbortSignal; timeoutMs: number },
  ): Promise<PanelMap>;
  /**
   * Scan completeness (same photo, ONLY_IN_CLOUD): the controls a first look missed, as a map of only
   * those. Optional; a fake may leave it out.
   */
  /**
   * Sideways photos (ONLY_IN_CLOUD): which of two small copies, A turned 90° and B 270°, reads
   * normally (UPRIGHT_PICK_PROMPT) → the answer's JSON text. Optional; a fake may leave it out.
   */
  pickUpright?(
    a: PreparedPhoto,
    b: PreparedPhoto,
    opts: { signal: AbortSignal; timeoutMs: number },
  ): Promise<string>;
  findMissing?(
    photo: PreparedPhoto,
    map: PanelMap,
    opts: { signal: AbortSignal; timeoutMs: number },
  ): Promise<PanelMap>;
  /**
   * Teach 3 (ONLY_IN_CLOUD, text only): the corrected map with its recipes, for one part (about 5
   * recipes) when `part` is given. Must honour the signal.
   */
  /**
   * The one-time look at a tapped spot (ONLY_IN_CLOUD): `crop` is only that small part of the
   * photo. Returns what is there, boxes relative to the crop. Optional; a fake may leave it out.
   */
  lookAtSpot?(
    crop: PreparedPhoto,
    prompt: string,
    opts: { signal: AbortSignal; timeoutMs: number },
  ): Promise<PanelMap>;
  writeRecipes(
    map: PanelMap,
    tasks: readonly string[],
    opts?: { signal?: AbortSignal; part?: RecipePart },
  ): Promise<PanelMap>;
  /**
   * The per-control semantics (ONLY_IN_CLOUD, text only: the saved map, never the photo): the
   * model's JSON for SEMANTICS_SCHEMA. Optional; a fake may leave it out.
   */
  writeSemantics?(map: PanelMap, opts: { signal: AbortSignal }): Promise<unknown>;
}

export const MAP_TIMEOUT_MS = 45_000;
/** The sideways pick: past this the Scan's own turn is kept. */
export const PICK_TIMEOUT_MS = 15_000;
/**
 * Recipe writing: 3 parallel parts (5f), each 60 s per attempt with one retry (a single call once
 * took 158 s with no limit).
 */
export const RECIPES_TIMEOUT_MS = 60_000;

/** The semantics call: one short text-only call; past this the map keeps working without it. */
export const SEMANTICS_TIMEOUT_MS = 30_000;

export type LearnProgress = "finding" | "retrying" | "checking";
/** The second look's own limit: it only adds, so a slow one is dropped, never retried. */
export const MISSING_TIMEOUT_MS = 30_000;

/** Kill switch → App Check → map call with a 45 s timeout and one retry. */
export async function learnPanel(
  services: TeachServices,
  photo: PreparedPhoto,
  opts: {
    signal: AbortSignal;
    onProgress?: (p: LearnProgress) => void;
    timeoutMs?: number;
    /** How many controls the second look added (0 when it found none, failed or didn't run). */
    onAdded?: (n: number) => void;
    /** A sideways or upside-down photo was turned upright: keep and show this one instead. */
    onRotated?: (upright: PreparedPhoto) => void;
    /** Turns a photo clockwise (default: canvas); tests replace it. */
    rotate?: (photo: PreparedPhoto, deg: 90 | 180 | 270) => Promise<PreparedPhoto>;
    /** Makes the small copy for the sideways pick (default: canvas); tests replace it. */
    shrink?: (photo: PreparedPhoto) => Promise<PreparedPhoto>;
  },
): Promise<PanelMap> {
  if (!(await services.cloudEnabled())) throw new TeachProblem("paused");
  if (!services.appCheckReady()) throw new TeachProblem("appcheck");
  let last: unknown;
  for (const attempt of [1, 2]) {
    if (opts.signal.aborted) throw new DOMException("Cancelled", "AbortError");
    opts.onProgress?.(attempt === 1 ? "finding" : "retrying");
    try {
      const map = await withTimeout(
        (signal) =>
          services.mapPhoto(photo, { signal, timeoutMs: opts.timeoutMs ?? MAP_TIMEOUT_MS }),
        opts.timeoutMs ?? MAP_TIMEOUT_MS,
        opts.signal,
      );
      if (map.controls.length === 0) throw new TeachProblem("unclear");
      // A sideways or upside-down photo: turn it upright, boxes with it, before the second look.
      if (map.upright) {
        const deg = await checkTurn(services, photo, map.upright, opts);
        const up = await (opts.rotate ?? rotatePhoto)(photo, deg);
        opts.onRotated?.(up);
        return await secondLook(services, up, rotateMap({ ...map, upright: deg }, deg), opts);
      }
      return await secondLook(services, photo, map, opts);
    } catch (e) {
      if (opts.signal.aborted) throw new DOMException("Cancelled", "AbortError");
      last = e;
      const kind = classifyProblem(e);
      // Only a slow or unclear answer is worth one more try; the others won't change in a second.
      if (kind !== "timeout" && kind !== "unclear" && kind !== "other") break;
    }
  }
  throw last instanceof TeachProblem ? last : new TeachProblem(classifyProblem(last), last);
}

/**
 * A dense or icon-heavy panel gets a second look for missed controls, behind the same kill switch.
 * It only adds: on any failure the first map is kept as it is.
 */
async function secondLook(
  services: TeachServices,
  photo: PreparedPhoto,
  map: PanelMap,
  opts: {
    signal: AbortSignal;
    onProgress?: (p: LearnProgress) => void;
    onAdded?: (n: number) => void;
  },
): Promise<PanelMap> {
  if (!services.findMissing || !needsSecondPass(map)) return map;
  opts.onProgress?.("checking");
  try {
    if (!(await services.cloudEnabled())) return map;
    const find = services.findMissing.bind(services);
    const extra = await withTimeout(
      (signal) => find(photo, map, { signal, timeoutMs: MISSING_TIMEOUT_MS }),
      MISSING_TIMEOUT_MS,
      opts.signal,
    );
    const r = mergeMissing(map, extra);
    opts.onAdded?.(r.added);
    return r.map;
  } catch {
    if (opts.signal.aborted) throw new DOMException("Cancelled", "AbortError");
    opts.onAdded?.(0);
    return map;
  }
}

/**
 * "Tap it on the photo": behind the kill switch, send only a small square around the tapped spot,
 * once, and add the button found there to the map as a confirmed control. Null when no button was
 * seen there. Throws a TeachProblem ("paused", "appcheck", …) when it can't look.
 */
export async function learnSpot(
  services: TeachServices,
  map: PanelMap,
  photo: Blob,
  spot: { x: number; y: number },
  fn: string,
  opts: { signal: AbortSignal; timeoutMs?: number },
): Promise<PanelMap | null> {
  if (!services.lookAtSpot) throw new TeachProblem("other");
  if (!(await services.cloudEnabled())) throw new TeachProblem("paused");
  if (!services.appCheckReady()) throw new TeachProblem("appcheck");
  const size = await photoSize(photo);
  const crop = spotCrop(spot, size.width, size.height);
  const piece = await cropPhoto(photo, crop);
  const look = services.lookAtSpot.bind(services);
  const timeoutMs = opts.timeoutMs ?? MISSING_TIMEOUT_MS;
  try {
    const seen = await withTimeout(
      (signal) => look(piece, spotPrompt(fn, map.appliance), { signal, timeoutMs }),
      timeoutMs,
      opts.signal,
    );
    return addSpotControl(map, seen, crop, fn)?.map ?? null;
  } catch (e) {
    if (opts.signal.aborted) throw new DOMException("Cancelled", "AbortError");
    throw e instanceof TeachProblem ? e : new TeachProblem(classifyProblem(e), e);
  }
}

/**
 * Aliases, target, roles and the appliance's own words for a map that doesn't have them yet (a new
 * Scan, or a map saved before they existed): one text-only call. The map is returned unchanged
 * when it already has them; any failure throws, and the caller keeps the map as it is (the rules
 * fall back to each control's meaning and a few logged word checks).
 */
export async function learnSemantics(
  services: TeachServices,
  map: PanelMap,
  opts: { timeoutMs?: number; force?: boolean } = {},
): Promise<PanelMap> {
  // Learned once: a map that has semantics keeps them (re-learning is the person's choice only).
  if ((!opts.force && !needsSemantics(map)) || !services.writeSemantics) return map;
  if (!(await services.cloudEnabled())) throw new TeachProblem("paused");
  if (!services.appCheckReady()) throw new TeachProblem("appcheck");
  const write = services.writeSemantics.bind(services);
  const once = () =>
    withTimeout(
      (signal) => write(map, { signal }),
      opts.timeoutMs ?? SEMANTICS_TIMEOUT_MS,
      new AbortController().signal,
    );
  // Several runs, one at a time, each asked again once when it is unusable or lists a food or an
  // object as a usual job; then merged (two of three agree) and checked in plain code.
  const runs: unknown[] = [];
  let last: unknown;
  for (let i = 0; i < SEMANTICS_RUNS; i++) {
    for (const attempt of [1, 2]) {
      try {
        const out = await once();
        const why = semanticsReask(out);
        if (!why || attempt === 2) {
          runs.push(out);
          break;
        }
        console.warn(`[Panel] semantics run ${i + 1} asked again: ${why}`);
      } catch (e) {
        last = e;
        if (attempt === 2) break;
      }
    }
  }
  if (!runs.length)
    throw last instanceof TeachProblem ? last : new TeachProblem(classifyProblem(last), last);
  const { map: learned, problems } = learnedMap(map, runs);
  for (const p of problems) console.warn(`[Panel] semantics check: ${p}`);
  return learned;
}

/**
 * Teach 3 in the background, behind the same kill switch: 60 s per attempt, retried once. If both
 * fail, the caller keeps the map without recipes and tries again the next time the app opens.
 */
export async function learnRecipes(
  services: TeachServices,
  map: PanelMap,
  tasks: readonly string[],
  opts: {
    timeoutMs?: number;
    /** Called with the recipes so far each time a part lands, so Ask can use them at once. */
    onPart?: (map: PanelMap) => void;
  } = {},
): Promise<PanelMap> {
  if (!(await services.cloudEnabled())) throw new TeachProblem("paused");
  if (!services.appCheckReady()) throw new TeachProblem("appcheck");
  const ms = opts.timeoutMs ?? RECIPES_TIMEOUT_MS;
  // The map's semantics first (one short text call), so the recipes and Ask both use them; a
  // failure keeps the map as it is.
  map = await learnSemantics(services, map).catch(() => map);
  // One part: its own limit and its own retry, so a slow part never holds up the others.
  async function part(p: RecipePart): Promise<PanelMap> {
    let last: unknown;
    for (const attempt of [1, 2]) {
      try {
        return await withTimeout(
          (signal) => services.writeRecipes(map, tasksForPart(tasks, p), { signal, part: p }),
          ms,
          new AbortController().signal,
        );
      } catch (e) {
        last = e;
        if (attempt === 2) break;
      }
    }
    throw last;
  }
  const landed: (PanelMap | undefined)[] = RECIPE_PARTS.map(() => undefined);
  const settled = await Promise.allSettled(
    RECIPE_PARTS.map(async (p, i) => {
      const m = await part(p);
      landed[i] = m;
      const so = landed.filter((x): x is PanelMap => x !== undefined);
      if (opts.onPart && so[0])
        opts.onPart(
          mergeRecipeParts(
            so[0],
            so.map((x) => x.recipes),
          ),
        );
      return m;
    }),
  );
  const done = settled.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
  // Every part failed: the panel is saved without recipes and they are retried on the next open.
  const first = done[0];
  if (!first) {
    const last = settled.map((s) => (s.status === "rejected" ? s.reason : null)).pop();
    throw last instanceof TeachProblem ? last : new TeachProblem(classifyProblem(last), last);
  }
  // Some parts done: keep what they wrote (the merge drops repeats).
  return mergeRecipeParts(
    first,
    done.map((m) => m.recipes),
  );
}

/**
 * Sideways (90 or 270): asks which of two small turned copies reads normally, since the Scan often
 * mixes up the two ways. Any failure keeps the Scan's own turn.
 */
async function checkTurn(
  services: TeachServices,
  photo: PreparedPhoto,
  said: 90 | 180 | 270,
  opts: {
    signal: AbortSignal;
    rotate?: (photo: PreparedPhoto, deg: 90 | 180 | 270) => Promise<PreparedPhoto>;
    shrink?: (photo: PreparedPhoto) => Promise<PreparedPhoto>;
  },
): Promise<90 | 180 | 270> {
  const pick = services.pickUpright?.bind(services);
  if (said === 180 || !pick) return said;
  try {
    const rotate = opts.rotate ?? rotatePhoto;
    const small = await (opts.shrink ?? ((p) => preparePhoto(p.blob, UPRIGHT_PICK_SIZE)))(photo);
    const a = await rotate(small, 90);
    const b = await rotate(small, 270);
    const text = await withTimeout(
      (signal) => pick(a, b, { signal, timeoutMs: PICK_TIMEOUT_MS }),
      PICK_TIMEOUT_MS,
      opts.signal,
    );
    return pickedTurn(text) ?? said;
  } catch {
    if (opts.signal.aborted) throw new DOMException("Cancelled", "AbortError");
    return said;
  }
}

async function withTimeout<T>(
  run: (signal: AbortSignal) => Promise<T>,
  ms: number,
  outer: AbortSignal,
): Promise<T> {
  const ctl = new AbortController();
  const onAbort = () => ctl.abort();
  outer.addEventListener("abort", onAbort);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new TeachProblem("timeout")); // settle first, so the race sees the timeout
      ctl.abort();
    }, ms);
  });
  const cancelled = new Promise<never>((_, reject) =>
    ctl.signal.addEventListener("abort", () => reject(new DOMException("Cancelled", "AbortError"))),
  );
  try {
    return await Promise.race([run(ctl.signal), timeout, cancelled]);
  } finally {
    clearTimeout(timer);
    outer.removeEventListener("abort", onAbort);
  }
}
