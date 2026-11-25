import type { Channel } from "@second-look/core";
import { useCallback, useEffect, useState } from "preact/hooks";
import type { DeviceAi, DeviceAiState } from "../ai/availability";
import type { RecordedResult } from "../ai/record";
import { runDeviceCheck, type DeviceCheckResult } from "../pipeline/deviceCheck";
import type { Sample } from "../samples/samples";
import { PasteScreen } from "./PasteScreen";
import { ResultScreen } from "./ResultScreen";
import { loadTextSize, saveTextSize, TEXT_SIZES, type TextSize } from "./settings";
import { StatusChip } from "./StatusChip";

export interface AppDeps {
  readonly deviceAi: DeviceAi;
  /** On-device red-flag call (hybrid.ts), or null if Firebase AI Logic couldn't start. */
  readonly redFlags: ((chunk: string) => Promise<RecordedResult<string>>) | null;
}

const TEXT_SIZE_LABEL: Readonly<Record<TextSize, string>> = {
  standard: "Standard",
  large: "Large",
  largest: "Largest",
};

export function App({ deps }: { readonly deps: AppDeps }) {
  const [deviceState, setDeviceState] = useState<DeviceAiState>(deps.deviceAi.current);
  const [text, setText] = useState("");
  const [channel, setChannel] = useState<Channel>("OTHER");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DeviceCheckResult | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [textSize, setTextSize] = useState<TextSize>(() => loadTextSize());

  useEffect(() => {
    const unsubscribe = deps.deviceAi.subscribe(setDeviceState);
    void deps.deviceAi.refresh();
    return unsubscribe;
  }, [deps.deviceAi]);

  useEffect(() => {
    document.documentElement.dataset["textSize"] = textSize;
    saveTextSize(textSize);
  }, [textSize]);

  const onCheck = useCallback(async () => {
    setBusy(true);
    setAnnouncement("Checking the message on this device.");
    try {
      const r = await runDeviceCheck(text, channel, {
        deviceState: () => deps.deviceAi.current.kind,
        redFlags: deps.redFlags,
      });
      setResult(r);
      setAnnouncement(
        r.kind === "device"
          ? `Result ready. ${r.gate.indicators.flagKinds.length} warning signs found.`
          : "Result ready. This was a limited check.",
      );
    } finally {
      setBusy(false);
    }
  }, [text, channel, deps]);

  const onPickSample = (s: Sample) => {
    setText(s.text);
    setChannel(s.channel);
    setAnnouncement(`Example loaded: ${s.label}. Press Check this message.`);
  };

  return (
    <div class="page">
      <header class="header">
        <div class="header__row">
          <h1 class="brand">Second Look</h1>
          <label class="size">
            Text size{" "}
            <select
              value={textSize}
              onChange={(e) => setTextSize(e.currentTarget.value as TextSize)}
            >
              {TEXT_SIZES.map((s) => (
                <option key={s} value={s}>
                  {TEXT_SIZE_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p class="tagline">
          Before you call back, pay or click — check the message here first.
        </p>
        <StatusChip state={deviceState} onGetDeviceAi={() => void deps.deviceAi.download()} />
      </header>

      <main class="main">
        {result ? (
          <ResultScreen
            result={result}
            onCheckAnother={() => {
              setResult(null);
              setAnnouncement("Ready for another message.");
            }}
          />
        ) : (
          <PasteScreen
            text={text}
            onTextChange={(t) => {
              setText(t);
              setChannel("OTHER");
            }}
            onPickSample={onPickSample}
            onCheck={() => void onCheck()}
            busy={busy}
          />
        )}
      </main>

      <div class="visually-hidden" aria-live="polite" role="status">
        {announcement}
      </div>

      <footer class="footer">
        <p>
          Second Look never says a message is “safe”. It is not financial or legal advice. If money
          or personal details are involved, contact the organisation using a number or website you
          already trust.
        </p>
      </footer>
    </div>
  );
}
