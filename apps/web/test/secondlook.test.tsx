// Scan completeness: a dense or icon-heavy panel gets a second cloud look; it only adds.
import { describe, expect, it } from "vitest";
import type { PanelMap } from "@panel/core";
import { learnPanel } from "../src/teach/learn";
import { ctl, fakeTeach } from "./fakes";

const at = (x: number) => ({ box: { x, y: 0.1, w: 0.1, h: 0.1 } });
const iconPanel: PanelMap = {
  appliance: "air fryer",
  display: { currentValue: null, unit: null },
  controls: [
    ctl("up", "[up arrow]", { ...at(0.1), isIconOnly: true, kind: "arrow_up", group: "time" }),
    ctl("down", "[down arrow]", {
      ...at(0.3),
      isIconOnly: true,
      kind: "arrow_down",
      group: "time",
    }),
    ctl("go", "[play icon]", { ...at(0.5), isIconOnly: true, group: "start" }),
  ],
  recipes: [],
};
const photo = { blob: new Blob(["x"]), base64: "", width: 1, height: 1 };
const run = (findMissing?: () => Promise<PanelMap>, map: PanelMap = iconPanel) => {
  const services = { ...fakeTeach({ map }).services, ...(findMissing ? { findMissing } : {}) };
  let added = -1;
  const seen: string[] = [];
  return learnPanel(services, photo, {
    signal: new AbortController().signal,
    onAdded: (n) => (added = n),
    onProgress: (p) => seen.push(p),
  }).then((m) => ({ m, added, seen }));
};

describe("second look for missed controls", () => {
  it("adds the new ones, drops repeats, and reports how many", async () => {
    const extra: PanelMap = {
      ...iconPanel,
      controls: [
        ctl("again", "[up arrow]", at(0.1)),
        ctl("keep_warm", "[keep warm icon]", { ...at(0.7), isIconOnly: true, group: "cycle" }),
      ],
    };
    const r = await run(async () => extra);
    expect(r.m.controls.map((c) => c.id)).toEqual(["up", "down", "go", "keep_warm"]);
    expect(r.added).toBe(1);
    expect(r.seen).toContain("checking");
  });
  it("keeps the first map when the second look fails", async () => {
    const r = await run(() => Promise.reject(new Error("503")));
    expect(r.m.controls).toHaveLength(3);
    expect(r.added).toBe(0);
  });
  it("doesn't look again on a short panel with printed words", async () => {
    let calls = 0;
    const words: PanelMap = { ...iconPanel, controls: [ctl("start", "Start", at(0.1))] };
    await run(async () => {
      calls++;
      return words;
    }, words);
    expect(calls).toBe(0);
  });
});

describe("sideways photos (2a)", () => {
  it("turns the photo upright and the boxes with it, before the second look", async () => {
    const side: PanelMap = { ...iconPanel, upright: 90 };
    const turned: number[] = [];
    let shown: unknown = null;
    let lookedAt: unknown = null;
    const services = {
      ...fakeTeach({ map: side }).services,
      findMissing: async (p: unknown) => {
        lookedAt = p;
        return { ...iconPanel, controls: [] };
      },
    };
    const up = { blob: new Blob(["up"]), base64: "", width: 1, height: 2 };
    const m = await learnPanel(services, photo, {
      signal: new AbortController().signal,
      rotate: async (_p, deg) => {
        turned.push(deg);
        return up;
      },
      onRotated: (p) => (shown = p),
    });
    expect(turned).toEqual([90]);
    expect(shown).toBe(up);
    expect(lookedAt).toBe(up);
    expect(m.upright).toBeUndefined();
    // The up arrow at the top left (x 0.1, y 0.1) is at the top right once turned clockwise.
    expect(m.controls[0]?.box).toEqual({ x: 0.8, y: 0.1, w: 0.1, h: 0.1 });
  });
  const sideways = (pickUpright?: () => Promise<string>) => {
    const turned: number[] = [];
    const small = { blob: new Blob(["s"]), base64: "", width: 1, height: 1 };
    const services = {
      ...fakeTeach({ map: { ...iconPanel, upright: 90 } }).services,
      findMissing: async () => ({ ...iconPanel, controls: [] }),
      ...(pickUpright ? { pickUpright } : {}),
    };
    return learnPanel(services, photo, {
      signal: new AbortController().signal,
      shrink: async () => small,
      rotate: async (p, deg) => {
        if (p !== small) turned.push(deg);
        return p;
      },
    }).then((m) => ({ m, turned }));
  };
  it("asks which way a sideways photo reads and turns it that way", async () => {
    const r = await sideways(async () => '{"upright":"B"}');
    expect(r.turned).toEqual([270]);
    // The up arrow at the top left (x 0.1, y 0.1) is at the bottom left once turned 270°.
    expect(r.m.controls[0]?.box).toEqual({ x: 0.1, y: 0.8, w: 0.1, h: 0.1 });
  });
  it("keeps the Scan's way when the pick fails", async () => {
    expect((await sideways(() => Promise.reject(new Error("503")))).turned).toEqual([90]);
    expect((await sideways(async () => "nonsense")).turned).toEqual([90]);
  });
  it("leaves an upright photo alone", async () => {
    let turned = false;
    await learnPanel(fakeTeach({ map: iconPanel }).services, photo, {
      signal: new AbortController().signal,
      rotate: async (p) => {
        turned = true;
        return p;
      },
    });
    expect(turned).toBe(false);
  });
});
