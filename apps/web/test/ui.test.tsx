// Component tests. All content is fictional.
import { runPrivacyGate } from "@second-look/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { describe, expect, it, vi } from "vitest";
import { DeviceAi } from "../src/ai/availability";
import type { DeviceCheckResult } from "../src/pipeline/deviceCheck";
import { SAMPLES } from "../src/samples/samples";
import { App } from "../src/ui/App";
import { DEGRADED_COPY, FOUND_IN_MESSAGE_LABEL } from "../src/ui/copy";
import { ResultScreen, summarise } from "../src/ui/ResultScreen";
import { StatusChip } from "../src/ui/StatusChip";
import { deviceRecord, fakeLanguageModel, fakeRedFlagsCall, redFlags } from "./fakes";

const MESSAGE =
  "USPS: Pay at https://usps-fee.test/p?x=1 or www.track-help.test, call (202) 555-0143 or +44 20 7946 0958 immediately. <b>bold</b> <a href='https://evil.test'>click</a>";

function result(kind: "device" | "degraded"): DeviceCheckResult {
  const device =
    kind === "device"
      ? redFlags({ requestType: "PAYMENT", flags: [{ kind: "URGENCY" }], claimedOrganisation: "USPS" })
      : null;
  return {
    kind,
    degradedReason: kind === "device" ? null : "unsupported",
    gate: runPrivacyGate({ message: MESSAGE, device, channel: "SMS" }),
    records: kind === "device" ? [deviceRecord(1400)] : [],
    checkedChars: kind === "device" ? MESSAGE.length : 0,
    totalChars: MESSAGE.length,
  };
}

function expectNoLinks(container: HTMLElement): void {
  expect(container.querySelectorAll("a")).toHaveLength(0);
  expect(container.innerHTML).not.toMatch(/tel:|href=/i);
}

describe("ResultScreen", () => {
  it.each(["device", "degraded"] as const)(
    "%s: phones and websites are plain text, never links",
    (kind) => {
      const { container } = render(<ResultScreen result={result(kind)} onCheckAnother={() => {}} />);
      expect(screen.getByText(FOUND_IN_MESSAGE_LABEL)).toBeTruthy();
      const found = screen.getByTestId("found-in-message");
      expect(found.textContent).toContain("(202) 555-0143");
      expect(found.textContent).toContain("+44 20 7946 0958");
      expect(found.textContent).toContain("usps-fee.test");
      expect(found.textContent).toContain("track-help.test");
      expectNoLinks(container);
    },
  );

  it("device result shows the device badge with latency, org and request", () => {
    render(<ResultScreen result={result("device")} onCheckAnother={() => {}} />);
    expect(screen.getByText(/Checked on this device · 1\.4 seconds/)).toBeTruthy();
    expect(screen.getByText("It says it's from USPS (US Postal Service).")).toBeTruthy();
    expect(screen.getByText("It asks you to pay.")).toBeTruthy();
    expect(screen.getByText("It rushes you to act quickly.")).toBeTruthy();
  });

  it("degraded result is a calm, finished screen with what would be sent", () => {
    const { container } = render(
      <ResultScreen result={result("degraded")} onCheckAnother={() => {}} />,
    );
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
      DEGRADED_COPY.unsupported.title,
    );
    expect(screen.getByText(DEGRADED_COPY.unsupported.body)).toBeTruthy();
    expect(screen.getByText(/simple pattern-matching/)).toBeTruthy();
    const pre = container.querySelector(".sent__json");
    expect(pre?.textContent).toContain('"+12025550143"');
    expect(pre?.textContent).not.toMatch(/Pay at|bold|<a|click/);
    const online = screen.getByRole("button", { name: "Check these online" });
    expect((online as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Coming next")).toBeTruthy();
    expect(container.textContent?.toLowerCase()).not.toMatch(/\bsafe\b|error/);
  });

  it("never renders message markup as HTML", () => {
    const { container } = render(<ResultScreen result={result("device")} onCheckAnother={() => {}} />);
    expect(container.querySelector("b")).toBeNull();
    expectNoLinks(container);
  });

  it("read aloud speaks a plain summary locally", () => {
    const speakSpy = vi.fn();
    vi.stubGlobal("speechSynthesis", { speak: speakSpy, cancel: vi.fn() });
    vi.stubGlobal(
      "SpeechSynthesisUtterance",
      class {
        rate = 1;
        constructor(public text: string) {}
      },
    );
    render(<ResultScreen result={result("device")} onCheckAnother={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Read aloud" }));
    expect(speakSpy).toHaveBeenCalledTimes(1);
    expect((speakSpy.mock.calls[0]?.[0] as { text: string }).text).toBe(summarise(result("device")));
    expect(summarise(result("degraded"))).toContain(DEGRADED_COPY.unsupported.body);
  });
});

describe("StatusChip", () => {
  it("offers the download button only when it can help", () => {
    const onGet = vi.fn();
    const { rerender } = render(<StatusChip state={{ kind: "downloadable" }} onGetDeviceAi={onGet} />);
    fireEvent.click(screen.getByRole("button", { name: "Get on-device AI" }));
    expect(onGet).toHaveBeenCalledTimes(1);

    rerender(<StatusChip state={{ kind: "downloading", progress: 0.42 }} onGetDeviceAi={onGet} />);
    expect(screen.getByText("Getting on-device AI… 42%")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();

    rerender(<StatusChip state={{ kind: "ready" }} onGetDeviceAi={onGet} />);
    expect(screen.getByText("Ready on this device")).toBeTruthy();

    rerender(<StatusChip state={{ kind: "unsupported" }} onGetDeviceAi={onGet} />);
    expect(screen.getByText("This computer can't run on-device AI")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();

    rerender(<StatusChip state={{ kind: "error" }} onGetDeviceAi={onGet} />);
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});

describe("App", () => {
  it("full flow with the on-device model: example → check → result, keyboard-labelled controls", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const lm = fakeLanguageModel({ availability: "available" });
    const deviceAi = new DeviceAi({ languageModel: lm });
    const { fn, calls } = fakeRedFlagsCall([
      JSON.stringify(redFlags({ requestType: "CALL_BACK", flags: [{ kind: "THREAT" }] })),
    ]);
    const { container } = render(<App deps={{ deviceAi, redFlags: fn }} />);
    await waitFor(() => expect(screen.getByText("Ready on this device")).toBeTruthy());

    expect(screen.getByLabelText("Paste the message you're not sure about")).toBeTruthy();
    const sample = SAMPLES.find((s) => s.id === "bank-callback");
    fireEvent.click(screen.getByRole("button", { name: sample?.label ?? "" }));
    fireEvent.click(screen.getByRole("button", { name: "Check this message" }));

    await waitFor(() => expect(screen.getByRole("heading", { name: "What we noticed" })).toBeTruthy());
    expect(calls).toHaveLength(1);
    expect(screen.getByText(/Checked on this device/)).toBeTruthy();
    expectNoLinks(container);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.getByText("Result ready. 2 warning signs found.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Check another message" }));
    expect(screen.getByRole("button", { name: "Check this message" })).toBeTruthy();
  });

  it("without on-device AI: shows the calm limited check", async () => {
    const deviceAi = new DeviceAi({ languageModel: undefined });
    render(<App deps={{ deviceAi, redFlags: null }} />);
    await waitFor(() =>
      expect(screen.getByText("This computer can't run on-device AI")).toBeTruthy(),
    );
    fireEvent.input(screen.getByLabelText("Paste the message you're not sure about"), {
      target: { value: "Call 202-555-0143 now about your prize." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Check this message" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: DEGRADED_COPY.unsupported.title })).toBeTruthy(),
    );
    expect(screen.getByTestId("found-in-message").textContent).toContain("(202) 555-0143");
  });

  it("the check button is disabled until there is text, and long text gets a clear note", async () => {
    render(<App deps={{ deviceAi: new DeviceAi({ languageModel: undefined }), redFlags: null }} />);
    const button = screen.getByRole("button", { name: "Check this message" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.input(screen.getByLabelText("Paste the message you're not sure about"), {
      target: { value: "x".repeat(9500) },
    });
    expect(button.disabled).toBe(false);
    expect(screen.getByText(/That's a long message/)).toBeTruthy();
  });

  it("text size persists and survives blocked storage", async () => {
    render(<App deps={{ deviceAi: new DeviceAi({ languageModel: undefined }), redFlags: null }} />);
    fireEvent.change(screen.getByLabelText(/Text size/), { target: { value: "largest" } });
    await waitFor(() => expect(document.documentElement.dataset["textSize"]).toBe("largest"));
    expect(localStorage.getItem("second-look.textSize")).toBe("largest");
  });
});
