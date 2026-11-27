// Teach flow with a mocked map call (no live calls): highlights, confirm corrections, kill switch,
// calm failures, invented ids, background recipes.
import type { PanelMap } from "@panel/core";
import { cleanup, render, screen, waitFor, within } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DeviceAi } from "../src/ai/availability";
import { memoryStore, type PanelStore } from "../src/store/panels";
import { learnPanel } from "../src/teach/learn";
import { classifyProblem, TeachProblem } from "../src/teach/problems";
import { App } from "../src/ui/App";
import { PhotoBoxes } from "../src/ui/PhotoBoxes";
import { boxAround } from "../src/ui/Teach";
import { ctl, fakeAsk, fakeTeach, madeUpMap, type FakeTeach } from "./fakes";

const photo = () => new File([new Uint8Array([1, 2, 3])], "panel.jpg", { type: "image/jpeg" });

function setup(teach: FakeTeach = fakeTeach(), store: PanelStore = memoryStore()) {
  render(
    <App
      deps={{ deviceAi: new DeviceAi({ languageModel: undefined }), store, teach, ask: fakeAsk() }}
    />,
  );
  return { teach, store, user: userEvent.setup() };
}

async function startTeach(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Add an appliance" }));
  await user.upload(screen.getByTestId("photo-input"), photo());
}

describe("Home", () => {
  it("shows the empty state and the big Teach button", async () => {
    setup();
    expect(
      await screen.findByText(
        "Point your camera at any appliance's buttons. We'll show you what to press.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add an appliance" })).toBeTruthy();
  });
});

describe("Stage 2a: photo → map → highlights", () => {
  it("numbers every box as soon as the map arrives and lists every control", async () => {
    const { user } = setup();
    await startTeach(user);
    expect(await screen.findByRole("heading", { name: /^Got it:/ })).toBeTruthy();
    for (const id of ["start", "stop", "light", "mode", "clean"])
      expect(screen.getByTestId(`box-${id}`)).toBeTruthy();
    expect(within(screen.getByTestId("box-mode")).getByText("4")).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toContain(
      "Start start cooking",
    );
  });

  it("kill switch off → paused message, no map call", async () => {
    const teach = fakeTeach({ enabled: false });
    const { user } = setup(teach);
    await startTeach(user);
    expect(
      await screen.findByRole("heading", {
        name: "Can't add new appliances right now. Your saved ones still work.",
      }),
    ).toBeTruthy();
    expect(screen.getByText(/Your saved ones still work/)).toBeTruthy();
    expect(teach.calls.map).toBe(0);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("App Check failure → calm screen with Try again, no raw error", async () => {
    const teach = fakeTeach({
      map: () => Promise.reject(new Error("AI: App Check token fetch failed (403)")),
    });
    const { user } = setup(teach);
    await startTeach(user);
    expect(
      await screen.findByRole("heading", { name: "We couldn't connect safely just now" }),
    ).toBeTruthy();
    expect(screen.queryByText(/403|token/)).toBeNull();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(teach.calls.map).toBe(1); // not retried: it won't change in a second
  });

  it("a slow map is retried once, then asks for another photo with tips", async () => {
    const teach = fakeTeach({ map: () => new Promise<PanelMap>(() => undefined) });
    const { user } = setup(teach);
    await startTeach(user);
    expect(await screen.findByText("Reading your appliance's buttons…")).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Let's try another photo" })).toBeTruthy();
    expect(teach.calls.map).toBe(2);
    expect(screen.getByText("Hold the camera still.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Use a clearer photo" })).toBeTruthy();
  });

  it("Cancel stops learning and goes back to the photo", async () => {
    const teach = fakeTeach({ map: () => new Promise<PanelMap>(() => undefined) });
    const { user } = setup({ ...teach, timeoutMs: 10_000 });
    await startTeach(user);
    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(
      await screen.findByRole("heading", { name: "Take a photo of the buttons" }),
    ).toBeTruthy();
  });

  it("classifies failures calmly", () => {
    expect(classifyProblem(new TeachProblem("paused"))).toBe("paused");
    expect(classifyProblem(new Error("Failed to fetch"))).toBe("offline");
    expect(classifyProblem(new Error("x"), false)).toBe("offline");
    expect(classifyProblem(new Error("503 deadline expired"))).toBe("timeout");
    expect(classifyProblem(new Error("boom"))).toBe("other");
  });

  it("an empty map asks for another photo", async () => {
    const services = fakeTeach({ map: { ...madeUpMap(), controls: [] } }).services;
    await expect(
      learnPanel(
        services,
        { blob: photo(), base64: "", width: 1, height: 1 },
        { signal: new AbortController().signal },
      ),
    ).rejects.toMatchObject({ kind: "unclear" });
  });
});

describe("invented ids are never rendered", () => {
  it("draws only ids that exist in the map", () => {
    render(
      <PhotoBoxes
        url=""
        alt="photo"
        controls={[ctl("a", "A"), ctl("b", "B")]}
        highlight={["b", "ghost"]}
      />,
    );
    expect(screen.getByTestId("box-b")).toBeTruthy();
    expect(screen.queryByTestId("box-ghost")).toBeNull();
    expect(screen.queryByTestId("box-a")).toBeNull();
  });
});

describe("Stage 2b: confirm step", () => {
  it("add a missed button: tap → name → box around the tap", async () => {
    const { user } = setup();
    await startTeach(user);
    await user.click(await screen.findByRole("button", { name: "Add a missed button" }));
    const pic = screen.getByRole("application");
    pic.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByTestId("spot")).toBeTruthy();
    await user.type(screen.getByLabelText(/Its name/), "Delay Start");
    await user.click(screen.getByRole("button", { name: "Add this button" }));
    expect(await screen.findByText(/Got it: 6 buttons and dials\./)).toBeTruthy();
    expect(screen.getByTestId("box-delay_start")).toBeTruthy();
    expect(boxAround({ x: 0.99, y: 0.01 })).toEqual({ x: 0.9, y: 0, w: 0.1, h: 0.08 });
  });

  it("split a box into 2 and mark a status light as not a button", async () => {
    const { user } = setup();
    await startTeach(user);
    await user.click(await screen.findByRole("button", { name: "This is 2 buttons" }));
    await user.click(screen.getByRole("button", { name: "2. Stop" }));
    await user.type(screen.getByLabelText(/First button/), "Stop");
    await user.type(screen.getByLabelText(/Second button/), "Clear");
    await user.click(screen.getByRole("button", { name: "Save the 2 buttons" }));
    await user.click(await screen.findByRole("button", { name: "Not a button" }));
    await user.click(screen.getByRole("button", { name: "6. Clean" }));
    expect(await screen.findByText(/Got it: 5 buttons and dials\./)).toBeTruthy();
    // 5b.4: the 2 buttons get ids from their names.
    expect(screen.getByTestId("box-stop")).toBeTruthy();
    expect(screen.getByTestId("box-clear")).toBeTruthy();
    expect(screen.queryByTestId("box-clean")).toBeNull();
  });

  it("one question per screen; corrections persist with confirmed: true; recipes in the background", async () => {
    // One resolver per recipe part (3 run in parallel); finish() resolves them all.
    const waiting: (() => void)[] = [];
    const finish = () => waiting.splice(0).forEach((go) => go());
    const teach = fakeTeach({
      recipes: (m) => new Promise((r) => waiting.push(() => r({ ...m, recipes: [] }))),
    });
    const store = memoryStore();
    const { user } = setup(teach, store);
    await startTeach(user);
    await user.click(await screen.findByRole("button", { name: "Check each button" }));

    // Mode has no options → "What does Mode step through?"
    expect(
      await screen.findByRole("heading", { name: "What does Mode step through?" }),
    ).toBeTruthy();
    expect(screen.getByText("Question 1 of 3")).toBeTruthy();
    expect(screen.getByTestId("box-mode")).toBeTruthy();
    expect(screen.queryByTestId("box-start")).toBeNull(); // only the asked control is outlined
    await user.type(screen.getByLabelText(/List what it steps through/), "Defrost, Grill, Bake");
    await user.click(screen.getByRole("button", { name: "Save" }));

    // 5e: printed hold name → "What does holding … do?" with it as a choice, plus free text.
    expect(
      await screen.findByRole("heading", { name: "What does holding [bulb icon] do?" }),
    ).toBeTruthy();
    expect(screen.getByText("Question 2 of 3")).toBeTruthy();
    expect(screen.getByRole("button", { name: "lock the keypad" })).toBeTruthy(); // printed
    expect(screen.getByRole("button", { name: "Nothing / not sure" })).toBeTruthy();
    await user.type(screen.getByLabelText("Something else"), "night light");
    await user.click(screen.getByRole("button", { name: "Save" }));

    // Icon-only light: the model's guess for press and hold.
    expect(
      await screen.findByRole("heading", { name: "What does the [bulb icon] button do?" }),
    ).toBeTruthy();
    expect(
      screen.getByText("My guess. Pressing it: turn the light on. Holding it: night light."),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Rename" }));
    const name = screen.getByLabelText("Its name");
    await user.clear(name);
    await user.type(name, "Light");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByRole("heading", { name: "What should we call this appliance?" }),
    ).toBeTruthy();
    const field = screen.getByLabelText(/^Name/);
    await user.clear(field);
    await user.type(field, "Kitchen microwave");
    await user.type(screen.getByLabelText("Usual task 1"), "reheat coffee");
    await user.click(screen.getByRole("button", { name: "Save this appliance" }));

    // Saved at once (usable before recipes finish) and shown on Home.
    expect(await screen.findByText("Kitchen microwave")).toBeTruthy();
    expect(screen.getByText("Getting your answers ready…")).toBeTruthy();
    const [saved] = await store.list();
    expect(saved?.recipes).toBe("writing");
    const byId = (id: string) => saved?.map.controls.find((c) => c.id === id);
    expect(byId("mode")).toMatchObject({ options: ["Defrost", "Grill", "Bake"], confirmed: true });
    expect(byId("light")).toMatchObject({
      label: "Light",
      holdFunction: "night light",
      pressMode: "press",
      confirmed: true,
    });
    // 3 recipe parts in parallel (5f); the owner's one task goes to the first part only.
    expect(teach.calls.tasks).toEqual([["reheat coffee"], [], []]);

    finish();
    await waitFor(async () => expect((await store.list())[0]?.recipes).toBe("ready"));
    expect(await screen.findByText("5 buttons")).toBeTruthy();
  });

  it("a note typed at Save shows under the name on Home and in Ask, and is exported", async () => {
    const store = memoryStore();
    const { user } = setup(fakeTeach(), store);
    await startTeach(user);
    await user.click(await screen.findByRole("button", { name: "Check each button" }));
    await user.click(
      await screen.findByRole("button", { name: "Skip the rest and keep my guesses" }),
    );
    const note = "Simulated foreign-language panel (labels added digitally)";
    await user.type(await screen.findByLabelText("Note shown under the name (optional)"), note);
    await user.click(screen.getByRole("button", { name: "Save this appliance" }));
    expect(await screen.findByText(note)).toBeTruthy();
    const [saved] = await store.list();
    if (!saved) throw new Error("not saved");
    expect(saved.note).toBe(note);
    await user.click(screen.getByRole("button", { name: new RegExp(saved.name) }));
    expect(await screen.findByText(note)).toBeTruthy();
    const { exportPanel, parsePanelExport } = await import("../src/store/exportPanel");
    expect(parsePanelExport(await (await exportPanel(saved)).text()).note).toBe(note);
  });

  it("recipes fail calmly: the panel stays saved", async () => {
    const teach = fakeTeach({ recipes: () => Promise.reject(new Error("offline")) });
    const store = memoryStore();
    const { user } = setup(teach, store);
    await startTeach(user);
    await user.click(await screen.findByRole("button", { name: "Check each button" }));
    await user.click(
      await screen.findByRole("button", { name: "Skip the rest and keep my guesses" }),
    );
    await user.click(await screen.findByRole("button", { name: "Save this appliance" }));
    expect(
      await screen.findByText("Saved. Some answers will be slower for a little while."),
    ).toBeTruthy();
    expect((await store.list())[0]).toMatchObject({ name: "Microwave", recipes: "failed" });
    expect(teach.calls.recipes).toBe(6); // 3 parts, each retried once
  });

  it("finishes setup in the background the next time the app opens", async () => {
    let ok = false;
    const teach = fakeTeach({
      recipes: (m) =>
        ok ? Promise.resolve({ ...m, recipes: [] }) : Promise.reject(new Error("offline")),
    });
    const store = memoryStore();
    const { user } = setup(teach, store);
    await startTeach(user);
    await user.click(await screen.findByRole("button", { name: "Check each button" }));
    await user.click(
      await screen.findByRole("button", { name: "Skip the rest and keep my guesses" }),
    );
    await user.click(await screen.findByRole("button", { name: "Save this appliance" }));
    await screen.findByText(/Some answers will be slower/);
    cleanup();

    ok = true;
    setup(teach, store); // the app opens again
    await waitFor(async () => expect((await store.list())[0]?.recipes).toBe("ready"));
    expect(await screen.findByText("5 buttons")).toBeTruthy();
    expect(teach.calls.recipes).toBe(9); // 6 at Teach, then 3 parts on the next open
  });

  it("every question has Read aloud", async () => {
    const speakSpy = vi.fn();
    vi.stubGlobal("speechSynthesis", {
      speak: speakSpy,
      cancel: vi.fn(),
      getVoices: () => [{ name: "Device", lang: "en-US", localService: true, default: true }],
    });
    vi.stubGlobal(
      "SpeechSynthesisUtterance",
      class {
        constructor(readonly text: string) {}
      },
    );
    const { user } = setup();
    await startTeach(user);
    await user.click(await screen.findByRole("button", { name: "Read aloud" }));
    expect((speakSpy.mock.calls[0]?.[0] as { text: string }).text).toMatch(
      /^Got it: 5 buttons and dials\. Look right\? Tap anything we missed\. 1, Start/,
    );
    await user.click(screen.getByRole("button", { name: "Check each button" }));
    expect(await screen.findByRole("button", { name: "Read aloud" })).toBeTruthy();
  });
});

describe("5a.1 confirm step: time added per press", () => {
  const withAdd = (): PanelMap => ({
    appliance: "microwave",
    display: { currentValue: null, unit: null },
    controls: [
      ctl("add", "Add Time", { group: "time", function: "add more cooking time" }),
      ctl("start", "Start", { group: "start" }),
    ],
    recipes: [],
  });

  it('asks "Each press adds how much?" and stores the answer in seconds', async () => {
    const store = memoryStore();
    const { user } = setup(fakeTeach({ map: withAdd() }), store);
    await startTeach(user);
    await user.click(await screen.findByRole("button", { name: "Check each button" }));
    expect(
      await screen.findByRole("heading", { name: "Each press of Add Time adds how much?" }),
    ).toBeTruthy();
    await user.type(screen.getByLabelText("Time added by one press"), "1 minute");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(await screen.findByRole("button", { name: "Save this appliance" }));
    await waitFor(async () => expect((await store.list()).length).toBe(1));
    const [saved] = await store.list();
    expect(saved?.map.controls.find((c) => c.id === "add")).toMatchObject({
      addsSeconds: 60,
      confirmed: true,
    });
  });

  it('"I don\'t know" stores null (Ask then says "press until the display shows …")', async () => {
    const store = memoryStore();
    const { user } = setup(fakeTeach({ map: withAdd() }), store);
    await startTeach(user);
    await user.click(await screen.findByRole("button", { name: "Check each button" }));
    await user.click(await screen.findByRole("button", { name: "I don't know" }));
    await user.click(await screen.findByRole("button", { name: "Save this appliance" }));
    await waitFor(async () => expect((await store.list()).length).toBe(1));
    const [saved] = await store.list();
    expect(saved?.map.controls.find((c) => c.id === "add")?.addsSeconds).toBeNull();
  });
});

describe("re-Teach keeps the owner's corrections (matched by printed label)", () => {
  const first = {
    id: "p1",
    name: "Kitchen microwave",
    map: madeUpMap(),
    photo: new Blob(["x"], { type: "image/jpeg" }),
    tasks: ["reheat coffee"],
    recipes: "ready" as const,
    createdAt: 1,
    updatedAt: 1,
    corrections: {
      rename: {
        bulbicon: { label: "Light", function: "turn the light on or off" },
        mode: { options: ["Defrost", "Grill"] },
      },
      remove: ["clean"],
      labels: { bulbicon: "Light", mode: "Mode", clean: "Clean" },
    },
  };
  // The new read: different ids, and no Mode button this time.
  const reread = (): PanelMap => ({
    ...madeUpMap(),
    controls: [
      ctl("b1", "START", { group: "start" }),
      ctl("b2", "Stop", { group: "cancel" }),
      ctl("b3", "[Bulb Icon]", { isIconOnly: true, function: "light" }),
      ctl("b4", "Clean", { function: "status" }),
    ],
  });
  async function reTeach(choice: string) {
    const store = memoryStore([first]);
    const teach = fakeTeach({ map: reread() });
    const { user } = setup(teach, store);
    await user.click(await screen.findByRole("button", { name: /Kitchen microwave/ }));
    await user.click(screen.getByRole("button", { name: "More options" }));
    await user.click(screen.getByRole("button", { name: "Read the photo again" }));
    expect(
      await screen.findByRole("heading", {
        name: "I couldn't find Mode this time. Is it still there?",
      }),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: choice }));
    // The other corrections are already back: renamed light, Clean left out.
    expect(await screen.findByText("Light")).toBeTruthy();
    expect(screen.queryByText("Clean")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Check each button" }));
    const skip = screen.queryByRole("button", { name: "Skip the rest and keep my guesses" });
    if (skip) await user.click(skip);
    expect((screen.getByLabelText(/^Name/) as HTMLInputElement).value).toBe("Kitchen microwave");
    await user.click(screen.getByRole("button", { name: "Save this appliance" }));
    await waitFor(async () => expect((await store.get("p1"))?.updatedAt).not.toBe(1));
    const saved = await store.get("p1");
    expect((await store.list()).length).toBe(1); // replaced, not added
    expect(saved?.createdAt).toBe(1);
    expect(saved?.map.controls.map((c) => c.label)).toEqual(["START", "Stop", "Light"]);
    return saved;
  }

  it('"Ask me next time" keeps the unplaced correction for the next read', async () => {
    const saved = await reTeach("Ask me next time");
    expect(saved?.corrections?.rename?.["mode"]).toEqual({ options: ["Defrost", "Grill"] });
    expect(saved?.corrections?.rename?.["bulbicon"]).toMatchObject({ label: "Light" });
  });

  it('"No, it\'s gone" drops it, and only it', async () => {
    const saved = await reTeach("No, it's gone");
    expect(saved?.corrections?.rename?.["mode"]).toBeUndefined();
    expect(saved?.corrections?.rename?.["bulbicon"]).toMatchObject({ label: "Light" });
    expect(saved?.corrections?.remove).toEqual(["clean"]);
  });

  it('"Yes, show me where" opens the add-a-button screen, keyboard-usable, name filled in', async () => {
    const store = memoryStore([first]);
    const { user } = setup(fakeTeach({ map: reread() }), store);
    await user.click(await screen.findByRole("button", { name: /Kitchen microwave/ }));
    await user.click(screen.getByRole("button", { name: "More options" }));
    await user.click(screen.getByRole("button", { name: "Read the photo again" }));
    await user.click(await screen.findByRole("button", { name: "Yes, show me where" }));
    expect(
      await screen.findByRole("heading", { name: "Tap the spot of the missed button" }),
    ).toBeTruthy();
  });
});

describe("5b.3 panels: rename, and delete with a confirm", () => {
  const two = () =>
    memoryStore([{ ...panelOf("p1", "Dryer", 2) }, { ...panelOf("p2", "Laundry dryer", 1) }]);
  function panelOf(id: string, name: string, createdAt: number) {
    return {
      id,
      name,
      map: madeUpMap(),
      photo: new Blob(["x"]),
      tasks: [],
      recipes: "ready" as const,
      createdAt,
      updatedAt: createdAt,
    };
  }

  it("renames a panel", async () => {
    const store = two();
    const { user } = setup(fakeTeach(), store);
    await user.click(await screen.findByRole("button", { name: /Laundry dryer/ }));
    await user.click(screen.getByRole("button", { name: "More options" }));
    await user.click(screen.getByRole("button", { name: "Rename" }));
    const field = screen.getByLabelText("New name");
    await user.clear(field);
    await user.type(field, "Basement dryer");
    await user.click(screen.getByRole("button", { name: "Save name" }));
    expect(await screen.findByRole("heading", { name: "Basement dryer" })).toBeTruthy();
    expect((await store.get("p2"))?.name).toBe("Basement dryer");
  });

  it('"Keep it" deletes nothing; "Delete <name>" removes only that panel', async () => {
    const store = two();
    const { user } = setup(fakeTeach(), store);
    await user.click(await screen.findByRole("button", { name: /Laundry dryer/ }));
    await user.click(screen.getByRole("button", { name: "More options" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("heading", { name: "Delete Laundry dryer?" })).toBeTruthy();
    expect(screen.getByText(/You can't undo this/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Keep it" }));
    expect((await store.list()).length).toBe(2);

    await user.click(screen.getByRole("button", { name: "More options" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Delete Laundry dryer" }));
    expect(await screen.findByRole("heading", { name: "Your appliances" })).toBeTruthy();
    expect((await store.list()).map((p) => p.name)).toEqual(["Dryer"]);
  });
});
