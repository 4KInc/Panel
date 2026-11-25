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
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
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

const LANG = "en-US";

function ctor(): RecognitionCtor | undefined {
  const g = globalThis as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return g.SpeechRecognition ?? g.webkitSpeechRecognition;
}

/** Whether recognition can run on this device now, after a download, or not at all. */
export async function voiceStatus(): Promise<VoiceStatus> {
  const C = ctor();
  if (!C?.available || !("processLocally" in C.prototype)) return "unavailable";
  try {
    const s = await C.available({ langs: [LANG], processLocally: true });
    if (s === "available") return "available";
    // "downloading" counts as downloadable: install() joins the download already under way.
    if ((s === "downloadable" || s === "downloading") && C.install) return "downloadable";
    return "unavailable";
  } catch {
    return "unavailable";
  }
}

/** True only when recognition is guaranteed to run on this device. */
export async function canListenOnDevice(): Promise<boolean> {
  return (await voiceStatus()) === "available";
}

/** Download the on-device speech pack (must be called from a click). True when it's ready. */
export async function installVoiceInput(): Promise<boolean> {
  const C = ctor();
  if (!C?.install) return false;
  try {
    return (
      (await C.install({ langs: [LANG], processLocally: true })) && (await canListenOnDevice())
    );
  } catch {
    return false;
  }
}

/** Listen once, on the device. Resolves with the words heard ("" if nothing). */
export function listenOnce(): { result: Promise<string>; stop: () => void } {
  const C = ctor();
  if (!C) return { result: Promise.resolve(""), stop: () => undefined };
  const r = new C();
  r.lang = LANG;
  r.processLocally = true; // never fall back to server recognition
  r.interimResults = false;
  const result = new Promise<string>((resolve) => {
    let heard = "";
    r.onresult = (e) => {
      heard = Array.from(e.results)
        .map((x) => x[0]?.transcript ?? "")
        .join(" ")
        .trim();
    };
    r.onerror = () => resolve("");
    r.onend = () => resolve(heard);
  });
  r.start();
  return { result, stop: () => r.stop() };
}
