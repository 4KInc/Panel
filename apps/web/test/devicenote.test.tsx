// 5f: the calm note on Home when there's no on-device AI, and its help sheet.
import { cleanup, render, screen } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it } from "vitest";
import type { DeviceAiState } from "../src/ai/availability";
import { noteFor } from "../src/ui/DeviceHelp";
import { Home } from "../src/ui/Home";

afterEach(() => {
  cleanup();
  localStorage.removeItem("panel.deviceNoteDismissed");
});

const show = (kind: DeviceAiState["kind"]) =>
  render(
    <Home
      panels={[]}
      onTeach={() => undefined}
      onOpen={() => undefined}
      device={{ kind } as DeviceAiState}
    />,
  );

describe("no on-device AI note", () => {
  it("shows the cloud note when the browser can't run on-device AI", () => {
    show("unsupported");
    screen.getByText(/This browser can't run Panel's on-device AI, so answers come from the cloud/);
    screen.getByText(/Everything else works the same/);
    screen.getByRole("button", { name: "How to turn on on-device AI →" });
  });

  it("says 'not set up yet' when it could be downloaded", () => {
    expect(noteFor({ kind: "downloadable" })).toMatch(/isn't set up in this browser yet/);
  });

  it("is quiet when on-device AI is ready, loading or being checked", () => {
    for (const kind of ["ready", "warming", "checking"] as const)
      expect(noteFor({ kind } as DeviceAiState)).toBeNull();
    expect(noteFor({ kind: "downloading", progress: 0.5 })).toBeNull();
    show("ready");
    expect(screen.queryByText(/answers come from the cloud/)).toBeNull();
  });

  it("opens a short help sheet: Chrome desktop, the flags, on-device-internals, the download", async () => {
    show("unsupported");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "How to turn on on-device AI →" }));
    const h = screen.getByRole("heading", { name: "Turn on on-device AI" });
    expect(document.activeElement).toBe(h);
    screen.getByText(/Chrome on a computer/);
    screen.getByText("#optimization-guide-on-device-model");
    screen.getByText("#prompt-api-for-gemini-nano");
    screen.getByText("chrome://on-device-internals");
    screen.getByText("Get on-device AI");
    const r = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual(
      [],
    );
  });

  it("can be dismissed, and stays dismissed", async () => {
    show("unsupported");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByText(/answers come from the cloud/)).toBeNull();
    cleanup();
    show("unsupported");
    expect(screen.queryByText(/answers come from the cloud/)).toBeNull();
  });
});
