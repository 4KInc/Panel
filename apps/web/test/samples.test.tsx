// "Try a sample": one tap on an empty Home adds the demo panels from Hosting, marked as samples.
import { fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { describe, expect, it } from "vitest";
import { DeviceAi } from "../src/ai/availability";
import { exportPanel } from "../src/store/exportPanel";
import { memoryStore, type SavedPanel } from "../src/store/panels";
import { loadSamples } from "../src/store/samples";
import { App } from "../src/ui/App";
import { fakeAsk, fakeTeach, madeUpMap } from "./fakes";

const panel = (name: string, note?: string): SavedPanel => ({
  id: name,
  name,
  map: madeUpMap(),
  photo: new Blob(["jpeg"], { type: "image/jpeg" }),
  tasks: [],
  recipes: "ready",
  createdAt: 1,
  updatedAt: 1,
  ...(note ? { note } : {}),
});

async function site(files: Record<string, SavedPanel>) {
  const body: Record<string, string> = {
    "/samples/index.json": JSON.stringify({ samples: Object.keys(files) }),
  };
  for (const [f, p] of Object.entries(files))
    body[`/samples/${f}`] = await (await exportPanel(p)).text();
  return async (u: string) => ({ ok: u in body, text: async () => body[u] ?? "" });
}

describe("sample panels", () => {
  it("loads them in order, top first, marked as samples, with their notes", async () => {
    const fetchText = await site({
      "0-dryer-dutch.panel.json": panel("Dryer (Dutch labels)"),
      "1-microwave-simulated.panel.json": panel(
        "Microwave (Chinese labels)",
        "Simulated foreign-language panel (labels added digitally)",
      ),
    });
    const list = await loadSamples(fetchText, 1000);
    expect(list.map((p) => p.name)).toEqual(["Dryer (Dutch labels)", "Microwave (Chinese labels)"]);
    expect(list.every((p) => p.sample)).toBe(true);
    expect(list[0]?.createdAt).toBeGreaterThan(list[1]?.createdAt ?? Infinity);
    expect(list[1]?.note).toBe("Simulated foreign-language panel (labels added digitally)");
  });

  it("refuses a list that names anything but panel files", async () => {
    const fetchText = async (u: string) => ({
      ok: true,
      text: async () => (u.endsWith("index.json") ? JSON.stringify({ samples: ["../x.js"] }) : ""),
    });
    await expect(loadSamples(fetchText)).rejects.toThrow();
  });

  it("one tap on an empty Home adds them; a failure says so calmly", async () => {
    const store = memoryStore();
    const fetchText = await site({ "0-dryer-dutch.panel.json": panel("Dryer (Dutch labels)") });
    render(
      <App
        deps={{
          deviceAi: new DeviceAi({ languageModel: undefined }),
          store,
          teach: fakeTeach(),
          ask: fakeAsk(),
          samples: () => loadSamples(fetchText),
        }}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Try a sample" }));
    expect(await screen.findByRole("button", { name: "Dryer (Dutch labels)" })).toBeTruthy();
    expect(screen.getByText("Sample")).toBeTruthy();
    expect((await store.list())[0]?.sample).toBe(true);
  });

  it("with your own appliance saved, they're still one tap away, and only once", async () => {
    const store = memoryStore();
    await store.put(panel("My microwave"));
    const fetchText = await site({ "0-dryer-dutch.panel.json": panel("Dryer (Dutch labels)") });
    render(
      <App
        deps={{
          deviceAi: new DeviceAi({ languageModel: undefined }),
          store,
          teach: fakeTeach(),
          ask: fakeAsk(),
          samples: () => loadSamples(fetchText),
        }}
      />,
    );
    expect(await screen.findByRole("button", { name: "My microwave" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try a sample" }));
    expect(await screen.findByRole("button", { name: "Dryer (Dutch labels)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "My microwave" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try a sample" })).toBeNull();
    expect((await store.list()).length).toBe(2);
  });

  it("says calmly when the samples can't load", async () => {
    render(
      <App
        deps={{
          deviceAi: new DeviceAi({ languageModel: undefined }),
          store: memoryStore(),
          teach: fakeTeach(),
          ask: fakeAsk(),
          samples: () => Promise.reject(new Error("404")),
        }}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Try a sample" }));
    expect(
      await screen.findByText("The samples couldn't load. Add your own appliance instead."),
    ).toBeTruthy();
  });

  it("on the first visit they're added on their own, once; deleting them doesn't bring them back", async () => {
    const store = memoryStore();
    let seen = false;
    const firstVisit = { seen: () => seen, markSeen: () => void (seen = true) };
    const fetchText = await site({ "0-dryer-dutch.panel.json": panel("Dryer (Dutch labels)") });
    const deps = {
      deviceAi: new DeviceAi({ languageModel: undefined }),
      store,
      teach: fakeTeach(),
      ask: fakeAsk(),
      samples: () => loadSamples(fetchText),
      firstVisit,
    };
    const first = render(<App deps={deps} />);
    expect(await screen.findByRole("button", { name: "Dryer (Dutch labels)" })).toBeTruthy();
    await waitFor(() => expect(seen).toBe(true));
    first.unmount();
    for (const p of await store.list()) await store.delete(p.id);
    render(<App deps={deps} />);
    expect(await screen.findByRole("button", { name: "Try a sample" })).toBeTruthy();
    expect((await store.list()).length).toBe(0);
  });

  it("a returning visitor with their own appliance doesn't get samples added", async () => {
    const store = memoryStore();
    await store.put(panel("My microwave"));
    let seen = false;
    const fetchText = await site({ "0-x.panel.json": panel("Dryer (Dutch labels)") });
    render(
      <App
        deps={{
          deviceAi: new DeviceAi({ languageModel: undefined }),
          store,
          teach: fakeTeach(),
          ask: fakeAsk(),
          samples: () => loadSamples(fetchText),
          firstVisit: { seen: () => seen, markSeen: () => void (seen = true) },
        }}
      />,
    );
    expect(await screen.findByRole("button", { name: "My microwave" })).toBeTruthy();
    await waitFor(() => expect(seen).toBe(true));
    expect((await store.list()).length).toBe(1);
  });
});
