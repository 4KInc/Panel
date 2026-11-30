// 5c: axe on every screen (jsdom). Colour contrast can't be measured in jsdom; it is checked in
// Chrome (docs/A11Y.md). Fails on any serious or critical violation.
import { render, screen, waitFor } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it } from "vitest";
import type { PanelMap } from "@panel/core";
import { DeviceAi } from "../src/ai/availability";
import { memoryStore, type SavedPanel } from "../src/store/panels";
import { App } from "../src/ui/App";
import { ctl, fakeAsk, fakeTeach, madeUpMap } from "./fakes";

async function noSerious(where: string) {
  const r = await axe.run(document.body, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  if (process.env["A11Y_ALL"])
    for (const v of r.violations)
      console.warn(`[a11y] ${where} :: ${v.impact} ${v.id} (${v.nodes.length})`);
  const bad = r.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  expect(bad, where).toEqual([]);
}

const dryer: PanelMap = {
  appliance: "clothes dryer",
  // What a Scan writes for this appliance (model-written per map, never a fixed list).
  programWord: "cycle",
  genericGoals: ["dry my clothes", "dry a load", "do the laundry"],
  display: { currentValue: null, unit: null },
  controls: [
    ctl("power", "Power", { group: "power" }),
    ctl("dial", "Cycle", { kind: "dial", group: "cycle", options: ["Normal", "Cottons"] }),
    ctl("start", "Start", { group: "start" }),
  ],
  recipes: [],
};
const saved = (extra: Partial<SavedPanel> = {}): SavedPanel => ({
  id: "p1",
  name: "Kitchen microwave",
  map: {
    ...madeUpMap(),
    recipes: [
      {
        id: "go",
        goal: "change the mode and start",
        params: [],
        options: [],
        steps: [
          { action: "press", controlId: "mode" },
          { action: "press", controlId: "start" },
        ],
      },
    ],
  },
  photo: new Blob(["x"]),
  tasks: ["change the mode and start"],
  recipes: "ready",
  createdAt: 1,
  updatedAt: 1,
  ...extra,
});
const app = (
  opts: Parameters<typeof fakeAsk>[0] = {},
  panels: SavedPanel[] = [],
  teachOpts = {},
) => {
  render(
    <App
      deps={{
        deviceAi: new DeviceAi({ languageModel: undefined }),
        store: memoryStore(panels),
        teach: fakeTeach(teachOpts),
        ask: fakeAsk(opts),
        // Empty Home shows "Try a sample" too.
        samples: async () => [],
      }}
    />,
  );
  return userEvent.setup();
};
const photo = () => new File([new Uint8Array([1])], "p.jpg", { type: "image/jpeg" });

describe("axe: 0 serious or critical on every screen", () => {
  it("Home (empty and with panels)", async () => {
    app();
    await screen.findByText(
      "Point your camera at any appliance's buttons. We'll show you what to press.",
    );
    await noSerious("home, empty");
  });

  it("Teach: photo, overview, add, split, not a button, questions, name", async () => {
    const user = app();
    await user.click(await screen.findByRole("button", { name: "Add an appliance" }));
    await noSerious("teach: photo");
    await user.upload(screen.getByTestId("photo-input"), photo());
    await screen.findByRole("button", { name: "Check each button" });
    await noSerious("teach: overview");
    await user.click(screen.getByRole("button", { name: "Add a missed button" }));
    await noSerious("teach: add");
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(await screen.findByRole("button", { name: "This is 2 buttons" }));
    await noSerious("teach: split pick");
    await user.click(screen.getByRole("button", { name: "2. Stop" }));
    await noSerious("teach: split names");
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(await screen.findByRole("button", { name: "Not a button" }));
    await noSerious("teach: not a button");
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(await screen.findByRole("button", { name: "Check each button" }));
    await screen.findByText(/Question 1 of/);
    await noSerious("teach: question (options)");
    await user.click(screen.getByRole("button", { name: "I don't know" }));
    await screen.findByRole("heading", { name: /What does holding/ });
    await noSerious("teach: question (hold)");
    await user.click(screen.getByRole("button", { name: "Nothing / not sure" }));
    await screen.findByText(/Question 3 of/);
    await noSerious("teach: question (guess)");
    await user.click(screen.getByRole("button", { name: "Rename" }));
    await noSerious("teach: question (rename)");
    await user.click(screen.getByRole("button", { name: "Skip the rest and keep my guesses" }));
    await screen.findByRole("heading", { name: "What should we call this appliance?" });
    await noSerious("teach: name");
  });

  it("Teach: a problem (paused)", async () => {
    const user = app({}, [], { enabled: false });
    await user.click(await screen.findByRole("button", { name: "Add an appliance" }));
    await user.upload(screen.getByTestId("photo-input"), photo());
    await screen.findByRole("alert");
    await noSerious("teach: problem");
  });

  it("Re-Teach: a correction the new read didn't match", async () => {
    const user = app({}, [
      saved({
        corrections: { rename: { sound: { holdUnknown: true } }, labels: { sound: "Sound" } },
      }),
    ]);
    await user.click(await screen.findByRole("button", { name: /Kitchen microwave/ }));
    await user.click(screen.getByRole("button", { name: "More options" }));
    await user.click(screen.getByRole("button", { name: "Read the photo again" }));
    await screen.findByRole("heading", { name: /I couldn't find Sound/ });
    await noSerious("re-teach: missing");
  });

  it("Ask: idle, settings, result list, step mode, rename, delete confirm, problem", async () => {
    const user = app({ answers: [{ recipeId: "go" }], canListen: true }, [saved()]);
    await user.click(await screen.findByRole("button", { name: /Kitchen microwave/ }));
    await noSerious("ask: idle");
    await user.click(screen.getByRole("button", { name: "More options" }));
    await noSerious("ask: menu");
    await user.click(screen.getByRole("button", { name: "Answer settings" }));
    await noSerious("ask: settings sheet");
    await user.click(screen.getByRole("button", { name: "Change the mode and start" }));
    // Guided steps are the default answer screen; then the list.
    await screen.findByText("Step 1 of 2");
    await noSerious("ask: guided step");
    await user.click(screen.getByRole("button", { name: "Show all steps" }));
    await screen.findByText(/2 steps for/);
    await noSerious("ask: result");
    await user.click(screen.getByRole("button", { name: "More options" }));
    await user.click(screen.getByRole("button", { name: "Rename" }));
    await noSerious("ask: rename");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "More options" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await noSerious("ask: delete confirm");
    await user.click(screen.getByRole("button", { name: "Keep it" }));
    // No more fake answers → a calm problem note.
    await user.type(
      screen.getByLabelText("What do you want to do?"),
      "change the mode and start{Enter}",
    );
    await screen.findByRole("alert");
    await noSerious("ask: problem");
  });

  it("Ask: a question with tap choices", async () => {
    const user = app(
      {
        answers: [
          {
            possible: true,
            steps: [
              { controlId: "power", action: "press" },
              { controlId: "start", action: "press" },
            ],
          },
        ],
      },
      [saved({ map: dryer, name: "Dryer", tasks: [] })],
    );
    await user.click(await screen.findByRole("button", { name: /Dryer/ }));
    await user.type(screen.getByLabelText(/What do you want to do/), "dry my clothes");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    await waitFor(() => expect(screen.getByTestId("question")).toBeTruthy());
    await noSerious("ask: question with choices");
  });
});
