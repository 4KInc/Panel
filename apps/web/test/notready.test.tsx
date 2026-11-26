// 5f/6d: before on-device AI is ready, Ask goes online (labelled), with no stall wait. While it is
// loading (not missing), Ask first waits up to 3 s for it ("Getting ready…").
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { askPanel, AskProblem, ASK_PROBLEM_COPY, type AskCall } from "../src/ask/pipeline";
import { madeUpMap } from "./fakes";

afterEach(cleanup);

const map = {
  ...madeUpMap(),
  recipes: [
    {
      id: "go",
      goal: "start it",
      params: [],
      options: [],
      steps: [{ action: "press" as const, controlId: "start" }],
    },
  ],
};
const answer =
  (ranOn: "cloud" | "device", log: string[], name: string): AskCall =>
  async () => {
    log.push(name);
    return { text: JSON.stringify({ recipeId: "go" }), ranOn, latencyMs: 5 };
  };
const env = (log: string[], over: object = {}) => ({
  call: answer("device", log, "device"),
  cloudCall: answer("cloud", log, "cloud"),
  deviceReady: () => false,
  online: () => true,
  cloudEnabled: async () => true,
  ruleToggles: async () => ({}),
  ...over,
});

describe("Ask before on-device AI is ready", () => {
  it("loading that doesn't finish: waits, then the online call, no device try, labelled online", async () => {
    const log: string[] = [];
    const waits: boolean[] = [];
    const t = performance.now();
    const r = await askPanel(map, "start it", env(log, { deviceLoading: () => true }), {
      callMs: 10_000,
      readyWaitMs: 300,
      onWaiting: (w) => waits.push(w),
    });
    expect(performance.now() - t).toBeGreaterThanOrEqual(280);
    expect(performance.now() - t).toBeLessThan(1500);
    expect(waits).toEqual([true, false]);
    expect(log).toEqual(["cloud"]);
    expect(r.path).toBe("cloud");
    expect(r.ranOn).toBe("cloud");
    expect(r.answer.steps.map((s) => s.controlId)).toEqual(["start"]);
  });

  it("loading that finishes within the wait: answered on the device, no cloud call", async () => {
    const log: string[] = [];
    const t0 = performance.now();
    const ready = () => performance.now() - t0 > 250;
    const r = await askPanel(
      map,
      "start it",
      env(log, { deviceReady: ready, deviceLoading: () => !ready() }),
    );
    expect(log).toEqual(["device"]);
    expect(r.path).toBe("device");
    expect(r.ranOn).toBe("device");
  });

  it("unavailable or downloadable (not loading): straight online, no wait", async () => {
    const log: string[] = [];
    const waits: boolean[] = [];
    const t = performance.now();
    const r = await askPanel(map, "start it", env(log), { onWaiting: (w) => waits.push(w) });
    expect(performance.now() - t).toBeLessThan(200);
    expect(waits).toEqual([]);
    expect(log).toEqual(["cloud"]);
    expect(r.ranOn).toBe("cloud");
  });

  it("only on this device + still loading: 'Getting ready… about 30 s', nothing sent", async () => {
    const log: string[] = [];
    const err = await askPanel(
      map,
      "start it",
      env(log, { deviceOnly: () => true, deviceLoading: () => true }),
      { readyWaitMs: 50 },
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AskProblem);
    expect((err as AskProblem).kind).toBe("warming");
    expect(log).toEqual([]);
  });

  it("only on this device + no on-device AI at all: the device-only note", async () => {
    const log: string[] = [];
    const err = await askPanel(
      map,
      "start it",
      env(log, { deviceOnly: () => true, deviceLoading: () => false }),
    ).catch((e: unknown) => e);
    expect((err as AskProblem).kind).toBe("device-only");
    expect(log).toEqual([]);
  });

  it("the Ask screen shows the getting-ready heading", async () => {
    const { Ask } = await import("../src/ui/Ask");
    localStorage.setItem("panel.deviceOnly", "on");
    try {
      const log: string[] = [];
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
      render(
        <Ask
          panel={panel}
          deps={
            { env: env(log, { deviceLoading: () => true }), limits: { readyWaitMs: 50 } } as never
          }
          onBack={() => undefined}
          onTeachAgain={() => undefined}
          onRename={() => undefined}
          onDelete={() => undefined}
        />,
      );
      fireEvent.input(screen.getByLabelText("What do you want to do?"), {
        target: { value: "start it" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Ask" }));
      await waitFor(() => screen.getByRole("heading", { name: "Getting ready… about 30 s" }));
      screen.getByText(ASK_PROBLEM_COPY.warming);
      expect(log).toEqual([]);
    } finally {
      localStorage.removeItem("panel.deviceOnly");
    }
  });

  it("the Ask screen says Getting ready… while it waits", async () => {
    const { Ask } = await import("../src/ui/Ask");
    const log: string[] = [];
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
    render(
      <Ask
        panel={panel}
        deps={
          { env: env(log, { deviceLoading: () => true }), limits: { readyWaitMs: 400 } } as never
        }
        onBack={() => undefined}
      />,
    );
    fireEvent.input(screen.getByLabelText("What do you want to do?"), {
      target: { value: "start it" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Getting ready…"));
    await waitFor(() => expect(log).toEqual(["cloud"]));
  });
});
