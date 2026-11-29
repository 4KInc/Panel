// "Show the buttons": every saved button, numbered on the photo, with what it does, after the Scan.
import { cleanup, render, screen, within } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Ask } from "../src/ui/Ask";
import { fakeAsk, madeUpMap } from "./fakes";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const panel = {
  id: "p1",
  name: "Kitchen microwave",
  map: madeUpMap(),
  photo: new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" }),
  tasks: [],
  recipes: "ready" as const,
  createdAt: 1,
  updatedAt: 2,
};

describe("show the buttons", () => {
  it("lists every saved button with what it does, and hides again", async () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    render(<Ask panel={panel} deps={fakeAsk()} onBack={() => undefined} />);
    const user = userEvent.setup();
    expect(screen.queryByTestId("button-list")).toBeNull();
    await user.click(screen.getByRole("button", { name: "More options" }));
    await user.click(screen.getByRole("button", { name: "Show the buttons" }));
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "What each button does" }),
    );
    const items = within(screen.getByTestId("button-list")).getAllByRole("listitem");
    expect(items).toHaveLength(panel.map.controls.length);
    panel.map.controls.forEach((c, i) => expect(items[i]?.textContent).toContain(c.function));
    await user.click(within(items[0] as HTMLElement).getByRole("button"));
    expect(
      within(items[0] as HTMLElement)
        .getByRole("button")
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByRole("img", { name: "Your photo with each button numbered" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Hide the buttons" }));
    expect(screen.queryByTestId("button-list")).toBeNull();
  });
});
