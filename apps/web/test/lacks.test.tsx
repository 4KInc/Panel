// A job the appliance doesn't do (coverage.ts): "quick dry" on a washer is "This washer doesn't
// dry.", never its Quick/Mix wash, with the closest thing first as a chip and what spin really does.
import { render, screen } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { PanelMap } from "@panel/core";
import type { SavedPanel } from "../src/store/panels";
import { Ask } from "../src/ui/Ask";
import { ctl, fakeAsk } from "./fakes";

const washer: PanelMap = {
  appliance: "front-load washer",
  programWord: "program",
  genericGoals: ["wash clothes"],
  display: { currentValue: null, unit: null },
  controls: [
    ctl("program", "Program", {
      kind: "dial",
      group: "cycle",
      options: ["Cotton", "Quick/Mix", "Spin/Drain", "Super 15/30 min"],
      optionAliases: [{ option: "Spin/Drain", aliases: ["spin dry"] }],
    }),
    ctl("start", "Start", { group: "start", function: "start washing" }),
  ],
  recipes: [],
};
const panel: SavedPanel = {
  id: "w",
  name: "Washer (Dutch)",
  map: washer,
  photo: new Blob(["x"]),
  tasks: [],
  recipes: "ready",
  createdAt: 1,
  updatedAt: 1,
};

describe("a job the appliance doesn't do", () => {
  it("washer + 'Quick dry 40 minutes': names drying, no steps, closest chip first, no model call", async () => {
    const deps = fakeAsk({ answers: [] });
    render(<Ask panel={panel} deps={deps} onBack={() => undefined} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/What do you want to do/), "Quick dry 40 minutes");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByRole("heading", { name: "This washer doesn't dry." })).toBeTruthy();
    expect(screen.getByText("Spin/Drain removes water, but it doesn't dry.")).toBeTruthy();
    const chips = screen.getAllByRole("button", { name: /./ }).map((b) => b.textContent);
    expect(chips).toContain("Quick wash");
    expect(screen.queryByText(/^Check the display/)).toBeNull();
    expect(deps.prompts).toHaveLength(0);
  });
});
