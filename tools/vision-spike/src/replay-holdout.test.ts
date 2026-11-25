/**
 * Replays the holdout's CACHED model outputs (out/ho2-t2-*.json, round 2) through @panel/core's
 * answerGoal: no model calls. Where the new pipeline needs a call the cache doesn't have (a re-ask,
 * or a compose fallback the old run never made), the answer is marked "needs live".
 *
 *   REPLAY=1 pnpm exec vitest run src/replay-holdout.test.ts
 *
 * Skipped by default: the cached outputs and photos are git-ignored.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  answerGoal,
  COMPOSE_SYSTEM,
  MATCH_SYSTEM,
  type AskJson,
  type PanelMap,
  type Step,
} from "@panel/core";
import { describe, it } from "vitest";

const OUT = resolve(__dirname, "../out");
const HOLDOUT = resolve(__dirname, "../photos/holdout");
const run = process.env["REPLAY"] === "1" && existsSync(resolve(HOLDOUT, "goals2.json"));

class NeedsLive extends Error {}

interface Cached {
  fill: unknown;
  mode: string;
  rawSteps: Step[];
}

function cachedAsk(c: Cached): AskJson {
  return async (system, prompt) => {
    if (/previous answer was rejected/.test(prompt)) throw new NeedsLive("re-ask");
    if (system === MATCH_SYSTEM) return JSON.stringify(c.fill ?? {});
    if (system === COMPOSE_SYSTEM) {
      if (c.mode !== "fallback") throw new NeedsLive("compose (not in cache)");
      return JSON.stringify({
        steps: c.rawSteps.map((s) => ({
          controlId: s.controlId,
          action: s.action,
          ...(s.times ? { times: s.times } : {}),
        })),
      });
    }
    throw new NeedsLive(`unexpected call: ${system.slice(0, 30)}`);
  };
}

function replay(goalsFile: string, cachePrefix: string, out: string): Promise<void> {
  return (async () => {
    const goals = JSON.parse(readFileSync(resolve(HOLDOUT, goalsFile), "utf8")) as {
      file: string;
      goal: string;
    }[];
    const report: Record<string, unknown>[] = [];
    for (const g of goals) {
      const map = (
        JSON.parse(readFileSync(resolve(OUT, `ho2-map-${g.file}.json`), "utf8")) as {
          map: PanelMap;
        }
      ).map;
      const cacheFile = resolve(OUT, `${cachePrefix}${g.file}.json`);
      if (!existsSync(cacheFile)) continue;
      const cached = JSON.parse(readFileSync(cacheFile, "utf8")) as Record<
        string,
        (Cached & { words: string[] }) | undefined
      >;
      for (const p of ["A", "B", "C"]) {
        const c = cached[p];
        if (!c) continue;
        try {
          const a = await answerGoal(map, g.goal, cachedAsk(c));
          report.push({
            file: g.file,
            path: p,
            mode: a.mode,
            recipeId: a.recipeId,
            mismatch: a.mismatch,
            words: a.words,
            fired: a.fired,
            before: c.words,
          });
        } catch (e) {
          if (!(e instanceof NeedsLive)) throw e;
          report.push({ file: g.file, path: p, needsLive: e.message, before: c.words });
        }
      }
    }
    writeFileSync(resolve(OUT, out), JSON.stringify(report, null, 2));
  })();
}

describe.skipIf(!run)("holdout replay through @panel/core", () => {
  it("goal set 2 (round-2 cache)", () => replay("goals2.json", "ho2-t2-", "replay-s2.json"));
  it("goal set 2 (panel-core live cache)", () =>
    replay("goals2.json", "ho3-s2-t2-", "replay-s2-live.json"));
  it("goal set 1 (panel-core live cache)", () =>
    replay("goals.json", "ho3-s1-t2-", "replay-s1-live.json"));
});
