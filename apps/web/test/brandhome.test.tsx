// The Panel mark and name in the header go back to Your appliances from any screen.
import { fireEvent, render, screen } from "@testing-library/preact";
import { describe, expect, it } from "vitest";
import { DeviceAi } from "../src/ai/availability";
import { memoryStore, type SavedPanel } from "../src/store/panels";
import { App } from "../src/ui/App";
import { fakeAsk, fakeTeach, madeUpMap } from "./fakes";

const mine: SavedPanel = {
  id: "m1",
  name: "My microwave",
  map: madeUpMap(),
  photo: new Blob(["jpeg"], { type: "image/jpeg" }),
  tasks: [],
  recipes: "ready",
  createdAt: 1,
  updatedAt: 1,
};

describe("the header mark", () => {
  it("goes back to Your appliances from an appliance", async () => {
    const store = memoryStore();
    await store.put(mine);
    render(
      <App
        deps={{
          deviceAi: new DeviceAi({ languageModel: undefined }),
          store,
          teach: fakeTeach(),
          ask: fakeAsk(),
        }}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "My microwave" }));
    expect(await screen.findByRole("heading", { name: "My microwave" })).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "Panel" }));
    expect(await screen.findByRole("heading", { name: "Your appliances" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "My microwave" })).toBeTruthy();
  });
});
