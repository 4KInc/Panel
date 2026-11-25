/**
 * Teach 1 and Teach 3 behind the kill switch. The UI only sees these two functions and calm
 * TeachProblems; the Firebase calls live in services.ts (and are faked in tests).
 */
import {
  mergeRecipeParts,
  RECIPE_PARTS,
  tasksForPart,
  type PanelMap,
  type RecipePart,
} from "@panel/core";
import type { PreparedPhoto } from "./photo";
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
   * Teach 3 (ONLY_IN_CLOUD, text only): the corrected map with its recipes, for one part (about 5
   * recipes) when `part` is given. Must honour the signal.
   */
  writeRecipes(
    map: PanelMap,
    tasks: readonly string[],
    opts?: { signal?: AbortSignal; part?: RecipePart },
  ): Promise<PanelMap>;
}

export const MAP_TIMEOUT_MS = 45_000;
/**
 * Recipe writing: 3 parallel parts (5f), each 60 s per attempt with one retry (a single call once
 * took 158 s with no limit).
 */
export const RECIPES_TIMEOUT_MS = 60_000;

export type LearnProgress = "finding" | "retrying";

/** Kill switch → App Check → map call with a 45 s timeout and one retry. */
export async function learnPanel(
  services: TeachServices,
  photo: PreparedPhoto,
  opts: {
    signal: AbortSignal;
    onProgress?: (p: LearnProgress) => void;
    timeoutMs?: number;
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
      return map;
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
