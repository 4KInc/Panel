// Chips follow the chosen language at once, before anything is asked: shipped chip text (the
// samples) with no download, even with no translator; otherwise the download starts on the tap,
// "Getting 日本語 ready…" shows, then the chips swap. English chips only when the device can't
// translate, said in that language. A new Scan starts in the language last chosen.
import { render, screen, waitFor } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Lang, PanelMap } from "@panel/core";
import { DeviceAi } from "../src/ai/availability";
import { memoryStore, type SavedPanel } from "../src/store/panels";
import { App } from "../src/ui/App";
import { Ask } from "../src/ui/Ask";
import { loadAnswerLang, saveLastLang } from "../src/ui/settings";
import { ctl, fakeAsk, fakeTeach } from "./fakes";

const at = (x: number) => ({ x, y: 0.4, w: 0.1, h: 0.1 });
const map = (chipText?: PanelMap["chipText"]): PanelMap => ({
  appliance: "microwave",
  display: { currentValue: null, unit: null },
  controls: [
    ctl("add30", "Add 30 Sec", { box: at(0.2) }),
    ctl("start", "Start", { group: "start", roles: ["start"], box: at(0.8) }),
  ],
  recipes: [
    {
      id: "add30",
      goal: "cook for 30 seconds",
      params: [],
      options: [],
      steps: [{ action: "press", controlId: "add30" }],
    },
  ],
  ...(chipText ? { chipText } : {}),
});
const panel = (m: PanelMap): SavedPanel => ({
  id: "mw",
  name: "Microwave",
  map: m,
  photo: new Blob(["x"]),
  tasks: [],
  recipes: "ready",
  createdAt: 1,
  updatedAt: 1,
});

function fakeTranslate(start: "available" | "downloadable" | "unavailable") {
  let s = start;
  let release: () => void = () => undefined;
  const gate = new Promise<void>((r) => (release = r));
  const dict: Record<string, string> = { "cook for 30 seconds": "30秒加熱", "cook for": "加熱" };
  return {
    release,
    status: vi.fn(async () => s),
    words: vi.fn(async (_l: Lang, words: readonly string[], download: boolean) => {
      if (s === "unavailable" || (s === "downloadable" && !download)) return {};
      if (s === "downloadable") await gate;
      s = "available";
      return Object.fromEntries(words.filter((w) => dict[w]).map((w) => [w, dict[w] as string]));
    }),
  };
}

async function pick(user: ReturnType<typeof userEvent.setup>, lang: string) {
  await user.click(screen.getAllByRole("button", { name: "More languages" })[0] as HTMLElement);
  await user.click(screen.getAllByRole("button", { name: lang })[0] as HTMLElement);
}
const chips = () =>
  Array.from(document.querySelectorAll(".suggestion")).map((b) => b.textContent?.trim());

afterEach(() => localStorage.clear());

describe("chips in the chosen language, before anything is asked", () => {
  it("shipped chip text: at once, no translator needed (airplane mode)", async () => {
    const translate = fakeTranslate("unavailable");
    const ask = fakeAsk({ answers: [{ recipeId: "add30" }] });
    render(
      <Ask
        panel={panel(map({ zh: { "Cook for 30 seconds": "加热 30 秒" } }))}
        deps={{ ...ask, translate }}
        onBack={() => undefined}
      />,
    );
    const user = userEvent.setup();
    expect(chips()).toEqual(["Cook for 30 seconds"]);
    await pick(user, "中文");
    expect(chips()).toEqual(["加热 30 秒"]);
    // Nothing to download, nothing said about English.
    expect(translate.words).not.toHaveBeenCalledWith("zh", expect.anything(), true);
    expect(document.body.textContent).not.toContain("此设备无法翻译");
    // Tapping it asks the English goal: the same buttons as the English chip.
    await user.click(screen.getByRole("button", { name: "加热 30 秒" }));
    await waitFor(() => expect(ask.prompts.length).toBeGreaterThan(0));
    expect(ask.prompts[0]).toContain("cook for 30 seconds");
    expect(await screen.findByText("按 Add 30 Sec", { exact: false })).toBeTruthy();
  });

  it("scanned: the download starts on the tap, 'Getting 日本語 ready…', then the chips swap", async () => {
    const translate = fakeTranslate("downloadable");
    render(
      <Ask panel={panel(map())} deps={{ ...fakeAsk(), translate }} onBack={() => undefined} />,
    );
    const user = userEvent.setup();
    await pick(user, "日本語");
    // No offer to tap: it is already getting the language.
    await waitFor(() =>
      expect(translate.words).toHaveBeenCalledWith("ja", expect.anything(), true),
    );
    expect(await screen.findByText("日本語を準備中…")).toBeTruthy();
    expect(chips()).toEqual(["Cook for 30 seconds"]);
    translate.release();
    await waitFor(() => expect(chips()).toEqual(["30秒加熱"]));
    expect(screen.queryByText("日本語を準備中…")).toBeNull();
  });

  it("a device that can't translate: English chips, said in that language", async () => {
    const translate = fakeTranslate("unavailable");
    render(
      <Ask panel={panel(map())} deps={{ ...fakeAsk(), translate }} onBack={() => undefined} />,
    );
    await pick(userEvent.setup(), "日本語");
    expect(
      await screen.findByText("この端末は日本語に翻訳できません。候補は英語で表示します。"),
    ).toBeTruthy();
    expect(chips()).toEqual(["Cook for 30 seconds"]);
  });

  it("English stays as it was: no note, no download", async () => {
    const translate = fakeTranslate("downloadable");
    render(
      <Ask panel={panel(map())} deps={{ ...fakeAsk(), translate }} onBack={() => undefined} />,
    );
    expect(chips()).toEqual(["Cook for 30 seconds"]);
    expect(translate.words).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), true);
    expect(document.querySelector(".chips__note")).toBeNull();
  });
});

describe("a new Scan starts in the language last chosen", () => {
  it("is saved in it and its download starts at Save", async () => {
    saveLastLang("ja");
    const store = memoryStore();
    const prepareLanguage = vi.fn();
    render(
      <App
        deps={{
          deviceAi: new DeviceAi({ languageModel: undefined }),
          store,
          teach: fakeTeach(),
          ask: fakeAsk(),
          prepareLanguage,
        }}
      />,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Add an appliance" }));
    await user.upload(
      screen.getByTestId("photo-input"),
      new File([new Uint8Array([1, 2, 3])], "panel.jpg", { type: "image/jpeg" }),
    );
    await user.click(await screen.findByRole("button", { name: "Check each button" }));
    await user.click(
      await screen.findByRole("button", { name: "Skip the rest and keep my guesses" }),
    );
    await user.click(await screen.findByRole("button", { name: "Save this appliance" }));
    await waitFor(async () => expect((await store.list()).length).toBe(1));
    const [saved] = await store.list();
    expect(loadAnswerLang(saved?.id ?? "")).toBe("ja");
    expect(prepareLanguage).toHaveBeenCalledWith("ja");
  });

  it("English last (or never chosen): nothing changes", async () => {
    const store = memoryStore();
    const prepareLanguage = vi.fn();
    render(
      <App
        deps={{
          deviceAi: new DeviceAi({ languageModel: undefined }),
          store,
          teach: fakeTeach(),
          ask: fakeAsk(),
          prepareLanguage,
        }}
      />,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Add an appliance" }));
    await user.upload(
      screen.getByTestId("photo-input"),
      new File([new Uint8Array([1, 2, 3])], "panel.jpg", { type: "image/jpeg" }),
    );
    await user.click(await screen.findByRole("button", { name: "Check each button" }));
    await user.click(
      await screen.findByRole("button", { name: "Skip the rest and keep my guesses" }),
    );
    await user.click(await screen.findByRole("button", { name: "Save this appliance" }));
    await waitFor(async () => expect((await store.list()).length).toBe(1));
    const [saved] = await store.list();
    expect(loadAnswerLang(saved?.id ?? "")).toBe("en");
    expect(prepareLanguage).not.toHaveBeenCalled();
  });
});
