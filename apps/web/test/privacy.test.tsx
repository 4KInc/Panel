// The stall fallback's cloud request carries text only (goal + saved map), never the photo; and
// "Keep my questions on this device" turns the cloud off completely.
import type * as FirebaseAi from "firebase/ai";
import { render, screen } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sent: { params: Record<string, unknown>; request: unknown }[] = [];
vi.mock("firebase/ai", async (importOriginal) => {
  const real = await importOriginal<typeof FirebaseAi>();
  return {
    ...real,
    getGenerativeModel: (_ai: unknown, params: Record<string, unknown>) => ({
      generateContent: async (request: unknown) => {
        sent.push({ params, request });
        return {
          response: {
            text: () => JSON.stringify({ recipeId: "popcorn" }),
            inferenceSource: "in_cloud",
          },
        };
      },
    }),
  };
});

const { askPanel, AskProblem } = await import("../src/ask/pipeline");
const { createAskCall } = await import("../src/ask/services");
const { Ask } = await import("../src/ui/Ask");
const { loadDeviceOnly } = await import("../src/ui/settings");
const { fakeAsk, ctl } = await import("./fakes");
import type { PanelMap } from "@panel/core";
import type { FirebaseServices } from "../src/firebase/app";

const map: PanelMap = {
  appliance: "microwave",
  display: { currentValue: null, unit: null },
  controls: [
    ctl("popcorn", "Popcorn", { group: "cycle" }),
    ctl("start", "Start", { group: "start" }),
  ],
  recipes: [
    {
      id: "popcorn",
      goal: "make popcorn",
      params: [],
      options: [],
      steps: [{ action: "press", controlId: "popcorn" }],
    },
  ],
};
const hang = () => new Promise<never>(() => undefined);
const fb = { ai: {} } as unknown as FirebaseServices;
const limits = { callMs: 20, totalMs: 200 };
const env = (extra = {}) => ({
  call: hang,
  cloudCall: createAskCall(fb, "askFallback"),
  deviceReady: () => true,
  online: () => true,
  cloudEnabled: async () => true,
  ruleToggles: async () => ({}),
  ...extra,
});

beforeEach(() => {
  sent.length = 0;
  localStorage.clear();
});

describe("stall fallback payload", () => {
  it("sends the goal and the saved map as text only: no image part, no photo bytes", async () => {
    const r = await askPanel(map, "make popcorn", env(), limits);
    expect(r.path).toBe("cloud-after-timeout");
    expect(sent.length).toBeGreaterThan(0);
    for (const { params, request } of sent) {
      expect(params["mode"]).toBe("prefer_in_cloud");
      // A plain string prompt: no parts array, so no inlineData / fileData part can be in it.
      expect(typeof request).toBe("string");
      const all = JSON.stringify({
        request,
        system: (params["inCloudParams"] as { systemInstruction?: unknown })?.systemInstruction,
      });
      expect(all).not.toMatch(/inlineData|fileData|image\/|data:image|base64/i);
      expect(request as string).toContain("make popcorn");
    }
  });
});

describe('"Keep my questions on this device"', () => {
  it('on: a stall never goes to the cloud; one fresh device try, then "That took too long"', async () => {
    const err = await askPanel(map, "make popcorn", env({ deviceOnly: () => true }), limits).catch(
      (e: unknown) => e,
    );
    expect(sent).toEqual([]);
    expect(err).toBeInstanceOf(AskProblem);
    expect((err as InstanceType<typeof AskProblem>).kind).toBe("slow");
  });

  it("on, with no on-device AI: no cloud answer either; a plain note", async () => {
    const err = await askPanel(
      map,
      "make popcorn",
      env({ deviceReady: () => false, deviceOnly: () => true }),
      limits,
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AskProblem);
    expect((err as InstanceType<typeof AskProblem>).kind).toBe("device-only");
    expect(sent).toEqual([]);
  });

  it("is off by default, lives on the Ask screen's settings sheet, and is remembered", async () => {
    const panel = {
      id: "p1",
      name: "Kitchen microwave",
      map,
      photo: new Blob(["x"]),
      tasks: [],
      recipes: "ready" as const,
      createdAt: 1,
      updatedAt: 1,
    };
    render(<Ask panel={panel} deps={fakeAsk()} onBack={() => undefined} />);
    const user = userEvent.setup();
    expect(loadDeviceOnly()).toBe(false);
    await user.click(screen.getByRole("button", { name: "More options" }));
    await user.click(screen.getByRole("button", { name: "Answer settings" }));
    const box = screen.getByRole("checkbox", { name: "Keep my questions on this device" });
    expect((box as HTMLInputElement).checked).toBe(false);
    expect(
      screen.getByText("If your device is busy, you'll be asked to try again instead."),
    ).toBeTruthy();
    await user.click(box);
    expect(loadDeviceOnly()).toBe(true);
  });
});
