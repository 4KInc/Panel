// Ambiguous goals (2h): one short question with the panel's own cycles as chips; a tap asks again
// with that cycle. Units (2e): the converted value is said in the step.
import { render, screen } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { PanelMap } from "@panel/core";
import type { SavedPanel } from "../src/store/panels";
import { Ask } from "../src/ui/Ask";
import { ctl, fakeAsk } from "./fakes";

const dryer: PanelMap = {
  appliance: "dryer",
  // What a Scan writes for this appliance (model-written per map, never a fixed list).
  programWord: "cycle",
  genericGoals: ["dry my clothes", "dry a load", "do the laundry"],
  display: { currentValue: null, unit: null },
  controls: [
    ctl("normal", "Normal", { group: "cycle", function: "normal dry cycle" }),
    ctl("delicates", "Delicates", { group: "cycle", function: "gentle dry cycle" }),
    ctl("start", "Start", { group: "start", function: "start drying" }),
  ],
  recipes: [],
};
const panel = (map: PanelMap): SavedPanel => ({
  id: "d",
  name: "Dryer",
  map,
  photo: new Blob(["x"]),
  tasks: [],
  recipes: "ready",
  createdAt: 1,
  updatedAt: 1,
});

async function askFor(goal: string, map: PanelMap, answers: unknown[] = []) {
  const deps = fakeAsk({ answers });
  render(<Ask panel={panel(map)} deps={deps} onBack={() => undefined} />);
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(/What do you want to do/), goal);
  await user.click(screen.getByRole("button", { name: "Ask" }));
  return { user, deps };
}

describe("vague goals ask one question (2h)", () => {
  it("'dry my clothes': Which cycle? with the panel's cycles; a tap asks again with it", async () => {
    const { user, deps } = await askFor("dry my clothes", dryer, [
      {
        possible: true,
        steps: [
          { controlId: "delicates", action: "press" },
          { controlId: "start", action: "press" },
        ],
      },
    ]);
    // Only the question: no "I couldn't work that out", no safety line.
    expect(await screen.findByRole("heading", { name: "Which cycle?" })).toBeTruthy();
    expect(screen.getByText("Pick one and I'll show you the steps.")).toBeTruthy();
    expect(screen.queryByText(/couldn't work/)).toBeNull();
    expect(screen.queryByText(/^Check the display/)).toBeNull();
    expect(deps.prompts).toHaveLength(0); // asked in code, no model call
    expect(screen.queryByText(/Press/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Delicates" }));
    // The echo is the person's words plus the choice.
    expect(await screen.findByText("To dry my clothes, Delicates")).toBeTruthy();
    expect(await screen.findByText(/Press Delicates/)).toBeTruthy();
    expect(deps.prompts[0]).toMatch(/dry my clothes, Delicates/);
  });
});

describe("units (2e)", () => {
  it("68 °F on a °C thermostat is set as 20 °C and says so", async () => {
    const thermo: PanelMap = {
      appliance: "thermostat",
      display: { currentValue: 21, unit: "°C" },
      controls: [
        ctl("dial", "", { kind: "dial", group: "temperature", function: "adjust temperature" }),
      ],
      recipes: [],
    };
    await askFor("set it to 68 degrees Fahrenheit", thermo, [
      { possible: true, steps: [{ controlId: "dial", action: "turn_to" }] },
    ]);
    expect(await screen.findByText(/20°C \(68 °F\)/)).toBeTruthy();
    expect(screen.queryByText(/68\s*°C/)).toBeNull();
  });
});
