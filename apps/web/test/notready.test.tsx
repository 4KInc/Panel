// 5f: before on-device AI is ready, Ask goes straight online (labelled), with no stall wait.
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
  it("goes straight to the online call: no device try, no stall, labelled online", async () => {
    const log: string[] = [];
    const t = performance.now();
    const r = await askPanel(map, "start it", env(log, { deviceLoading: () => true }), {
      callMs: 10_000,
    });
    expect(performance.now() - t).toBeLessThan(1000);
    expect(log).toEqual(["cloud"]);
    expect(r.path).toBe("cloud");
    expect(r.ranOn).toBe("cloud");
    expect(r.answer.steps.map((s) => s.controlId)).toEqual(["start"]);
  });

  it("the same when on-device AI is unavailable (no loading)", async () => {
    const log: string[] = [];
    const r = await askPanel(map, "start it", env(log));
    expect(log).toEqual(["cloud"]);
    expect(r.ranOn).toBe("cloud");
  });

  it("only on this device + still loading: 'Getting ready… about 30 s', nothing sent", async () => {
    const log: string[] = [];
    const err = await askPanel(
      map,
      "start it",
      env(log, { deviceOnly: () => true, deviceLoading: () => true }),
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
          deps={{ env: env(log, { deviceLoading: () => true }) } as never}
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
});
