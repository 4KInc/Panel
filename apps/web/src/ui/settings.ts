/** Per-viewer conveniences kept in localStorage. Storage can be blocked, so every access is guarded. */
import { isLang, LANG_INFO, type Lang } from "@panel/core";

export const TEXT_SIZES = ["standard", "large", "largest"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

const KEY = "panel.textSize";

export function loadTextSize(storage: Storage | undefined = safeStorage()): TextSize {
  try {
    const value = storage?.getItem(KEY);
    return (TEXT_SIZES as readonly string[]).includes(value ?? "")
      ? (value as TextSize)
      : "standard";
  } catch {
    return "standard";
  }
}

export function saveTextSize(size: TextSize, storage: Storage | undefined = safeStorage()): void {
  try {
    storage?.setItem(KEY, size);
  } catch {
    // Private mode or blocked storage: the setting just won't persist.
  }
}

const DEVICE_ONLY = "panel.deviceOnly";

/** "Only answer on this device": off unless the person turned it on. */
export function loadDeviceOnly(storage: Storage | undefined = safeStorage()): boolean {
  try {
    return storage?.getItem(DEVICE_ONLY) === "on";
  } catch {
    return false;
  }
}

export function saveDeviceOnly(on: boolean, storage: Storage | undefined = safeStorage()): void {
  try {
    storage?.setItem(DEVICE_ONLY, on ? "on" : "off");
  } catch {
    // Blocked storage: the setting holds for this visit only.
  }
}

const ONE_KEY = "panel.oneKeyPerStep";

/** "One key per step": on unless turned off (a longer set of simple steps; typed numbers split). */
export function loadOneKeyPerStep(storage: Storage | undefined = safeStorage()): boolean {
  try {
    return storage?.getItem(ONE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveOneKeyPerStep(on: boolean, storage: Storage | undefined = safeStorage()): void {
  try {
    storage?.setItem(ONE_KEY, on ? "on" : "off");
  } catch {
    // Blocked storage: the setting holds for this visit only.
  }
}

const LANG = "panel.answerLang.";
const LAST_LANG = "panel.lastAnswerLang";

/** The answer language last chosen on any appliance: a new Scan starts in it. */
export function loadLastLang(storage: Storage | undefined = safeStorage()): Lang {
  try {
    const v = storage?.getItem(LAST_LANG);
    return isLang(v) ? v : "en";
  } catch {
    return "en";
  }
}

export function saveLastLang(lang: Lang, storage: Storage | undefined = safeStorage()): void {
  try {
    storage?.setItem(LAST_LANG, lang);
  } catch {
    // Blocked storage: a new Scan starts in English.
  }
}

/** The answer language chosen for one appliance (English until the person picks another). */
export function loadAnswerLang(
  panelId: string,
  storage: Storage | undefined = safeStorage(),
): Lang {
  try {
    const v = storage?.getItem(LANG + panelId);
    return isLang(v) ? v : "en";
  } catch {
    return "en";
  }
}

export function saveAnswerLang(
  panelId: string,
  lang: Lang,
  storage: Storage | undefined = safeStorage(),
): void {
  try {
    storage?.setItem(LANG + panelId, lang);
  } catch {
    // Blocked storage: the choice holds for this visit only.
  }
}

/** True when the person asked for less motion: zooms become cuts, the ring stops pulsing. */
export function reducedMotion(): boolean {
  try {
    return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  } catch {
    return false;
  }
}

function safeStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * A voice that runs on this device (voice.localService). Remote voices are never used. English
 * (the default) takes the default local voice; another language needs a local voice in it.
 */
export function localVoice(lang: Lang = "en"): SpeechSynthesisVoice | undefined {
  try {
    const synth = globalThis.speechSynthesis as SpeechSynthesis | undefined;
    const voices = synth?.getVoices?.() ?? [];
    const local = voices.filter((v) => v.localService);
    if (lang !== "en") {
      const tag = LANG_INFO[lang].speech.toLowerCase();
      const code = tag.slice(0, 2);
      const mine = local.filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(code));
      return mine.find((v) => v.lang.toLowerCase().replace("_", "-") === tag) ?? mine[0];
    }
    return local.find((v) => v.default) ?? local.find((v) => /^en/i.test(v.lang)) ?? local[0];
  } catch {
    return undefined;
  }
}

/** Local, built-in speech with a local voice only (no AI, nothing sent). False if it can't. */
export function speak(text: string, lang: Lang = "en"): boolean {
  const synth = globalThis.speechSynthesis as SpeechSynthesis | undefined;
  if (!synth || typeof globalThis.SpeechSynthesisUtterance !== "function") return false;
  const voice = localVoice(lang);
  if (!voice) return false;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  if (lang !== "en") utterance.lang = voice.lang;
  utterance.rate = 0.9;
  synth.speak(utterance);
  return true;
}

export function stopSpeaking(): void {
  try {
    globalThis.speechSynthesis?.cancel();
  } catch {
    // ignore
  }
}

export function canSpeak(): boolean {
  return (
    typeof globalThis.speechSynthesis !== "undefined" &&
    typeof globalThis.SpeechSynthesisUtterance === "function"
  );
}
