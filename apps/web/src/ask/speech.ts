/**
 * Voice input, on the device only. Chrome's Web Speech API can recognise speech locally when
 * `processLocally` is set and the language pack is installed (`SpeechRecognition.available()`).
 * The mic is shown only when that check says "available"; audio is never sent to a server.
 * When the pack is "downloadable", Ask offers "Download voice input" (`SpeechRecognition.install`,
 * from a click); the mic appears once the check says "available".
 */
interface LocalRecognition {
  lang: string;
  processLocally: boolean;
  interimResults: boolean;
  continuous: boolean;
  onresult:
    | ((e: {
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
      }) => void)
    | null;
  onerror: ((e: unknown) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
interface RecognitionCtor {
  new (): LocalRecognition;
  available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string>;
  install?: (o: { langs: string[]; processLocally: boolean }) => Promise<boolean>;
}

/** On-device voice input: ready, can be downloaded (a click installs it), or not on this browser. */
export type VoiceStatus = "available" | "downloadable" | "unavailable";

/** The recognition language for an answer language ("nl" → "nl-NL"); English by default. */
const TAGS: Readonly<Record<string, string>> = {
  en: "en-US",
  nl: "nl-NL",
  es: "es-ES",
  de: "de-DE",
  fr: "fr-FR",
  zh: "zh-CN",
  ja: "ja-JP",
  hi: "hi-IN",
};
export const speechTag = (lang = "en") => TAGS[lang] ?? TAGS.en ?? "en-US";

function ctor(): RecognitionCtor | undefined {
  const g = globalThis as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return g.SpeechRecognition ?? g.webkitSpeechRecognition;
}

/** Whether recognition can run on this device now, after a download, or not at all. */
export async function voiceStatus(lang = "en"): Promise<VoiceStatus> {
  const C = ctor();
  if (!C?.available || !("processLocally" in C.prototype)) return "unavailable";
  try {
    const s = await C.available({ langs: [speechTag(lang)], processLocally: true });
    if (s === "available") return "available";
    // "downloading" counts as downloadable: install() joins the download already under way.
    if ((s === "downloadable" || s === "downloading") && C.install) return "downloadable";
    return "unavailable";
  } catch {
    return "unavailable";
  }
}

/** True only when recognition is guaranteed to run on this device. */
export async function canListenOnDevice(lang = "en"): Promise<boolean> {
  return (await voiceStatus(lang)) === "available";
}

/** Download the on-device speech pack (must be called from a click). True when it's ready. */
export async function installVoiceInput(lang = "en"): Promise<boolean> {
  const C = ctor();
  if (!C?.install) return false;
  try {
    return (
      (await C.install({ langs: [speechTag(lang)], processLocally: true })) &&
      (await canListenOnDevice(lang))
    );
  } catch {
    return false;
  }
}

export interface Listening {
  /** The words heard when listening ends ("" if nothing). */
  result: Promise<string>;
  /** Stop now; `result` resolves with what was heard so far. */
  stop: () => void;
}

/**
 * Listen on the device in `lang`. `onWords` gets the words so far as they're heard (for the live
 * transcript); listening ends by itself after `pauseMs` of quiet once something was heard, or on
 * `stop()`. Audio never leaves the device (`processLocally`, no server fallback).
 */
export function listen(
  lang = "en",
  onWords: (words: string) => void = () => undefined,
  pauseMs = 1200,
): Listening {
  const C = ctor();
  if (!C) return { result: Promise.resolve(""), stop: () => undefined };
  const r = new C();
  r.lang = speechTag(lang);
  r.processLocally = true; // never fall back to server recognition
  r.interimResults = true;
  r.continuous = true;
  let heard = "";
  let quiet: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    if (quiet) clearTimeout(quiet);
    try {
      r.stop();
    } catch {
      /* already stopped */
    }
  };
  const result = new Promise<string>((resolve) => {
    r.onresult = (e) => {
      heard = Array.from(e.results)
        .map((x) => x[0]?.transcript ?? "")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      onWords(heard);
      if (quiet) clearTimeout(quiet);
      if (heard) quiet = setTimeout(stop, pauseMs);
    };
    r.onerror = () => resolve(heard);
    r.onend = () => {
      if (quiet) clearTimeout(quiet);
      resolve(heard);
    };
  });
  r.start();
  return { result, stop };
}

/** Listen once, on the device, in English. Resolves with the words heard ("" if nothing). */
export function listenOnce(lang = "en"): Listening {
  return listen(lang);
}
