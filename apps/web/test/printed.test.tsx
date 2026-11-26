// Any appliance, any language: answers show the printed text and the English; read-aloud says the
// English and where to look. The Quick check is optional: Skip goes straight to naming.
import type { PanelMap } from "@panel/core";
import { cleanup, render, screen } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeviceAi } from "../src/ai/availability";
import { memoryStore, type SavedPanel } from "../src/store/panels";
import { App } from "../src/ui/App";
import { Ask } from "../src/ui/Ask";
import { ctl, fakeAsk, fakeTeach } from "./fakes";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** A made-up microwave labelled in Chinese, as a Scan saves it. */
function zhMicrowave(): PanelMap {
  const zh = (meaning: string, printedText: string) => ({
    printedText,
    language: "Chinese",
    meaning,
  });
  return {
    appliance: "microwave",
    display: { currentValue: null, unit: null, text: "0:00" },
    controls: [
      ctl("heat", "Heat", {
        group: "time",
        function: "set the cooking time",
        ...zh("Heat", "加热"),
      }),
      ...["0", "1", "3"].map((d) =>
        ctl(`digit_${d}`, d, { kind: "keypad_digit", group: "keypad" }),
      ),
      ctl("start", "Start", { group: "start", function: "start cooking", ...zh("Start", "开始") }),
    ],
    recipes: [
      {
        id: "heat_time",
        goal: "heat for {minutes} min {seconds} s",
        params: ["minutes", "seconds"],
        options: [],
        steps: [
          { action: "press", controlId: "heat" },
          { action: "enter_time" },
          { action: "press", controlId: "start" },
        ],
      },
    ],
  };
}

const panel = (): SavedPanel => ({
  id: "zh",
  name: "Taped-label microwave",
  map: zhMicrowave(),
  photo: new Blob(["x"]),
  tasks: [],
  recipes: "ready",
  createdAt: 1,
  updatedAt: 1,
});

describe("printed text in another language", () => {
  it("shows 加热 (Heat); reads aloud the English and where to look", async () => {
    const speak = vi.fn();
    vi.stubGlobal("speechSynthesis", {
      speak,
      cancel: vi.fn(),
      getVoices: () => [{ name: "Device", lang: "en-US", localService: true, default: true }],
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal(
      "SpeechSynthesisUtterance",
      class {
        constructor(readonly text: string) {}
      },
    );
    const deps = fakeAsk({ answers: [{ recipeId: "heat_time", minutes: 1, seconds: 30 }] });
    render(<Ask panel={panel()} deps={deps} onBack={() => undefined} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/What do you want to do/), "heat for 1:30");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    // One headline as printed; the meaning and where to look on the line below.
    expect(await screen.findByRole("heading", { name: "Press 加热" })).toBeTruthy();
    expect(screen.getByText(/^Heat · /)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Show all steps" }));
    expect(screen.getByText("Press 开始 (Start)")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Read all steps" }));
    const said = (speak.mock.calls[0]?.[0] as { text: string }).text;
    expect(said).toMatch(/^Step 1\. Press Heat \(the button marked with Chinese characters\)\./);
    expect(said).not.toMatch(/加热/);
  });
});

describe("Quick check (optional)", () => {
  it("Skip goes straight to naming; the saved map is the read, nothing confirmed", async () => {
    const store = memoryStore();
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
    await user.click(await screen.findByRole("button", { name: "Scan a new appliance" }));
    await user.upload(
      screen.getByTestId("photo-input"),
      new File([new Uint8Array([1, 2, 3])], "panel.jpg", { type: "image/jpeg" }),
    );
    expect(await screen.findByRole("heading", { name: "Quick check (optional)" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Skip" }));
    expect(await screen.findByLabelText(/^Name \(for example/)).toBeTruthy();
  });
});
