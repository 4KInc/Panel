// Ask states (4c): offline on the device, online without it, neither, kill switch; and the real
// Firebase Ask call against a fake on-device model with the network watched.
import { deleteApp, getApps } from "firebase/app";
import { render, screen } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { askPanel } from "../src/ask/pipeline";
import { createAskCall } from "../src/ask/services";
import { _resetFirebaseForTests, bootstrapFirebase } from "../src/firebase/app";
import { Ask } from "../src/ui/Ask";
import type { SavedPanel } from "../src/store/panels";
import { ctl, fakeAsk, fakeLanguageModel, type FakeAsk } from "./fakes";

afterEach(async () => {
  _resetFirebaseForTests();
  await Promise.all(getApps().map((a) => deleteApp(a)));
});

const panel: SavedPanel = {
  id: "p",
  name: "Hall fan",
  map: {
    appliance: "fan",
    display: { currentValue: null, unit: null },
    controls: [ctl("power", "Power", { group: "power", function: "turn the fan on or off" })],
    recipes: [
      {
        id: "on",
        goal: "turn it on",
        params: [],
        options: [],
        steps: [{ action: "press", controlId: "power" }],
      },
    ],
  },
  photo: new Blob(["x"]),
  tasks: [],
  recipes: "ready",
  createdAt: 1,
  updatedAt: 1,
};

async function ask(deps: FakeAsk) {
  render(<Ask panel={panel} deps={deps} onBack={() => undefined} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "turn it on" }));
}

describe("Ask states", () => {
  it("on-device AI + offline: answers fully and says 'Works offline'", async () => {
    await ask(fakeAsk({ device: true, online: false, answers: [{ recipeId: "on" }] }));
    expect(screen.getByText("Works offline")).toBeTruthy();
    expect((await screen.findByTestId("where")).textContent).toMatch(/^Answered on this device/);
    expect(screen.getByText("Press Power")).toBeTruthy();
  });

  it("no on-device AI + online: a cloud answer labelled 'Answered online'", async () => {
    await ask(fakeAsk({ device: false, online: true, answers: [{ recipeId: "on" }] }));
    expect((await screen.findByTestId("where")).textContent).toMatch(/^Answered online/);
    expect(screen.queryByText("Works offline")).toBeNull();
  });

  it("no on-device AI + offline: the calm screen, no guess", async () => {
    const deps = fakeAsk({ device: false, online: false, answers: [{ recipeId: "on" }] });
    await ask(deps);
    expect(
      await screen.findByText(
        "Panel needs on-device AI or an internet connection to answer. Your saved panel is safe.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("listitem", { name: /Power/ })).toBeNull();
    expect(deps.prompts).toHaveLength(0);
  });

  it("kill switch off: on-device Ask still answers", async () => {
    await ask(fakeAsk({ device: true, cloud: false, answers: [{ recipeId: "on" }] }));
    expect((await screen.findByTestId("where")).textContent).toMatch(/^Answered on this device/);
  });
});

describe("no network calls during Ask when the device model is available", () => {
  it("the real Firebase Ask call runs on the device and never fetches", async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error("network used")));
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubGlobal(
      "LanguageModel",
      fakeLanguageModel({
        availability: "available",
        promptOutputs: [JSON.stringify({ recipeId: "on" })],
      }),
    );
    const fb = bootstrapFirebase({}, "localhost");
    const r = await askPanel(panel.map, "turn it on", {
      call: createAskCall(fb),
      deviceReady: () => true,
      online: () => false,
      cloudEnabled: () => Promise.reject(new Error("must not be asked")),
      ruleToggles: () => Promise.reject(new Error("must not be fetched offline")),
    });
    expect(r.ranOn).toBe("device");
    expect(r.records[0]?.ranOn).toBe("device");
    expect(r.answer.steps).toEqual([{ controlId: "power", action: "press" }]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
