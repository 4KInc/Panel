// Two-button holds (2c): one step, both buttons ringed and numbered, the hold shown.
import { render, screen } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { PanelMap } from "@panel/core";
import type { SavedPanel } from "../src/store/panels";
import { Ask, stepNumbers } from "../src/ui/Ask";
import { ctl, fakeAsk } from "./fakes";

const washer: PanelMap = {
  appliance: "front-load washer",
  display: { currentValue: null, unit: null },
  controls: [
    ctl("spin", "Spin", {
      group: "option",
      function: "adjust spin speed",
      holdSeconds: 3,
      holdFunction: "child lock",
      holdWith: "ready_in",
    }),
    ctl("ready_in", "Ready in", {
      group: "time",
      function: "delay start timer",
      holdSeconds: 3,
      holdFunction: "child lock",
      holdWith: "spin",
    }),
    ctl("start", "Start", { group: "start", function: "start the wash" }),
  ],
  recipes: [],
};

describe("two-button holds (2c)", () => {
  it("'lock the controls': hold both together, no model call, both numbered", async () => {
    const deps = fakeAsk({});
    const panel: SavedPanel = {
      id: "w",
      name: "Washer",
      map: washer,
      photo: new Blob(["x"]),
      tasks: [],
      recipes: "ready",
      createdAt: 1,
      updatedAt: 1,
    };
    render(<Ask panel={panel} deps={deps} onBack={() => undefined} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/What do you want to do/), "lock the controls");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText(/Hold Spin and Ready in together for 3 seconds/)).toBeTruthy();
    expect(deps.prompts).toHaveLength(0);
    expect(
      stepNumbers([{ controlId: "spin", action: "hold", withId: "ready_in", seconds: 3 }]),
    ).toEqual({ spin: "1", ready_in: "" }); // one badge per step, both buttons ringed
  });
});
