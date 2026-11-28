/**
 * English answers are unchanged, byte for byte: every step wording (screen and read aloud), guided
 * card, hint, utterance, detail and safety line, for every vector map and many step shapes, must
 * equal shared/panel-locales/english-main.json, which was written by this same file run against
 * main's core before answer languages existed:
 *
 *   ENGLISH_CORE=<main>/packages/panel-core/src/index.ts WRITE_ENGLISH=1 pnpm vitest run test/english.test.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type * as CoreModule from "../src";
import type { PanelMap, Step } from "../src";

const BASELINE = resolve(__dirname, "../../../shared/panel-locales/english-main.json");
const VECTORS = resolve(__dirname, "../../../shared/panel-vectors/vectors.json");

type Core = typeof CoreModule;

/** Every English output for every map in the vectors file. */
function englishOf(core: Core): Record<string, unknown> {
  const vectors = JSON.parse(readFileSync(VECTORS, "utf8")) as {
    maps: Record<string, PanelMap>;
    applyRules: { map: string; expected: { steps: Step[] } }[];
  };
  const out: Record<string, unknown> = {};
  for (const [name, raw] of Object.entries(vectors.maps)) {
    const map = core.namedArrows(raw);
    const ids = map.controls.map((c) => c.id);
    const shapes: Step[] = [];
    for (const c of map.controls) {
      const id = c.id;
      shapes.push(
        { controlId: id, action: "press" },
        { controlId: id, action: "press", times: 3 },
        { controlId: id, action: "hold", seconds: 3 },
        { controlId: id, action: "hold", seconds: null },
        { controlId: id, action: "press_until", until: "36" },
        { controlId: id, action: "turn_to" },
        { controlId: id, action: "slide" },
        { controlId: id, action: "slide", until: "High" },
        { controlId: id, action: "enter", until: "the time" },
        { controlId: id, action: "enter" },
      );
      for (const o of [...c.options, "Normal"])
        shapes.push(
          { controlId: id, action: "turn_to", until: o },
          { controlId: id, action: "press_until", until: o },
        );
      const other = ids.find((x) => x !== id);
      if (other)
        shapes.push(
          { controlId: id, action: "hold", seconds: 3, withId: other },
          { controlId: id, action: "press_until", until: "20", altId: other },
        );
    }
    const words = shapes.map((s) => [core.stepWords(map, s), core.stepWords(map, s, "speech")]);
    const lists = [
      shapes,
      ...vectors.applyRules.filter((r) => r.map === name).map((r) => r.expected.steps),
    ];
    const guided = lists.flatMap((steps) =>
      [false, true].map((groupDigits) => {
        const views = core.guidedSteps(map, steps, { groupDigits });
        return {
          safety: core.safetyLine(map, steps),
          cards: views.map((v, i) => ({
            ...v,
            title: core.stepTitle(v),
            detail: core.stepDetail(map, v),
            utterance: core.stepUtterance(v, i, views.length),
          })),
        };
      }),
    );
    out[name] = {
      words,
      hints: ids.map((id) => core.locationHint(map, id)),
      guided,
      spoken: core.spokenWords(map, { steps: shapes, words: words.map((w) => w[0] ?? "") }),
    };
  }
  return {
    lines: [
      core.CANT_LINE,
      core.UNCLEAR_LINE,
      core.FALLBACK_LABEL,
      core.missingLine("keep warm"),
      core.SAFETY_LINE,
      core.SAFETY_CHANGE,
    ],
    maps: out,
  };
}

describe("English is unchanged against main", () => {
  it("every English wording equals main's, byte for byte", async () => {
    const from = process.env["ENGLISH_CORE"];
    const core = (from ? await import(from) : await import("../src")) as Core;
    const text = `${JSON.stringify(englishOf(core), null, 1)}\n`;
    if (process.env["WRITE_ENGLISH"] === "1") writeFileSync(BASELINE, text);
    expect(text === readFileSync(BASELINE, "utf8")).toBe(true);
  });
});
