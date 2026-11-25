// Ask flow with mocked models (no live calls).
import type { PanelMap } from "@panel/core";
import { render, screen } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DeviceAi } from "../src/ai/availability";
import { askPanel, AskProblem } from "../src/ask/pipeline";
import { canListenOnDevice } from "../src/ask/speech";
import { memoryStore, type SavedPanel } from "../src/store/panels";
import { App } from "../src/ui/App";
import { Ask, knownSteps, stepNumbers, suggestions } from "../src/ui/Ask";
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
    expect(chips).toEqual(["reheat coffee", "make popcorn"]); // "{time}" goals aren't suggestions
    expect(suggestions(panel({ tasks: ["a", "b", "c", "d", "e", "f", "g"] }))).toHaveLength(6);
  });

  it("a recipe answer: plain steps, safety line, 'Answered on this device'", async () => {
    const ask = fakeAsk({ answers: [{ recipeId: "cook_time", minutes: 1, seconds: 30 }] });
    const user = open(ask);
    await askFor(user, "cook for 1 minute 30 seconds");
    expect(await screen.findByRole("heading", { name: /5 steps/ })).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(
      expect.arrayContaining(["Press Cook Time", "Press 1", "Press 3", "Press 0", "Press Start"]),
    );
    expect(screen.getByText("Check the display before pressing Start.")).toBeTruthy();
    expect(screen.queryByText(/Suggested steps/)).toBeNull();
    expect(screen.getByTestId("where").textContent).toBe("Answered on this device · 0.9 s");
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
    expect(await screen.findByText("Suggested steps — check the display.")).toBeTruthy();
    expect(screen.getByText("Check the display before pressing Start.")).toBeTruthy();
    expect(
      knownSteps(panel(), [
        { controlId: "ghost", action: "press" },
        { controlId: "start", action: "press" },
      ]),
    ).toEqual([{ controlId: "start", action: "press" }]);
  });

  it("nothing worked out: a plain sentence and still the safety line", async () => {
    const ask = fakeAsk({ answers: ["x", "y", "z", "w"] });
    const user = open(ask);
    await askFor(user, "fly to the moon");
    expect(
      await screen.findByRole("heading", {
        name: "I couldn't work that out for this panel. Try saying it another way, or pick one of the suggestions.",
      }),
    ).toBeTruthy();
    expect(screen.getByText("You asked: “fly to the moon”")).toBeTruthy();
    expect(document.querySelector("ol.steps")).toBeNull();
    expect(screen.getByText("Check the display before pressing Start.")).toBeTruthy();
  });

  it("an out-of-scope goal says the panel can't do it, with no steps", async () => {
    const ask = fakeAsk({ answers: [{ recipeId: "none" }, { steps: [] }] });
    const user = open(ask);
    await askFor(user, "make toast");
    expect(await screen.findByRole("heading", { name: "This panel can't do that." })).toBeTruthy();
    expect(document.querySelector("ol.steps")).toBeNull();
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
    await user.click(screen.getByRole("button", { name: "make popcorn" }));
    expect((await screen.findByTestId("where")).textContent).toMatch(/^Answered online/);
  });

  it("the mic shows only when listening is on the device", async () => {
    open(fakeAsk({ canListen: false }));
    expect(screen.queryByRole("button", { name: "Speak" })).toBeNull();
    render(<Ask panel={panel()} deps={fakeAsk({ canListen: true })} onBack={() => undefined} />);
    expect(await screen.findByRole("button", { name: "Speak" })).toBeTruthy();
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
    await user.click(await screen.findByRole("button", { name: "One step at a time" }));
    expect(screen.getByText("Step 1 of 5")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Press Cook Time" })).toBeTruthy();
    expect(screen.getByTestId("box-cook_time")).toBeTruthy();
    expect(screen.queryByTestId("box-start")).toBeNull();
    expect((screen.getByRole("button", { name: "Back" }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Step 2 of 5")).toBeTruthy();
    for (let n = 0; n < 3; n++) await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { name: "Press Start" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("Step 4 of 5")).toBeTruthy();
    expect(screen.getByText("Check the display before pressing Start.")).toBeTruthy();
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
    await screen.findByRole("heading", { name: /5 steps/ });
    expect(screen.queryByRole("button", { name: "Read all steps" })).toBeNull();
    voices = [...voices, local];
    render(<Ask panel={panel()} deps={recipeAsk()} onBack={() => undefined} />);
    const all = screen.getAllByLabelText(/What do you want to do/);
    await user.type(all[1] as HTMLElement, "cook for 1 minute 30 seconds");
    await user.click(screen.getAllByRole("button", { name: "Ask" })[1] as HTMLElement);
    await user.click(await screen.findByRole("button", { name: "Read all steps" }));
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
    await askFor(user, "dry my clothes");
    expect(
      await screen.findByText("Which Cycle setting do you want? (Normal, Delicates)"),
    ).toBeTruthy();
    expect(screen.queryByTestId("box-dial")).toBeNull();
  });
});

describe("5a: a hung on-device call never leaves a spinner", () => {
  const env = (call: AskEnvCall) => ({
    call,
    deviceReady: () => true,
    online: () => true,
    cloudEnabled: async () => false,
    ruleToggles: async () => ({}),
  });
  type AskEnvCall = Parameters<typeof askPanel>[2]["call"];

  it('a call that never returns → AskProblem "slow", and the call is aborted', async () => {
    const signals: AbortSignal[] = [];
    const hang: AskEnvCall = (_s, _p, _sc, signal) => {
      if (signal) signals.push(signal);
      return new Promise(() => undefined);
    };
    const err = await askPanel(microwave(), "cook for 1 minute", env(hang), {
      callMs: 30,
      totalMs: 100,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AskProblem);
    expect((err as AskProblem).kind).toBe("slow");
    expect(signals.length).toBeGreaterThan(0);
    expect(signals.every((s) => s.aborted)).toBe(true);
  });

  it("a slow first call is re-asked and the answer still comes back", async () => {
    let n = 0;
    const call: AskEnvCall = () => {
      n++;
      if (n === 1) return new Promise(() => undefined);
      return Promise.resolve({
        text: JSON.stringify({ recipeId: "popcorn" }),
        ranOn: "device",
        latencyMs: 5,
      });
    };
    const r = await askPanel(microwave(), "make popcorn", env(call), { callMs: 30, totalMs: 1000 });
    expect(r.answer.steps.map((s) => s.controlId)).toEqual(["popcorn"]);
  });
});
