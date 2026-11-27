// Never substitute a control: "keep warm" on an air fryer with no keep-warm button says so (no
// model call, never Start/Pause), the person taps the button on the photo, only a crop is sent
// once, the button is added as confirmed, and the question is answered again.
import { render, screen, waitFor } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PanelMap } from "@panel/core";
import { Ask, type AskDeps } from "../src/ui/Ask";
import { learnSpot, type TeachServices } from "../src/teach/learn";
import type { SavedPanel } from "../src/store/panels";
import { ctl, fakeAsk } from "./fakes";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const fryer: PanelMap = {
  appliance: "air fryer",
  // The usual jobs a Scan writes for this appliance (model-written per map, never a fixed list).
  usualJobs: ["keep warm", "preheat", "dehydrate"],
  display: { currentValue: null, unit: null },
  controls: [
    ctl("t_up", "", { kind: "arrow_up", group: "temperature", function: "temperature up" }),
    ctl("go", "", { group: "start", function: "start pause", icon: "play pause" }),
  ],
  recipes: [],
};

const panel: SavedPanel = {
  id: "f",
  name: "Air fryer (EU, 2nd look)",
  map: fryer,
  photo: new Blob(["x"], { type: "image/jpeg" }),
  tasks: [],
  recipes: "ready",
  createdAt: 1,
  updatedAt: 1,
};

const withWarm: PanelMap = {
  ...fryer,
  controls: [
    ...fryer.controls,
    ctl("keep_warm", "Keep Warm", {
      group: "mode",
      function: "keep food warm",
      confirmed: true,
      box: { x: 0.45, y: 0.45, w: 0.1, h: 0.1 },
    }),
  ],
};

const LINE =
  "I couldn't find a keep warm button on this air fryer. If you can see it, tap it on the photo.";

async function askKeepWarm(deps: AskDeps, onMapChange = vi.fn()) {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:photo");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  render(<Ask panel={panel} deps={deps} onBack={() => undefined} onMapChange={onMapChange} />);
  const user = userEvent.setup();
  await user.type(screen.getByRole("textbox", { name: "What do you want to do?" }), "keep warm");
  await user.click(screen.getByRole("button", { name: "Ask" }));
  // The answer's heading takes focus first (for screen readers); then the photo can be used.
  await waitFor(() => expect(document.activeElement?.tagName).toBe("H3"));
  return user;
}

describe("no matching control → no substitute (web)", () => {
  it("says it couldn't find it, asks no model, and never shows Start/Pause", async () => {
    // The model would press Start/Pause as a stand-in; it must not be asked.
    const deps = fakeAsk({
      answers: [{ possible: true, steps: [{ controlId: "go", action: "press" }] }],
    });
    await askKeepWarm({ ...deps, spot: vi.fn() });
    expect((await screen.findByRole("heading", { level: 3 })).textContent).toBe(LINE);
    expect(deps.prompts).toHaveLength(0);
    expect(screen.queryByText(/Press/)).toBeNull();
    // Nothing marked yet: nothing to send.
    expect(
      (screen.getByRole("button", { name: "Check this spot" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByText("Only this small part of the photo is sent, once.")).toBeTruthy();
    const r = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(
      r.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => v.id),
    ).toEqual([]);
  });

  it("tap the photo → one look → the button is added and the answer uses it", async () => {
    const deps = fakeAsk({
      answers: [{ possible: true, steps: [{ controlId: "go", action: "press" }] }],
    });
    const spot = vi.fn(async () => withWarm);
    const onMapChange = vi.fn();
    const user = await askKeepWarm({ ...deps, spot }, onMapChange);
    await screen.findByText(LINE);
    const photo = screen.getByRole("application", {
      name: "Photo. Tap where the button is, or use the arrow keys to move the marker.",
    });
    photo.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByTestId("spot")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Check this spot" }));
    expect(spot).toHaveBeenCalledTimes(1);
    expect(spot.mock.calls[0]?.slice(2, 4)).toEqual([{ x: 0.5, y: 0.5 }, "keep warm"]);
    expect(onMapChange).toHaveBeenCalledWith(withWarm);
    // Answered again with the new button, even though the model still says Start/Pause.
    expect(await screen.findByText(/Keep Warm/)).toBeTruthy();
    expect(screen.queryByText(LINE)).toBeNull();
  });

  it("nothing seen at the spot: says so and keeps the old map", async () => {
    const deps = fakeAsk({});
    const onMapChange = vi.fn();
    const user = await askKeepWarm({ ...deps, spot: async () => null }, onMapChange);
    await screen.findByText(LINE);
    screen.getByRole("application").focus();
    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("button", { name: "Check this spot" }));
    expect(
      await screen.findByText("We couldn't see a button there. Try tapping right on it."),
    ).toBeTruthy();
    expect(onMapChange).not.toHaveBeenCalled();
  });

  it("can't look (kill switch off): a calm line, nothing sent", async () => {
    const services: TeachServices = {
      cloudEnabled: async () => false,
      appCheckReady: () => true,
      mapPhoto: vi.fn(),
      writeRecipes: vi.fn(),
      lookAtSpot: vi.fn(),
    };
    await expect(
      learnSpot(services, fryer, panel.photo, { x: 0.5, y: 0.5 }, "keep warm", {
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({ kind: "paused" });
    expect(services.lookAtSpot).not.toHaveBeenCalled();
    const user = await askKeepWarm({
      ...fakeAsk({}),
      spot: (m, p, at, fn, signal) => learnSpot(services, m, p, at, fn, { signal }),
    });
    await screen.findByText(LINE);
    screen.getByRole("application").focus();
    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("button", { name: "Check this spot" }));
    expect(
      await screen.findByText("Can't take a closer look right now. Please try again later."),
    ).toBeTruthy();
  });

  it("only the crop around the spot is sent, and the button lands where it is in the photo", async () => {
    vi.stubGlobal("createImageBitmap", async () => ({ width: 1000, height: 800, close() {} }));
    const drawn: number[][] = [];
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: (...a: unknown[]) => drawn.push(a.slice(1) as number[]) }),
      toBlob: (cb: (b: Blob) => void, type: string) => cb(new Blob(["jpg"], { type })),
    };
    const realCreate = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) =>
      tag === "canvas" ? (canvas as unknown as HTMLCanvasElement) : realCreate(tag),
    );
    const sent: { width: number; height: number; prompt: string }[] = [];
    const services: TeachServices = {
      cloudEnabled: async () => true,
      appCheckReady: () => true,
      mapPhoto: vi.fn(),
      writeRecipes: vi.fn(),
      async lookAtSpot(crop, prompt) {
        sent.push({ width: crop.width, height: crop.height, prompt });
        return {
          ...fryer,
          controls: [ctl("keep_warm", "Keep Warm", { box: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 } })],
        };
      },
    };
    const next = await learnSpot(services, fryer, panel.photo, { x: 0.5, y: 0.5 }, "keep warm", {
      signal: new AbortController().signal,
    });
    // 30% of the shorter side (240 px), centred on the tap: never the whole photo.
    expect(sent).toHaveLength(1);
    expect([sent[0]?.width, sent[0]?.height]).toEqual([240, 240]);
    expect(drawn[0]?.slice(0, 4)).toEqual([380, 280, 240, 240]);
    expect(sent[0]?.prompt).toMatch(/"keep warm" button/);
    const added = next?.controls.find((c) => c.id === "keep_warm");
    expect(added).toMatchObject({ confirmed: true });
    expect(added?.box.x).toBeCloseTo(0.44);
    expect(added?.box.w).toBeCloseTo(0.12);
  });
});
