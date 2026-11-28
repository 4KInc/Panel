// Ask flow with mocked models (no live calls).
import type { PanelMap } from "@panel/core";
import { render, screen } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DeviceAi } from "../src/ai/availability";
import { askPanel, AskProblem } from "../src/ask/pipeline";
import { canListenOnDevice, installVoiceInput, voiceStatus } from "../src/ask/speech";
import { memoryStore, type SavedPanel } from "../src/store/panels";
import { App } from "../src/ui/App";
import { Ask, knownSteps, stepNumbers } from "../src/ui/Ask";
import { suggestionChips } from "../src/ui/suggest";
import { ctl, fakeAsk, fakeTeach, type FakeAsk } from "./fakes";

/** A made-up microwave with a keypad and two recipes. */
function microwave(): PanelMap {
  return {
    appliance: "microwave",
    display: { currentValue: null, unit: null },
    controls: [
      ctl("cook_time", "Cook Time", { group: "time", function: "set cooking time" }),
      ...["0", "1", "3"].map((d) =>
        ctl(`digit_${d}`, d, { kind: "keypad_digit", group: "keypad" }),
      ),
      ctl("start", "Start", { group: "start", function: "start cooking" }),
      ctl("popcorn", "Popcorn", { group: "cycle", function: "cook popcorn" }),
    ],
    recipes: [
      {
        id: "cook_time",
        goal: "cook for {minutes} minutes",
        params: ["minutes", "seconds"],
        options: [],
        steps: [
          { action: "press", controlId: "cook_time" },
          { action: "enter_time" },
          { action: "press", controlId: "start" },
        ],
      },
      {
        id: "popcorn",
        goal: "make popcorn",
        params: [],
        options: [],
        steps: [{ action: "press", controlId: "popcorn" }],
      },
    ],
  };
}
const panel = (extra: Partial<SavedPanel> = {}): SavedPanel => ({
  id: "p1",
  name: "Kitchen microwave",
  map: microwave(),
  photo: new Blob(["x"]),
  tasks: ["reheat coffee"],
  recipes: "ready",
  createdAt: 1,
  updatedAt: 1,
  ...extra,
});

function open(ask: FakeAsk, p = panel()) {
  render(<Ask panel={p} deps={ask} onBack={() => undefined} />);
  return userEvent.setup();
}
async function askFor(user: ReturnType<typeof userEvent.setup>, goal: string) {
  await user.type(screen.getByLabelText(/What do you want to do/), goal);
  await user.click(screen.getByRole("button", { name: "Ask" }));
}

describe("Ask screen (4a)", () => {
  it("opens from Home and shows the goal box and suggestions, own tasks first", async () => {
    const store = memoryStore([panel()]);
    render(
      <App
        deps={{
          deviceAi: new DeviceAi({ languageModel: undefined }),
          store,
          teach: fakeTeach(),
          ask: fakeAsk(),
        }}
      />,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Kitchen microwave/ }));
    expect(screen.getByLabelText(/What do you want to do/)).toBeTruthy();
    const chips = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(chips).toEqual(["Reheat coffee", "Make popcorn"]); // "{time}" goals aren't suggestions
    const p = panel({ tasks: ["a", "b", "c", "d", "e", "f", "g"] });
    expect(suggestionChips(p.map, p.tasks)).toHaveLength(4);
  });

  it("a recipe answer: plain steps, safety line, 'Answered on this device'", async () => {
    const ask = fakeAsk({ answers: [{ recipeId: "cook_time", minutes: 1, seconds: 30 }] });
    const user = open(ask);
    await askFor(user, "cook for 1 minute 30 seconds");
    // Guided steps are the default answer screen; the list is one tap away.
    await user.click(await screen.findByRole("button", { name: "Show all steps" }));
    expect(await screen.findByRole("heading", { name: /5 steps/ })).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(
      expect.arrayContaining(["Press Cook Time", "Press 1", "Press 3", "Press 0", "Press Start"]),
    );
    expect(screen.getByText("Check the display before pressing Start.")).toBeTruthy();
    expect(screen.queryByText(/Suggested steps/)).toBeNull();
    expect(screen.getByTestId("where").textContent).toBe("Instant · offline-ready");
    // Tap the chip: what it means, with the time it took.
    expect(
      screen.getByText("Answered on your device in 0.9 s. Nothing was sent anywhere."),
    ).toBeTruthy();
  });

  it("a compose answer carries the fallback label; invented ids are never shown", async () => {
    const ask = fakeAsk({
      answers: [
        { recipeId: "none" },
        {
          steps: [
            { controlId: "popcorn", action: "press" },
            { controlId: "start", action: "press" },
          ],
        },
      ],
    });
    const user = open(ask);
    await askFor(user, "warm up some snacks");
    await screen.findByRole("button", { name: "Next" });
    // "Suggested steps" and the safety note are one line, on the step that presses Start.
    expect(screen.queryByText("Suggested steps — check the display.")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(
      screen.getByText("Suggested steps: check the display before pressing Start."),
    ).toBeTruthy();
    expect(
      knownSteps(panel(), [
        { controlId: "ghost", action: "press" },
        { controlId: "start", action: "press" },
      ]),
    ).toEqual([{ controlId: "start", action: "press" }]);
  });

  it("nothing worked out: a plain sentence and no safety line (nothing to press)", async () => {
    const ask = fakeAsk({ answers: ["x", "y", "z", "w"] });
    const user = open(ask);
    await askFor(user, "fly to the moon");
    expect(
      await screen.findByRole("heading", {
        name: "I couldn't work that out. Try saying it another way, or tap a suggestion.",
      }),
    ).toBeTruthy();
    expect(screen.getByText("You asked: “fly to the moon”")).toBeTruthy();
    expect(document.querySelector("ol.steps")).toBeNull();
    expect(screen.queryByText(/^Check the display/)).toBeNull();
  });

  it("an out-of-scope goal says the panel can't do it, with no steps", async () => {
    const ask = fakeAsk({ answers: [{ recipeId: "none" }, { steps: [] }] });
    const user = open(ask);
    await askFor(user, "make toast");
    // "This microwave can't make toast." plus up to 3 things it can do, one tap each.
    expect(
      await screen.findByRole("heading", { name: /^This .+ can't make toast\.$/ }),
    ).toBeTruthy();
    expect(document.querySelector("ol.steps")).toBeNull();
    const tries = screen.getByRole("group", { name: "Try:" });
    expect(tries.querySelectorAll("button").length).toBeGreaterThan(0);
    expect(tries.querySelectorAll("button").length).toBeLessThanOrEqual(3);
  });

  it("no steps left after the rules never shows a blank answer", async () => {
    // The model offers only an unasked timed button: R2 drops it, nothing is left.
    const ask = fakeAsk({
      answers: [{ recipeId: "none" }, { steps: [{ controlId: "cook_time", action: "press" }] }],
    });
    const user = open(ask);
    await askFor(user, "make it louder");
    expect(await screen.findByRole("heading", { name: /couldn't work that out/ })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /“make it louder”/ })).toBeNull();
    expect(document.querySelector("ol.steps")).toBeNull();
  });

  it("cloud answers say 'Answered online'", async () => {
    const ask = fakeAsk({ device: false, answers: [{ recipeId: "popcorn" }] });
    const user = open(ask);
    await user.click(screen.getByRole("button", { name: "Make popcorn" }));
    expect((await screen.findByTestId("where")).textContent).toMatch(/^Answered online/);
  });

  it("the mic shows only when listening is on the device", async () => {
    open(fakeAsk({ canListen: false }));
    expect(screen.queryByRole("button", { name: "Speak" })).toBeNull();
    render(<Ask panel={panel()} deps={fakeAsk({ canListen: true })} onBack={() => undefined} />);
    expect(await screen.findByRole("button", { name: "Speak" })).toBeTruthy();
  });

  it('5b.5 "Download voice input" installs the pack from a click; then the mic shows', async () => {
    let ready = false;
    const install = vi.fn(async () => (ready = true));
    const deps = {
      ...fakeAsk(),
      voice: {
        status: async () => (ready ? ("available" as const) : ("downloadable" as const)),
        install,
      },
    };
    render(<Ask panel={panel()} deps={deps} onBack={() => undefined} />);
    const user = userEvent.setup();
    expect(screen.queryByRole("button", { name: "Speak" })).toBeNull(); // not local yet
    await user.click(await screen.findByRole("button", { name: "Download voice input" }));
    expect(install).toHaveBeenCalledOnce();
    expect(await screen.findByRole("button", { name: "Speak" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Download voice input" })).toBeNull();
  });

  it("a failed download keeps the mic hidden and says so", async () => {
    const deps = {
      ...fakeAsk(),
      voice: { status: async () => "downloadable" as const, install: async () => false },
    };
    render(<Ask panel={panel()} deps={deps} onBack={() => undefined} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Download voice input" }));
    expect(await screen.findByText(/Voice input couldn't download/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Speak" })).toBeNull();
  });

  it("voice status and install use processLocally and only the browser's own pack", async () => {
    expect(await voiceStatus()).toBe("unavailable");
    const available = vi.fn(async () => "downloadable");
    const install = vi.fn(async () => true);
    const Rec = Object.assign(function Rec() {}, { available, install });
    Object.defineProperty(Rec.prototype, "processLocally", {
      get: () => false,
      configurable: true,
    });
    vi.stubGlobal("SpeechRecognition", Rec);
    expect(await voiceStatus()).toBe("downloadable");
    available.mockResolvedValue("available");
    expect(await installVoiceInput()).toBe(true);
    expect(install).toHaveBeenCalledWith({ langs: ["en-US"], processLocally: true });
    available.mockResolvedValue("unavailable");
    expect(await voiceStatus()).toBe("unavailable");
    vi.unstubAllGlobals();
  });

  it("on-device listening check: needs processLocally and an installed pack", async () => {
    expect(await canListenOnDevice()).toBe(false);
    const available = vi.fn(async () => "available");
    const Rec = Object.assign(function Rec() {}, { available });
    Object.defineProperty(Rec.prototype, "processLocally", {
      get: () => false,
      configurable: true,
    });
    vi.stubGlobal("SpeechRecognition", Rec);
    expect(await canListenOnDevice()).toBe(true);
    expect(available).toHaveBeenCalledWith({ langs: ["en-US"], processLocally: true });
    available.mockResolvedValueOnce("downloadable");
    expect(await canListenOnDevice()).toBe(false);
  });
});

describe("askPanel states", () => {
  const map = microwave();
  it("no on-device AI and offline → calm problem, no call", async () => {
    const ask = fakeAsk({ device: false, online: false, answers: [{ recipeId: "popcorn" }] });
    await expect(askPanel(map, "make popcorn", ask.env)).rejects.toMatchObject({
      kind: "needs-ai",
    });
    expect(ask.prompts).toHaveLength(0);
  });
  it("kill switch off: no cloud fallback, but on-device still answers", async () => {
    const cloudOnly = fakeAsk({ device: false, cloud: false, answers: [{ recipeId: "popcorn" }] });
    await expect(askPanel(map, "make popcorn", cloudOnly.env)).rejects.toBeInstanceOf(AskProblem);
    const device = fakeAsk({
      device: true,
      cloud: false,
      online: false,
      answers: [{ recipeId: "popcorn" }],
    });
    const r = await askPanel(map, "make popcorn", device.env);
    expect(r.ranOn).toBe("device");
    expect(r.answer.steps).toEqual([{ controlId: "popcorn", action: "press" }]);
  });
  it("a failed call is a calm problem", async () => {
    const ask = fakeAsk({ answers: [] });
    await expect(askPanel(map, "make popcorn", ask.env)).rejects.toMatchObject({ kind: "failed" });
  });
});

describe("Ask result (4b): highlights, step mode, read-aloud", () => {
  const recipeAsk = () =>
    fakeAsk({ answers: [{ recipeId: "cook_time", minutes: 1, seconds: 30 }] });

  it("overview: numbered outlines on step controls only, numbers shared by repeated controls", async () => {
    const user = open(recipeAsk());
    await askFor(user, "cook for 1 minute 30 seconds");
    await user.click(await screen.findByRole("button", { name: "Show all steps" }));
    await screen.findByRole("heading", { name: /5 steps/ });
    expect(screen.getByTestId("box-cook_time").textContent).toBe("1");
    expect(screen.getByTestId("box-start").textContent).toBe("5");
    expect(screen.queryByTestId("box-popcorn")).toBeNull();
    expect(
      stepNumbers([
        { controlId: "a", action: "press" },
        { controlId: "b", action: "press" },
        { controlId: "a", action: "press" },
      ]),
    ).toEqual({ a: "1, 3", b: "2" });
  });

  it("step mode: one step per screen with Next / Back and only that control outlined", async () => {
    const user = open(recipeAsk());
    await askFor(user, "cook for 1 minute 30 seconds");
    // Guided steps open by default (no "One step at a time" tap needed).
    expect(await screen.findByText("Step 1 of 5")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Press Cook Time" })).toBeTruthy();
    expect(screen.getByTestId("box-cook_time")).toBeTruthy();
    expect(screen.queryByTestId("box-start")).toBeNull();
    expect((screen.getByRole("button", { name: "Back" }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Step 2 of 5")).toBeTruthy();
    for (let n = 0; n < 3; n++) await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { name: "Press Start" })).toBeTruthy();
    // The safety note sits on the step that presses Start.
    expect(screen.getByText("Check the display before pressing Start.")).toBeTruthy();
    // The last step says Done instead of Next.
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("Step 4 of 5")).toBeTruthy();
    expect(screen.queryByText("Check the display before pressing Start.")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Show all steps" }));
    expect(screen.getByRole("heading", { name: /5 steps/ })).toBeTruthy();
  });

  it("step mode is the default on phones", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("max-width") }));
    const user = open(recipeAsk());
    await askFor(user, "cook for 1 minute 30 seconds");
    expect(await screen.findByText("Step 1 of 5")).toBeTruthy();
  });

  it("read aloud uses a local voice; hidden when there is none", async () => {
    const speakSpy = vi.fn();
    const local = { name: "Device", lang: "en-US", localService: true, default: false };
    let voices: object[] = [{ name: "Online", lang: "en-US", localService: false, default: true }];
    vi.stubGlobal("speechSynthesis", { speak: speakSpy, cancel: vi.fn(), getVoices: () => voices });
    vi.stubGlobal(
      "SpeechSynthesisUtterance",
      class {
        voice: unknown = null;
        constructor(readonly text: string) {}
      },
    );
    const user = open(recipeAsk());
    await askFor(user, "cook for 1 minute 30 seconds");
    await user.click(await screen.findByRole("button", { name: "Show all steps" }));
    await screen.findByRole("heading", { name: /5 steps/ });
    expect(screen.queryByRole("button", { name: "Read aloud" })).toBeNull();
    voices = [...voices, local];
    render(<Ask panel={panel()} deps={recipeAsk()} onBack={() => undefined} />);
    const all = screen.getAllByLabelText(/What do you want to do/);
    await user.type(all[1] as HTMLElement, "cook for 1 minute 30 seconds");
    await user.click(screen.getAllByRole("button", { name: "Ask" })[1] as HTMLElement);
    await user.click(
      (await screen.findAllByRole("button", { name: "Show all steps" }))[0] as HTMLElement,
    );
    await user.click(await screen.findByRole("button", { name: "Read aloud" }));
    const u = speakSpy.mock.calls[0]?.[0] as { text: string; voice: unknown };
    expect(u.voice).toBe(local);
    expect(u.text).toMatch(
      /^Step 1\. Press Cook Time\..*Check the display before pressing Start\.$/,
    );
  });
});

describe("5a.2 a dropped dial step comes back as one short question", () => {
  it("shows and reads the question; the dial is not outlined", async () => {
    const dryer: PanelMap = {
      appliance: "clothes dryer",
      programWord: "cycle",
      genericGoals: ["dry my clothes", "dry a load"],
      display: { currentValue: null, unit: null },
      controls: [
        ctl("dial", "Cycle", {
          kind: "dial",
          group: "cycle",
          options: ["Normal", "Delicates"],
        }),
        ctl("start", "Start", { group: "start" }),
      ],
      recipes: [],
    };
    const ask = fakeAsk({
      answers: [
        { recipeId: "none" },
        {
          possible: true,
          steps: [
            { controlId: "dial", action: "turn_to", until: "Cycle" },
            { controlId: "start", action: "press" },
          ],
        },
      ],
    });
    const user = open(ask, panel({ map: dryer, name: "Dryer" }));
    // Names the dial: a vague "dry my clothes" is asked up front instead (vague.test.tsx).
    await askFor(user, "dry a load using the dial");
    expect(await screen.findByText("Which cycle should the dial be on?")).toBeTruthy();
    expect(screen.queryByTestId("box-dial")).toBeNull();
    // Tapping a printed position adds the dial step (first: this panel has no Power step).
    await user.click(screen.getByRole("button", { name: "Delicates" }));
    expect(screen.queryByText("Which cycle should the dial be on?")).toBeNull();
    expect(await screen.findByText("Turn Cycle to Delicates")).toBeTruthy();
  });
});

describe("a hung on-device call: cloud when online, a fresh device try when offline", () => {
  type Call = Parameters<typeof askPanel>[2]["call"];
  const hang: Call = () => new Promise(() => undefined);
  const answers = (ranOn: "device" | "cloud", log: string[], name: string): Call => {
    const queue = [{ recipeId: "popcorn" }];
    return () => {
      log.push(name);
      const next = queue.shift() ?? { recipeId: "popcorn" };
      return Promise.resolve({ text: JSON.stringify(next), ranOn, latencyMs: 5 });
    };
  };
  const env = (call: Call, extra: Partial<Parameters<typeof askPanel>[2]> = {}) => ({
    call,
    deviceReady: () => true,
    online: () => true,
    cloudEnabled: async () => true,
    ruleToggles: async () => ({}),
    ...extra,
  });
  const limits = { callMs: 20, totalMs: 200 };

  it("online: the hung call is aborted and the same goal is answered in the cloud", async () => {
    const signals: AbortSignal[] = [];
    const log: string[] = [];
    const r = await askPanel(
      microwave(),
      "make popcorn",
      env(
        (_s, _p, _sc, signal) => {
          if (signal) signals.push(signal);
          return new Promise(() => undefined);
        },
        { cloudCall: answers("cloud", log, "cloud") },
      ),
      limits,
    );
    expect(r.path).toBe("cloud-after-timeout");
    expect(r.ranOn).toBe("cloud"); // → "Answered online"
    expect(r.answer.steps.map((s) => s.controlId)).toEqual(["popcorn"]);
    expect(log).toEqual(["cloud"]);
    expect(signals.length).toBeGreaterThan(0);
    expect(signals.every((s) => s.aborted)).toBe(true);
  });

  it("online but the kill switch is off: no cloud; a fresh device try instead", async () => {
    let n = 0;
    const log: string[] = [];
    const flaky: Call = (...a) => (n++ === 0 ? hang(...a) : answers("device", log, "device")(...a));
    const r = await askPanel(
      microwave(),
      "make popcorn",
      env(flaky, { cloudEnabled: async () => false, cloudCall: answers("cloud", log, "cloud") }),
      limits,
    );
    expect(r.path).toBe("device-retry");
    expect(log).toEqual(["device"]);
  });

  it("offline: one more try on a fresh device session answers", async () => {
    let n = 0;
    const log: string[] = [];
    const flaky: Call = (...a) => (n++ === 0 ? hang(...a) : answers("device", log, "device")(...a));
    const r = await askPanel(
      microwave(),
      "make popcorn",
      env(flaky, { online: () => false, cloudCall: answers("cloud", log, "cloud") }),
      limits,
    );
    expect(r.path).toBe("device-retry");
    expect(r.ranOn).toBe("device");
    expect(r.answer.steps.map((s) => s.controlId)).toEqual(["popcorn"]);
  });

  it('offline and the retry hangs too → "slow" (That took too long)', async () => {
    const err = await askPanel(
      microwave(),
      "make popcorn",
      env(hang, { online: () => false }),
      limits,
    )
      .then(() => null)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AskProblem);
    expect((err as AskProblem).kind).toBe("slow");
  });

  it("the Ask screen shows a cloud answer after a hang with the online label", async () => {
    const log: string[] = [];
    const ask = fakeAsk({ answers: [] });
    const p = panel();
    render(
      <Ask
        panel={p}
        deps={{
          ...ask,
          env: env(hang, { cloudCall: answers("cloud", log, "cloud") }),
          limits,
        }}
        onBack={() => undefined}
      />,
    );
    const user = userEvent.setup();
    await askFor(user, "make popcorn");
    expect(await screen.findByText("Press Popcorn")).toBeTruthy();
    expect(screen.getByTestId("where").textContent).toMatch(/online/i);
  });
});
