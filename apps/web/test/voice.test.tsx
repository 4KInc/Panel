// Voice input: on-device recognition only, the words live in the box, a pause asks.
import { act, render, screen } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { listen, speechTag, voiceStatus, type Listening } from "../src/ask/speech";
import type { SavedPanel } from "../src/store/panels";
import { Ask } from "../src/ui/Ask";
import { ctl, fakeAsk } from "./fakes";

/** A fake browser recognizer: records its settings; the test feeds it words. */
class FakeRec {
  static last: FakeRec | null = null;
  static available = vi.fn(
    async (o: { langs: string[]; processLocally: boolean }): Promise<string> =>
      o.processLocally ? "available" : "unavailable",
  );
  static install = vi.fn(
    async (o: { langs: string[]; processLocally: boolean }) => o.processLocally,
  );
  lang = "";
  #local = false;
  // An accessor, so "processLocally" is on the prototype as in Chrome.
  get processLocally() {
    return this.#local;
  }
  set processLocally(v: boolean) {
    this.#local = v;
  }
  interimResults = false;
  continuous = false;
  started = false;
  stopped = false;
  onresult: ((e: { results: { transcript: string }[][] }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() {
    FakeRec.last = this;
  }
  start() {
    this.started = true;
  }
  stop() {
    this.stopped = true;
    this.onend?.();
  }
  say(...parts: string[]) {
    this.onresult?.({ results: parts.map((p) => [{ transcript: p }]) });
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  FakeRec.last = null;
});

const panel = (): SavedPanel => ({
  id: "p1",
  name: "Kitchen microwave",
  map: {
    appliance: "microwave",
    display: { currentValue: null, unit: null },
    controls: [ctl("start", "Start", { group: "start" })],
    recipes: [],
  },
  photo: new Blob(["x"]),
  tasks: [],
  recipes: "ready",
  createdAt: 1,
  updatedAt: 1,
});

describe("speech (on the device only)", () => {
  it("recognition language follows the answer language, English by default", () => {
    expect(speechTag()).toBe("en-US");
    expect(speechTag("nl")).toBe("nl-NL");
    expect(speechTag("ja")).toBe("ja-JP");
    expect(speechTag("xx")).toBe("en-US");
  });

  it("available, downloadable, unavailable: asks for the language's own pack, processLocally", async () => {
    vi.stubGlobal("SpeechRecognition", FakeRec);
    FakeRec.available.mockResolvedValueOnce("available");
    expect(await voiceStatus("nl")).toBe("available");
    expect(FakeRec.available).toHaveBeenLastCalledWith({ langs: ["nl-NL"], processLocally: true });
    FakeRec.available.mockResolvedValueOnce("downloadable");
    expect(await voiceStatus("nl")).toBe("downloadable");
    FakeRec.available.mockResolvedValueOnce("unavailable");
    expect(await voiceStatus("nl")).toBe("unavailable");
    vi.unstubAllGlobals();
    expect(await voiceStatus("nl")).toBe("unavailable"); // no recognizer at all
  });

  it("listens locally, passes the words as heard, and stops after a pause", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("SpeechRecognition", FakeRec);
    const words: string[] = [];
    const s = listen("nl", (w) => words.push(w), 1000);
    const r = FakeRec.last as FakeRec;
    expect([r.lang, r.processLocally, r.interimResults, r.started]).toEqual([
      "nl-NL",
      true,
      true,
      true,
    ]);
    r.say("snel");
    r.say("snel", " drogen");
    expect(r.stopped).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(r.stopped).toBe(true);
    expect(await s.result).toBe("snel drogen");
    expect(words).toEqual(["snel", "snel drogen"]);
  });

  it("no recognizer: resolves empty, never throws", async () => {
    expect(await listen().result).toBe("");
  });
});

describe("the mic on the Ask screen", () => {
  function fakeListen() {
    let words: (w: string) => void = () => undefined;
    let finish: (w: string) => void = () => undefined;
    const fn = vi.fn((_lang: string, onWords: (w: string) => void): Listening => {
      words = onWords;
      const result = new Promise<string>((r) => (finish = r));
      let heard = "";
      return {
        result,
        stop: () => finish(heard),
        // test hooks
        ...{ hear: (w: string) => ((heard = w), words(w)) },
      } as Listening;
    });
    return {
      fn,
      hear: (w: string) => {
        const s = fn.mock.results.at(-1)?.value as unknown as { hear: (w: string) => void };
        s.hear(w);
      },
      pause: (w: string) => finish(w),
    };
  }

  it("is a labelled toggle; says Listening, shows the words live, asks after a pause", async () => {
    const mic = fakeListen();
    const deps = { ...fakeAsk({ canListen: true }), listen: mic.fn };
    render(<Ask panel={panel()} deps={deps} onBack={() => undefined} />);
    const user = userEvent.setup();
    const button = await screen.findByRole("button", { name: "Speak" });
    expect(button.getAttribute("aria-pressed")).toBe("false");
    await user.click(button);
    expect(mic.fn).toHaveBeenCalledWith("en", expect.any(Function));
    const stop = screen.getByRole("button", { name: "Stop listening and ask" });
    expect(stop.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("mic-status").textContent).toBe("Listening…");
    expect(screen.getAllByText("Listening…").length).toBeGreaterThan(1); // visible too
    await act(() => mic.hear("heat for"));
    const box = screen.getByLabelText("What do you want to do?") as HTMLInputElement;
    expect(box.value).toBe("heat for");
    await act(() => mic.pause("heat for 1:30"));
    expect(await screen.findByText(/You asked|steps for|couldn't/)).toBeTruthy();
    expect(screen.getByTestId("mic-status").textContent).toBe("Stopped");
  });

  it("a second tap stops listening and asks with what was heard", async () => {
    const mic = fakeListen();
    const deps = { ...fakeAsk({ canListen: true }), listen: mic.fn };
    render(<Ask panel={panel()} deps={deps} onBack={() => undefined} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Speak" }));
    await act(() => mic.hear("start"));
    await user.click(screen.getByRole("button", { name: "Stop listening and ask" }));
    expect(await screen.findByRole("button", { name: "Speak" })).toBeTruthy();
    expect(mic.fn).toHaveBeenCalledTimes(1);
  });

  it("hidden when on-device speech isn't available", async () => {
    render(<Ask panel={panel()} deps={fakeAsk({ canListen: false })} onBack={() => undefined} />);
    await act(async () => undefined);
    expect(screen.queryByRole("button", { name: "Speak" })).toBeNull();
  });
});
