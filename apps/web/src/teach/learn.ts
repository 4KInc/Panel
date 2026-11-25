/**
 * Teach 1 and Teach 3 behind the kill switch. The UI only sees these two functions and calm
 * TeachProblems; the Firebase calls live in services.ts (and are faked in tests).
 */
import type { PanelMap } from "@panel/core";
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
  /** Teach 3 (ONLY_IN_CLOUD, text only): the corrected map with its recipes. */
  writeRecipes(map: PanelMap, tasks: readonly string[]): Promise<PanelMap>;
}

export const MAP_TIMEOUT_MS = 45_000;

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

/** Teach 3 in the background, behind the same kill switch. */
export async function learnRecipes(
  services: TeachServices,
  map: PanelMap,
  tasks: readonly string[],
): Promise<PanelMap> {
  if (!(await services.cloudEnabled())) throw new TeachProblem("paused");
  if (!services.appCheckReady()) throw new TeachProblem("appcheck");
  return services.writeRecipes(map, tasks);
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
