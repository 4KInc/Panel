/**
 * 5f: the note on Home when this browser has no on-device AI (most first visits), and the short
 * help sheet it links to. Plain words; no browser dialogs; dismissing is remembered on this device.
 */
import { useEffect, useRef, useState } from "preact/hooks";
import type { DeviceAiState } from "../ai/availability";

const DISMISSED = "panel.deviceNoteDismissed";

function storage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}
function loadDismissed(): boolean {
  try {
    return storage()?.getItem(DISMISSED) === "1";
  } catch {
    return false;
  }
}
function saveDismissed(): void {
  try {
    storage()?.setItem(DISMISSED, "1");
  } catch {
    /* blocked storage: the note just comes back next visit */
  }
}

/** Which states get the note: no on-device AI right now, so answers come from the cloud. */
export function noteFor(state: DeviceAiState): string | null {
  switch (state.kind) {
    case "unsupported":
    case "error":
      return "This browser can't run Panel's on-device AI, so answers come from the cloud. Everything else works the same.";
    case "downloadable":
      return "On-device AI isn't set up in this browser yet, so answers come from the cloud. Everything else works the same.";
    default:
      return null;
  }
}

export function DeviceNote({ state }: { state: DeviceAiState }) {
  const [dismissed, setDismissed] = useState(loadDismissed);
  const [help, setHelp] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (help) heading.current?.focus();
  }, [help]);
  const text = noteFor(state);
  if (!text || (dismissed && !help)) return null;
  return (
    <aside class="note" aria-label="About on-device AI">
      <p>
        {text}{" "}
        <button
          type="button"
          class="button button--link"
          aria-expanded={help}
          aria-controls="device-help"
          onClick={() => setHelp(!help)}
        >
          How to turn on on-device AI →
        </button>
      </p>
      {help ? (
        <section id="device-help" class="sheet" aria-labelledby="device-help-h">
          <h3 id="device-help-h" tabIndex={-1} ref={heading}>
            Turn on on-device AI
          </h3>
          <ol class="help-steps">
            <li>
              Use <strong>Chrome on a computer</strong> (Windows, Mac, Linux or a Chromebook Plus),
              up to date. Phones and other browsers answer from the cloud.
            </li>
            <li>
              The computer needs about 22 GB of free space and a graphics card with more than 4 GB
              of memory, or 16 GB of memory and 4 processor cores.
            </li>
            <li>
              Recent Chrome needs no settings. If Panel still says it can't, open{" "}
              <code>chrome://flags</code>, set <code>#optimization-guide-on-device-model</code> to
              "Enabled BypassPerfRequirement" and <code>#prompt-api-for-gemini-nano</code> to
              "Enabled", then relaunch Chrome.
            </li>
            <li>
              Open <code>chrome://on-device-internals</code> to see whether the model is there and
              ready.
            </li>
            <li>
              Back in Panel, press <strong>Get on-device AI</strong> at the top. The download runs
              once; when it's done Panel says "Ready on this device" and answers without the
              internet.
            </li>
          </ol>
          <p class="muted">
            Type the chrome:// addresses into the address bar; web pages can't open them for you.
          </p>
        </section>
      ) : null}
      <button
        type="button"
        class="button button--secondary button--small"
        onClick={() => {
          saveDismissed();
          setDismissed(true);
          setHelp(false);
        }}
      >
        Got it
      </button>
    </aside>
  );
}
