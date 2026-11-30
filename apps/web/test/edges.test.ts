// Edge paths with no UI of their own: settings when storage is blocked, local voices, the sample
// list when Hosting serves something wrong, and the on-device translator failing or downloading.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  prepareLanguage,
  resetTranslations,
  translatePreparing,
  translateStatus,
  translateWords,
} from "../src/ask/translate";
import { firstVisit, loadSamples } from "../src/store/samples";
import {
  canSpeak,
  loadAnswerLang,
  loadDeviceOnly,
  loadLastLang,
  loadOneKeyPerStep,
  loadTextSize,
  localVoice,
  reducedMotion,
  saveAnswerLang,
  saveDeviceOnly,
  saveLastLang,
  saveOneKeyPerStep,
  saveTextSize,
  speak,
  stopSpeaking,
} from "../src/ui/settings";

/** Storage that throws on every access (private mode, blocked site data). */
const blocked = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
} as unknown as Storage;

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  } as unknown as Storage;
}

describe("settings", () => {
  it("round-trip in storage", () => {
    const s = memory();
    saveTextSize("largest", s);
    saveDeviceOnly(true, s);
    saveOneKeyPerStep(false, s);
    saveLastLang("ja", s);
    saveAnswerLang("p1", "nl", s);
    expect(loadTextSize(s)).toBe("largest");
    expect(loadDeviceOnly(s)).toBe(true);
    expect(loadOneKeyPerStep(s)).toBe(false);
    expect(loadLastLang(s)).toBe("ja");
    expect(loadAnswerLang("p1", s)).toBe("nl");
    expect(loadAnswerLang("p2", s)).toBe("en");
  });

  it("fall back to the defaults, without throwing, when storage is blocked", () => {
    expect(() => {
      saveTextSize("large", blocked);
      saveDeviceOnly(true, blocked);
      saveOneKeyPerStep(false, blocked);
      saveLastLang("ja", blocked);
      saveAnswerLang("p1", "nl", blocked);
    }).not.toThrow();
    expect(loadTextSize(blocked)).toBe("standard");
    expect(loadDeviceOnly(blocked)).toBe(false);
    expect(loadOneKeyPerStep(blocked)).toBe(true);
    expect(loadLastLang(blocked)).toBe("en");
    expect(loadAnswerLang("p1", blocked)).toBe("en");
  });

  it("reduced motion is false when the browser can't say", () => {
    vi.stubGlobal("matchMedia", () => {
      throw new Error("no media queries");
    });
    expect(reducedMotion()).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe("read-aloud uses a voice on this device only", () => {
  const voice = (lang: string, localService: boolean, isDefault = false) =>
    ({ lang, localService, default: isDefault, name: lang }) as SpeechSynthesisVoice;
  let spoken: SpeechSynthesisUtterance[];

  beforeEach(() => {
    spoken = [];
    vi.stubGlobal("speechSynthesis", {
      getVoices: () => [
        voice("en-US", false, true),
        voice("en-GB", true),
        voice("ja_JP", true),
        voice("nl-BE", true),
      ],
      cancel: () => {},
      speak: (u: SpeechSynthesisUtterance) => spoken.push(u),
    });
    vi.stubGlobal(
      "SpeechSynthesisUtterance",
      class {
        voice?: SpeechSynthesisVoice;
        lang = "";
        rate = 1;
        constructor(public text: string) {}
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("never a remote voice; another language needs a local voice in it", () => {
    expect(localVoice("en")?.lang).toBe("en-GB");
    expect(localVoice("ja")?.lang).toBe("ja_JP");
    expect(localVoice("nl")?.lang).toBe("nl-BE");
    expect(localVoice("hi")).toBeUndefined();
  });

  it("speaks in the answer language, and says when it can't", () => {
    expect(canSpeak()).toBe(true);
    expect(speak("追いだき", "ja")).toBe(true);
    expect(spoken[0]?.lang).toBe("ja_JP");
    expect(spoken[0]?.rate).toBe(0.9);
    expect(speak("नमस्ते", "hi")).toBe(false);
    expect(() => stopSpeaking()).not.toThrow();
  });

  it("no voice list at all: no voice, nothing spoken", () => {
    vi.stubGlobal("speechSynthesis", {
      getVoices: () => {
        throw new Error("not ready");
      },
    });
    expect(localVoice("en")).toBeUndefined();
  });
});

describe("sample list from Hosting", () => {
  const serve = (body: Record<string, string>) => async (u: string) => ({
    ok: u in body,
    text: async () => body[u] ?? "",
  });

  it("refuses a missing list, an empty list, a bad file name or a missing file", async () => {
    await expect(loadSamples(serve({}))).rejects.toThrow("No samples");
    await expect(
      loadSamples(serve({ "/samples/index.json": JSON.stringify({ samples: [] }) })),
    ).rejects.toThrow("No samples");
    await expect(
      loadSamples(serve({ "/samples/index.json": JSON.stringify({ samples: ["../x.json"] }) })),
    ).rejects.toThrow("Bad sample");
    await expect(
      loadSamples(serve({ "/samples/index.json": JSON.stringify({ samples: ["a.panel.json"] }) })),
    ).rejects.toThrow("No sample");
  });

  it("first visit is remembered; blocked storage never adds the samples again", () => {
    localStorage.removeItem("panel.samplesAdded");
    expect(firstVisit.seen()).toBe(false);
    firstVisit.markSeen();
    expect(firstVisit.seen()).toBe(true);
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(firstVisit.seen()).toBe(true);
    expect(() => firstVisit.markSeen()).not.toThrow();
    get.mockRestore();
    set.mockRestore();
    localStorage.removeItem("panel.samplesAdded");
  });
});

describe("on-device translation", () => {
  beforeEach(() => resetTranslations());
  afterEach(() => vi.unstubAllGlobals());

  it("a browser that can't tell is treated as no translator", async () => {
    vi.stubGlobal("Translator", {
      availability: async () => {
        throw new Error("no");
      },
    });
    expect(await translateStatus("nl")).toBe("unavailable");
    expect(await translateWords("nl", ["Start"])).toEqual({});
  });

  it("a translator that can't be made shows the English, and can be tried again", async () => {
    vi.stubGlobal("Translator", {
      availability: async () => "available",
      create: async () => {
        throw new Error("no space");
      },
    });
    expect(await translateWords("de", ["Start"])).toEqual({});
    await Promise.resolve();
    expect(translatePreparing("de")).toBe(false);
  });

  it("a word that fails is left in English; the rest are translated", async () => {
    vi.stubGlobal("Translator", {
      availability: async () => "available",
      create: async () => ({
        translate: async (w: string) => {
          if (w === "Bad") throw new Error("no");
          return ` ${w}!`;
        },
      }),
    });
    expect(await translateWords("fr", ["Start", "Bad"])).toEqual({ Start: "Start!" });
  });

  it("a downloadable language starts downloading only when asked", async () => {
    vi.stubGlobal("Translator", {
      availability: async () => "downloadable",
      create: () => new Promise(() => {}),
    });
    prepareLanguage("en");
    expect(translatePreparing("en")).toBe(false);
    prepareLanguage("es");
    await vi.waitFor(() => expect(translatePreparing("es")).toBe(true));
  });
});
