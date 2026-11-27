// Photo quality (2b): a blurry, dark or glared photo is said before the Scan; a cut-off panel after.
import { render, screen } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { DeviceAi } from "../src/ai/availability";
import { memoryStore } from "../src/store/panels";
import { App } from "../src/ui/App";
import { fakeAsk, fakeTeach, madeUpMap } from "./fakes";

const photo = () => new File([new Uint8Array([1, 2, 3])], "panel.jpg", { type: "image/jpeg" });

async function start(teach: ReturnType<typeof fakeTeach>) {
  render(
    <App
      deps={{
        deviceAi: new DeviceAi({ languageModel: undefined }),
        store: memoryStore(),
        teach,
        ask: fakeAsk(),
      }}
    />,
  );
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Add an appliance" }));
  await user.upload(screen.getByTestId("photo-input"), photo());
  return user;
}

describe("photo quality (2b)", () => {
  it("a blurry photo: said before any Scan, with a new photo or use it anyway", async () => {
    const teach = { ...fakeTeach(), check: async () => "blurry" as const };
    const user = await start(teach);
    expect(
      await screen.findByText(
        "Hmm, the labels are hard to read. Try again a little closer, straight on.",
      ),
    ).toBeTruthy();
    expect(teach.calls.map).toBe(0);
    await user.click(screen.getByRole("button", { name: "Use this photo anyway" }));
    expect(await screen.findByRole("heading", { name: /^Got it:/ })).toBeTruthy();
    expect(teach.calls.map).toBe(1);
  });

  it("a fine photo goes straight to the Scan", async () => {
    const teach = { ...fakeTeach(), check: async () => null };
    await start(teach);
    expect(await screen.findByRole("heading", { name: /^Got it:/ })).toBeTruthy();
    expect(screen.queryByText(/cut off/)).toBeNull();
  });

  it("controls cut off at the edge: said with the map", async () => {
    const teach = fakeTeach({ map: { ...madeUpMap(), cutOff: true } });
    await start(teach);
    expect(await screen.findByText(/Some buttons may be cut off at the edge/)).toBeTruthy();
  });
});
