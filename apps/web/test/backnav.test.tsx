// Back from an appliance returns to where the person was in the list, with that appliance's card in
// view and focused: by the app's own "Your appliances" link and by the browser's Back button.
import { render, screen, waitFor } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeviceAi } from "../src/ai/availability";
import { memoryStore, type SavedPanel } from "../src/store/panels";
import { App } from "../src/ui/App";
import { ctl, fakeAsk, fakeTeach } from "./fakes";

const panel = (i: number): SavedPanel => ({
  id: `p${i}`,
  name: `Appliance ${i}`,
  map: {
    appliance: "oven",
    display: { currentValue: null, unit: null },
    controls: [ctl("go", "Start", { group: "start" })],
    recipes: [],
  },
  photo: new Blob(["x"]),
  tasks: [],
  recipes: "ready",
  createdAt: i,
  updatedAt: i,
});

function app() {
  render(
    <App
      deps={{
        deviceAi: new DeviceAi({ languageModel: undefined }),
        store: memoryStore(Array.from({ length: 8 }, (_, i) => panel(i + 1))),
        teach: fakeTeach(),
        ask: fakeAsk(),
      }}
    />,
  );
}

const card = (name: string) => screen.getByRole("button", { name });

afterEach(() => vi.restoreAllMocks());

describe("back to the list", () => {
  it("'Your appliances' returns to the same place, the card in view and focused", async () => {
    app();
    const user = userEvent.setup();
    await screen.findByText("Appliance 6");
    Object.defineProperty(window, "scrollY", { value: 900, configurable: true });
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    await user.click(card("Appliance 6"));
    await screen.findByRole("button", { name: "Your appliances" });
    expect(history.state).toMatchObject({ panelScreen: "ask", panelDepth: 1 });
    await user.click(screen.getByRole("button", { name: "Your appliances" }));
    await waitFor(() => expect(document.activeElement).toBe(card("Appliance 6")));
    expect(scrollTo).toHaveBeenCalledWith(0, 900);
  });

  it("the card is scrolled into view when the saved place doesn't show it", async () => {
    app();
    const user = userEvent.setup();
    await screen.findByText("Appliance 7");
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    await user.click(card("Appliance 7"));
    await screen.findByRole("button", { name: "Your appliances" });
    const into = vi.fn();
    const proto = HTMLElement.prototype as unknown as { scrollIntoView: unknown };
    const before = proto.scrollIntoView;
    proto.scrollIntoView = into;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      top: 2000,
      bottom: 2200,
    } as DOMRect);
    try {
      await user.click(screen.getByRole("button", { name: "Your appliances" }));
      await waitFor(() => expect(into).toHaveBeenCalledWith({ block: "center" }));
    } finally {
      proto.scrollIntoView = before;
    }
  });

  it("the browser's Back button returns to the list too, the card focused", async () => {
    app();
    const user = userEvent.setup();
    await screen.findByText("Appliance 3");
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    await user.click(card("Appliance 3"));
    await screen.findByRole("button", { name: "Your appliances" });
    history.back();
    await waitFor(() => expect(document.activeElement).toBe(card("Appliance 3")));
    expect(screen.queryByRole("button", { name: "Your appliances" })).toBeNull();
  });
});
