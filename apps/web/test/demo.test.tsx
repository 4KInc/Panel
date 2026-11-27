// Debug "Reset demo state" (dev server ?reset-demo only), and no step controls on screens with no
// steps (couldn't-find, can't-do).
import { render, screen, waitFor } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { DeviceAi } from "../src/ai/availability";
import { memoryStore, type SavedPanel } from "../src/store/panels";
import { App } from "../src/ui/App";
import { Ask } from "../src/ui/Ask";
import { ctl, fakeAsk, fakeTeach } from "./fakes";

const panel = (id: string, name: string, lastGoal?: string): SavedPanel => ({
  id,
  name,
  map: {
    appliance: "air fryer",
    display: { currentValue: null, unit: null },
    controls: [ctl("go", "Start Pause", { group: "start", function: "start or pause cooking" })],
    recipes: [],
  },
  photo: new Blob(["x"]),
  tasks: [],
  recipes: "ready",
  createdAt: 1,
  updatedAt: 1,
  ...(lastGoal ? { lastGoal } : {}),
});

const STEP_CONTROLS = /^(Read all steps|Show all steps|One step at a time|Read aloud)$/;

describe("Reset demo state (debug only)", () => {
  it("clears 'Last time' on every appliance and keeps them all", async () => {
    const store = memoryStore([panel("a", "Air fryer", "keep warm"), panel("b", "Oven")]);
    const deps = {
      deviceAi: new DeviceAi({ languageModel: undefined }),
      store,
      teach: fakeTeach(),
      ask: fakeAsk(),
    };
    render(<App deps={{ ...deps, resetDemo: true }} />);
    expect(await screen.findByText("Last time: “keep warm”")).toBeTruthy();
    await userEvent.setup().click(screen.getByRole("button", { name: "Reset demo state" }));
    expect(await screen.findByText("Demo state reset. Your appliances are kept.")).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(/Last time/)).toBeNull());
    const left = await store.list();
    expect(left.map((p) => p.name).sort()).toEqual(["Air fryer", "Oven"]);
    expect(left.every((p) => p.lastGoal === undefined)).toBe(true);
  });

  it("is not offered without the flag (the deployed site, the judge build)", async () => {
    const deps = {
      deviceAi: new DeviceAi({ languageModel: undefined }),
      store: memoryStore([panel("a", "Air fryer", "x")]),
      teach: fakeTeach(),
      ask: fakeAsk(),
    };
    render(<App deps={deps} />);
    await screen.findByText("Air fryer");
    expect(screen.queryByRole("button", { name: "Reset demo state" })).toBeNull();
  });
});

describe("no step controls without steps", () => {
  it("can't-do and couldn't-find show no read-aloud or step-list buttons", async () => {
    for (const [goal, answers] of [
      ["make toast", [{ possible: false, steps: [] }]],
      ["keep warm", []],
    ] as const) {
      const { unmount } = render(
        <Ask
          panel={panel("a", "Air fryer")}
          deps={fakeAsk({ answers: [...answers] })}
          onBack={() => undefined}
        />,
      );
      const user = userEvent.setup();
      await user.type(screen.getByLabelText(/What do you want to do/), goal);
      await user.click(screen.getByRole("button", { name: "Ask" }));
      await screen.findByRole("heading", { level: 3 });
      const names = screen.getAllByRole("button").map((b) => b.textContent?.trim() ?? "");
      expect(
        names.filter((n) => STEP_CONTROLS.test(n)),
        goal,
      ).toEqual([]);
      unmount();
    }
  });
});
