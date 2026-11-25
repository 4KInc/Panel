import { canSpeak, speak } from "./settings";

/** Reads a question aloud with the browser's local voice. Hidden where speech isn't available. */
export function ReadAloud({ text }: { text: string }) {
  if (!canSpeak()) return null;
  return (
    <button
      type="button"
      class="button button--secondary button--small"
      onClick={() => speak(text)}
    >
      Read aloud
    </button>
  );
}
