/** Per-viewer conveniences kept in localStorage. Storage can be blocked, so every access is guarded. */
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

function safeStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/** Local, built-in speech (no AI, nothing sent). Returns false if the browser can't speak. */
export function speak(text: string): boolean {
  const synth = globalThis.speechSynthesis as SpeechSynthesis | undefined;
  if (!synth || typeof globalThis.SpeechSynthesisUtterance !== "function") return false;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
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
