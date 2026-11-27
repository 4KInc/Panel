// Per-control semantics: one text-only call for a new Scan or an old saved map; never the photo,
// never past the kill switch, and a failure keeps the map working as it was.
import { describe, expect, it } from "vitest";
import { needsSemantics, SEMANTICS_VERSION, type PanelMap } from "@panel/core";
import { learnRecipes, learnSemantics } from "../src/teach/learn";
import { ctl, fakeTeach } from "./fakes";

const old: PanelMap = {
  appliance: "bread maker",
  display: { currentValue: null, unit: null },
  controls: [ctl("go", "Begin", { group: "start" })],
  recipes: [],
};
const reply = {
  programWord: "program",
  usualJobs: ["keep warm"],
  genericGoals: ["bake some bread"],
  controls: [
    {
      id: "go",
      target: "baking",
      aliases: ["start it", "bake now"],
      roles: ["start"],
      offOptions: [],
      optionAliases: [],
      noun: "button",
    },
  ],
};

describe("semantics for a map (text only)", () => {
  it("adds the model's words and roles; the map is marked done", async () => {
    const t = fakeTeach();
    const sent: PanelMap[] = [];
    const services = {
      ...t.services,
      writeSemantics: async (m: PanelMap) => {
        sent.push(m);
        return reply;
      },
    };
    const m = await learnSemantics(services, old);
    expect(sent).toHaveLength(1);
    expect(m.controls[0]).toMatchObject({ roles: ["start"], aliases: ["start it", "bake now"] });
    expect(needsSemantics(m)).toBe(false);
    // Already done: no second call.
    await learnSemantics(services, m);
    expect(sent).toHaveLength(1);
  });

  it("kill switch off: nothing is sent", async () => {
    let calls = 0;
    const services = {
      ...fakeTeach({ enabled: false }).services,
      writeSemantics: async () => {
        calls++;
        return reply;
      },
    };
    await expect(learnSemantics(services, old)).rejects.toThrow();
    expect(calls).toBe(0);
  });

  it("a failed call never stops the recipes; the map keeps its meanings", async () => {
    const services = {
      ...fakeTeach().services,
      writeSemantics: async () => {
        throw new Error("503");
      },
    };
    const m = await learnRecipes(services, old, []);
    expect(needsSemantics(m)).toBe(true);
    expect(m.controls[0]?.label).toBe("Begin");
  });

  it("a new Scan's recipes are written on the map with its semantics", async () => {
    const t = fakeTeach();
    const services = { ...t.services, writeSemantics: async () => reply };
    const m = await learnRecipes(services, old, []);
    expect(m.controls[0]?.aliases).toEqual(["start it", "bake now"]);
    expect(m.semantics).toBe(SEMANTICS_VERSION);
  });
});
