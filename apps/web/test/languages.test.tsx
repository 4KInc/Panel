// Answers in the person's language: the chips, remembered per appliance, meanings translated on
// the device only (a fake Translator: available, downloadable, unavailable), and read-aloud.
import { act, render, screen } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Lang } from "@panel/core";
import { resetTranslations, translateStatus, translateWords } from "../src/ask/translate";
import type { SavedPanel } from "../src/store/panels";
import { Ask } from "../src/ui/Ask";
import { loadAnswerLang } from "../src/ui/settings";
import { t, tl } from "../src/ui/strings";
import { ctl, fakeAsk } from "./fakes";

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  resetTranslations();
});

const at = (x: number) => ({ x, y: 0.4, w: 0.1, h: 0.1 });

const dryer = (): SavedPanel => ({
  id: "dryer-nl",
  name: "Dryer",
  map: {
    appliance: "dryer",
    display: { currentValue: null, unit: null },
    controls: [
      ctl("program", "Off", {
        kind: "dial",
        group: "cycle",
        printedText: "Uit",
        language: "Dutch",
        meaning: "Off",
        noun: "dial",
        options: ["Off", "Super Quick 40'", "Iron Dry"],
        printedOptions: ["Uit", "Extra Snel 40'", "Strijkdroog"],
        offOptions: ["Off"],
        box: at(0.1),
      }),
      ctl("gentle", "Gentle", {
        printedText: "Voorzichtig",
        language: "Dutch",
        meaning: "Gentle",
        box: at(0.5),
      }),
      ctl("start", "Start Stop", {
        group: "start",
        printedText: "Start Stop",
        language: "English",
        meaning: "Start Stop",
        roles: ["start"],
        box: at(0.8),
      }),
    ],
    recipes: [],
  },
  photo: new Blob(["x"]),
  tasks: [],
  recipes: "ready",
  createdAt: 1,
  updatedAt: 1,
});

const STEPS = {
  steps: [
    { controlId: "program", action: "turn_to", until: "Super Quick 40'" },
    { controlId: "gentle", action: "press" },
    { controlId: "start", action: "press" },
  ],
};

/** A fake on-device translator. */
function fakeTranslate(status: "available" | "downloadable" | "unavailable") {
  let s = status;
  const dict: Record<string, string> = { Gentle: "デリケート", "Super Quick 40'": "超高速 40'" };
  return {
    status: vi.fn(async () => s),
    words: vi.fn(async (_l: Lang, words: readonly string[], download: boolean) => {
      if (s === "unavailable" || (s === "downloadable" && !download)) return {};
      s = "available";
      return Object.fromEntries(words.filter((w) => dict[w]).map((w) => [w, dict[w] as string]));
    }),
  };
}

async function askDryer(translate = fakeTranslate("available")) {
  const deps = { ...fakeAsk({ answers: [{ recipeId: "none" }, STEPS] }), translate };
  render(<Ask panel={dryer()} deps={deps} onBack={() => undefined} />);
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(/What do you want to do/), "quick dry, 40 minutes");
  await user.click(screen.getByRole("button", { name: "Ask" }));
  // The list of all steps (it stays the list when the language changes).
  await user.click(await screen.findByRole("button", { name: "Show all steps" }));
  return { user, translate };
}

const chip = (name: string) => screen.getAllByRole("button", { name })[0] as HTMLElement;

describe("answer language (web)", () => {
  it("English by default, with a one-tap chip for the panel's printed language", async () => {
    await askDryer();
    const en = chip("English");
    expect(en.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getAllByRole("button", { name: "Nederlands" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { level: 3 }).textContent).toMatch(/steps/);
    // A composed answer: "Suggested steps" and the safety line are one line.
    expect(document.body.textContent).toContain(
      "Suggested steps: check the display before pressing Start.",
    );
  });

  it("Nederlands on a Dutch panel: printed words, no brackets; remembered for this appliance", async () => {
    const { user } = await askDryer();
    await user.click(chip("Nederlands"));
    expect(loadAnswerLang("dryer-nl")).toBe("nl");
    const items = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual(
      expect.arrayContaining([
        "Draai de knop naar Extra Snel 40'",
        "Druk op Voorzichtig",
        "Druk op Start Stop",
      ]),
    );
    expect(document.body.textContent).toContain(
      "Voorgestelde stappen: controleer het display voordat je start.",
    );
    // The chrome stays English.
    expect(screen.getByRole("button", { name: /Your appliances/ })).toBeTruthy();
  });

  it("another language with a translator on the device: meanings in brackets", async () => {
    const { user, translate } = await askDryer(fakeTranslate("available"));
    await user.click(screen.getAllByRole("button", { name: "More languages" })[0] as HTMLElement);
    await user.click(screen.getAllByRole("button", { name: "日本語" })[0] as HTMLElement);
    await act(async () => undefined);
    expect(translate.words).toHaveBeenCalledWith("ja", expect.arrayContaining(["Gentle"]), false);
    expect(document.body.textContent).toContain("Voorzichtig (デリケート) を押す");
  });

  it("a translator to download: one tap fetches it, then meanings appear", async () => {
    const { user, translate } = await askDryer(fakeTranslate("downloadable"));
    await user.click(screen.getAllByRole("button", { name: "More languages" })[0] as HTMLElement);
    await user.click(screen.getAllByRole("button", { name: "日本語" })[0] as HTMLElement);
    // Until then, the English meaning.
    expect(document.body.textContent).toContain("Voorzichtig (Gentle) を押す");
    const get = await screen.findAllByRole("button", { name: /日本語/ });
    const download = get.find((b) => b.textContent?.includes("ダウンロード")) as HTMLElement;
    await user.click(download);
    await act(async () => undefined);
    expect(translate.words).toHaveBeenLastCalledWith("ja", expect.any(Array), true);
    expect(document.body.textContent).toContain("Voorzichtig (デリケート) を押す");
  });

  it("no translator on this device: the English meaning, never a cloud call", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const { user } = await askDryer(fakeTranslate("unavailable"));
    await user.click(screen.getAllByRole("button", { name: "More languages" })[0] as HTMLElement);
    await user.click(screen.getAllByRole("button", { name: "Deutsch" })[0] as HTMLElement);
    await act(async () => undefined);
    expect(document.body.textContent).toContain("Drücke Voorzichtig (Gentle)");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("read aloud: a local voice in the language, else says so and offers English", async () => {
    const spoken: { text: string; lang: string }[] = [];
    const voices = [{ lang: "en-US", localService: true, default: true, name: "en" }];
    vi.stubGlobal("speechSynthesis", {
      getVoices: () => voices,
      cancel: () => undefined,
      speak: (u: { text: string; voice: { lang: string } }) =>
        spoken.push({ text: u.text, lang: u.voice.lang }),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });
    vi.stubGlobal(
      "SpeechSynthesisUtterance",
      class {
        voice: unknown = null;
        rate = 1;
        lang = "";
        constructor(public text: string) {}
      },
    );
    const { user } = await askDryer();
    await user.click(chip("Nederlands"));
    expect(document.body.textContent).toContain(
      "Er is geen offline stem voor Nederlands op dit apparaat.",
    );
    await user.click(screen.getByRole("button", { name: "Lees voor in het Engels" }));
    expect(spoken.at(-1)?.lang).toBe("en-US");
    expect(spoken.at(-1)?.text).toContain("Turn the dial to");
    // A Dutch local voice: read in Dutch.
    voices.push({ lang: "nl-NL", localService: true, default: false, name: "nl" });
    voices.push({ lang: "nl-BE", localService: false, default: false, name: "remote" });
    await user.click(chip("English"));
    await user.click(chip("Nederlands"));
    await user.click(await screen.findByRole("button", { name: "Voorlezen" }));
    expect(spoken.at(-1)).toEqual({
      text: expect.stringContaining("Draai de knop naar Extra Snel 40'"),
      lang: "nl-NL",
    });
  });
});

describe("screen chrome without a template", () => {
  it("stays English in every language, never a raw key", () => {
    expect(tl("ja", "result.photoAlt", { n: 5 })).toBe(
      "Photo with the 5 step buttons outlined and numbered",
    );
    expect(tl("nl", "actions.rename")).toBe(t("actions.rename"));
    // The Ask screen itself follows the answer language.
    expect(tl("nl", "spot.check")).toBe("Deze plek controleren");
    expect(tl("ja", "ask.question")).toBe("何をしたいですか？");
    expect(tl("nl", "lang.more")).toBe("More languages");
  });
});

describe("on-device translator (Chrome's Translator API)", () => {
  const stub = (avail: string, out = (s: string) => `[${s}]`) => {
    const create = vi.fn(async () => ({ translate: async (s: string) => out(s) }));
    vi.stubGlobal("Translator", { availability: vi.fn(async () => avail), create });
    return create;
  };

  it("available: translates English → the language, once per word", async () => {
    const create = stub("available");
    expect(await translateStatus("nl")).toBe("available");
    expect(await translateWords("nl", ["Gentle", "Start"])).toEqual({
      Gentle: "[Gentle]",
      Start: "[Start]",
    });
    await translateWords("nl", ["Gentle"]);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({ sourceLanguage: "en", targetLanguage: "nl" });
  });

  it("downloadable: nothing until asked to download (from a tap)", async () => {
    const create = stub("downloadable");
    expect(await translateStatus("ja")).toBe("downloadable");
    expect(await translateWords("ja", ["Gentle"])).toEqual({});
    expect(create).not.toHaveBeenCalled();
    expect(await translateWords("ja", ["Gentle"], true)).toEqual({ Gentle: "[Gentle]" });
  });

  it("unavailable or no API: English meanings (empty), English needs none", async () => {
    stub("unavailable");
    expect(await translateStatus("hi")).toBe("unavailable");
    expect(await translateWords("hi", ["Gentle"], true)).toEqual({});
    vi.unstubAllGlobals();
    expect(await translateStatus("fr")).toBe("unavailable");
    expect(await translateStatus("en")).toBe("available");
    expect(await translateWords("en", ["Gentle"])).toEqual({});
  });
});
