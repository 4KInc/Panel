import { t } from "./strings";
import { useEffect, useState } from "preact/hooks";
import { canSpeak, localVoice, speak } from "./settings";

/** Whether a local voice exists; voices load late in some browsers ("voiceschanged"). */
export function useLocalVoice(): boolean {
  const [has, setHas] = useState(() => canSpeak() && Boolean(localVoice()));
  useEffect(() => {
    const synth = globalThis.speechSynthesis as SpeechSynthesis | undefined;
    if (!synth?.addEventListener) return;
    const update = () => setHas(canSpeak() && Boolean(localVoice()));
    synth.addEventListener("voiceschanged", update);
    return () => synth.removeEventListener("voiceschanged", update);
  }, []);
  return has;
}

/** Reads text aloud with a voice on this device. Hidden when there's no local voice. */
export function ReadAloud({ text, label = t("guided.read") }: { text: string; label?: string }) {
  const has = useLocalVoice();
  if (!has) return null;
  return (
    <button
      type="button"
      class="button button--secondary button--small"
      onClick={() => speak(text)}
    >
      {label}
    </button>
  );
}
