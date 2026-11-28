// Per-control semantics: one text-only call for a new Scan or an old saved map; never the photo,
// never past the kill switch, and a failure keeps the map working as it was.
import { render, screen, waitFor } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { DeviceAi } from "../src/ai/availability";
import { memoryStore, type SavedPanel } from "../src/store/panels";
import { App } from "../src/ui/App";
import { needsSemantics, SEMANTICS_VERSION, type PanelMap } from "@panel/core";
import { learnRecipes, learnSemantics } from "../src/teach/learn";
import { ctl, fakeAsk, fakeTeach } from "./fakes";

const old: PanelMap = {
  appliance: "bread maker",
  display: { currentValue: null, unit: null },
  controls: [ctl("go", "Begin", { group: "start" })],
  recipes: [],
};
const reply = {
  programWord: "program",
  usualJobs: [
    { job: "keep warm", kind: "action" },
    { job: "bake", kind: "action" },
    { job: "delay start", kind: "action" },
  ],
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
    // Three runs, one at a time, merged.
    expect(sent).toHaveLength(3);
    expect(m.controls[0]).toMatchObject({ roles: ["start"], aliases: ["start it", "bake now"] });
    expect(needsSemantics(m)).toBe(false);
    // Already learned: never again, unless the person asks.
    await learnSemantics(services, m);
    expect(sent).toHaveLength(3);
    await learnSemantics(services, m, { force: true });
    expect(sent).toHaveLength(6);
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

describe("learned once, stable", () => {
  it("a run with a food as a usual job is asked again once", async () => {
    const replies: unknown[] = [
      { ...reply, usualJobs: [...reply.usualJobs, { job: "bread", kind: "food" }] },
      reply,
      reply,
      reply,
    ];
    let calls = 0;
    const services = {
      ...fakeTeach().services,
      writeSemantics: async () => replies[calls++],
    };
    const m = await learnSemantics(services, old);
    expect(calls).toBe(4);
    expect(m.usualJobs).toEqual(["keep warm", "bake", "delay start"]);
  });

  it("two of three agree: an alias only one run gives is dropped", async () => {
    const odd = {
      ...reply,
      controls: [{ ...reply.controls[0], aliases: ["start it", "bake now", "fire it up"] }],
    };
    const replies = [odd, reply, reply];
    let calls = 0;
    const services = { ...fakeTeach().services, writeSemantics: async () => replies[calls++] };
    const m = await learnSemantics(services, old);
    expect(m.controls[0]?.aliases).toEqual(["start it", "bake now"]);
  });
});

const saved = (id: string, name: string, extra: Partial<SavedPanel> = {}): SavedPanel => ({
  id,
  name,
  map: old,
  photo: new Blob(["x"]),
  tasks: [],
  recipes: "ready",
  createdAt: 1,
  updatedAt: 1,
  ...extra,
});

function app(panels: SavedPanel[]) {
  let calls = 0;
  const store = memoryStore(panels);
  const t = fakeTeach();
  const teach = {
    ...t,
    services: {
      ...t.services,
      writeSemantics: async () => {
        calls++;
        return reply;
      },
    },
  };
  render(
    <App
      deps={{
        deviceAi: new DeviceAi({ languageModel: undefined }),
        store,
        teach,
        ask: fakeAsk(),
      }}
    />,
  );
  return { store, calls: () => calls };
}

describe("never re-learned on app start", () => {
  it("opening the app sends nothing; the first open of an old map learns it once", async () => {
    const { store, calls } = app([saved("a", "Bread maker")]);
    const user = userEvent.setup();
    await user.click(await screen.findByText("Bread maker"));
    await waitFor(async () =>
      expect((await store.get("a"))?.map.semantics).toBe(SEMANTICS_VERSION),
    );
    expect(calls()).toBe(3);
  });

  it("an app start alone never learns", async () => {
    const { calls } = app([saved("a", "Bread maker")]);
    await screen.findByText("Bread maker");
    await new Promise((r) => setTimeout(r, 50));
    expect(calls()).toBe(0);
  });

  it("a sample is never learned on open", async () => {
    const { store, calls } = app([saved("s", "Bread maker", { sample: true })]);
    await userEvent.setup().click(await screen.findByText("Bread maker"));
    await new Promise((r) => setTimeout(r, 50));
    expect(calls()).toBe(0);
    expect((await store.get("s"))?.map.semantics).toBeUndefined();
  });

  it("Re-learn this appliance in the ⋯ menu learns again, as the person's choice", async () => {
    const learned = { ...old, semantics: SEMANTICS_VERSION };
    const { calls } = app([saved("a", "Bread maker", { map: learned })]);
    const user = userEvent.setup();
    await user.click(await screen.findByText("Bread maker"));
    await new Promise((r) => setTimeout(r, 20));
    expect(calls()).toBe(0);
    await user.click(screen.getByRole("button", { name: "More options" }));
    await user.click(screen.getByRole("button", { name: "Re-learn this appliance" }));
    expect(
      await screen.findByText("Done. This appliance's words were learned again."),
    ).toBeTruthy();
    expect(calls()).toBe(3);
  });
});
