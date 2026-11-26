// 5c: the whole Teach → Ask flow with the keyboard only (Tab, Enter, Space, arrows, typing).
import { render, screen, waitFor } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { DeviceAi } from "../src/ai/availability";
import { memoryStore } from "../src/store/panels";
import { App } from "../src/ui/App";
import { fakeAsk, fakeTeach, madeUpMap } from "./fakes";

/** Tab until `el` has focus (at most 40 presses), as a keyboard user would. */
async function tabTo(user: ReturnType<typeof userEvent.setup>, el: HTMLElement) {
  for (let i = 0; i < 40 && document.activeElement !== el; i++) await user.tab();
  expect(document.activeElement, `reach ${el.textContent ?? el.tagName}`).toBe(el);
}

describe("keyboard only", () => {
  it("Teach (with a missed button placed by arrow keys), then Ask in step mode", async () => {
    const store = memoryStore();
    const map = {
      ...madeUpMap(),
      recipes: [
        {
          id: "go",
          goal: "change the mode and start",
          params: [],
          options: [],
          steps: [
            { action: "press" as const, controlId: "mode" },
            { action: "press" as const, controlId: "start" },
          ],
        },
      ],
    };
    render(
      <App
        deps={{
          deviceAi: new DeviceAi({ languageModel: undefined }),
          store,
          teach: fakeTeach({ recipes: async (m) => ({ ...m, recipes: map.recipes }) }),
          ask: fakeAsk({ answers: [{ recipeId: "go" }] }),
        }}
      />,
    );
    const user = userEvent.setup();
    await tabTo(user, await screen.findByRole("button", { name: "Scan a new appliance" }));
    await user.keyboard("{Enter}");
    // The file input is reachable by Tab (Enter would open the system picker).
    const input = screen.getByTestId("photo-input");
    await tabTo(user, input);
    await user.upload(input, new File([new Uint8Array([1])], "p.jpg", { type: "image/jpeg" }));

    await tabTo(user, await screen.findByRole("button", { name: "Add a missed button" }));
    await user.keyboard("{Enter}");
    const photo = await screen.findByRole("application");
    await tabTo(user, photo);
    await user.keyboard("{ArrowRight}{ArrowRight}{Enter}");
    const name = await screen.findByLabelText(/Its name/);
    await tabTo(user, name);
    await user.keyboard("Timer{Enter}");

    await tabTo(user, await screen.findByRole("button", { name: "Check the buttons" }));
    await user.keyboard("{Enter}");
    await tabTo(
      user,
      await screen.findByRole("button", { name: "Skip the rest and keep my guesses" }),
    );
    await user.keyboard(" ");
    const field = await screen.findByLabelText(/^Name/);
    await tabTo(user, field);
    await user.keyboard("{Control>}a{/Control}Kitchen microwave{Enter}");
    await waitFor(async () => expect((await store.list())[0]?.recipes).toBe("ready"));
    expect((await store.list())[0]?.map.controls.some((c) => c.label === "Timer")).toBe(true);

    await tabTo(user, await screen.findByRole("button", { name: /Kitchen microwave/ }));
    await user.keyboard("{Enter}");
    await tabTo(user, await screen.findByLabelText(/What do you want to do/));
    await user.keyboard("change the mode and start{Enter}");
    await tabTo(user, await screen.findByRole("button", { name: "One step at a time" }));
    await user.keyboard("{Enter}");
    expect(await screen.findByText("Step 1 of 2")).toBeTruthy();
    await tabTo(user, screen.getByRole("button", { name: "Next" }));
    await user.keyboard("{Enter}");
    expect(await screen.findByText("Step 2 of 2")).toBeTruthy();
  });
});
