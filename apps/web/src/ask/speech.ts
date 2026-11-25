/**
 * Voice input, on the device only. Chrome's Web Speech API can recognise speech locally when
 * `processLocally` is set and the language pack is installed (`SpeechRecognition.available()`).
 * The mic is shown only when that check says "available"; audio is never sent to a server.
 * TODO: offer `SpeechRecognition.install()` from a click when the pack is "downloadable".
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
}

const LANG = "en-US";

function ctor(): RecognitionCtor | undefined {
  const g = globalThis as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return g.SpeechRecognition ?? g.webkitSpeechRecognition;
}

/** True only when recognition is guaranteed to run on this device. */
export async function canListenOnDevice(): Promise<boolean> {
  const C = ctor();
  if (!C?.available || !("processLocally" in C.prototype)) return false;
  try {
    return (await C.available({ langs: [LANG], processLocally: true })) === "available";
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
