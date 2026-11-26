/**
 * 5f: the note on Home when this browser can't answer offline (most first visits), and the short
 * help sheet it links to. Plain words; no browser dialogs; dismissing is remembered on this device.
 */
import { useEffect, useRef, useState } from "preact/hooks";
import type { DeviceAiState } from "../ai/availability";
import { Rich } from "./Rich";
import { t } from "./strings";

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

/** Which states get the note: no offline answers right now, so answers come online. */
export function noteFor(state: DeviceAiState): string | null {
  switch (state.kind) {
    case "unsupported":
    case "error":
      return t("note.unsupported");
    case "downloadable":
      return t("note.downloadable");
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
    <aside class="note" aria-label={t("note.label")}>
      <p>
        {text}{" "}
        <button
          type="button"
          class="button button--link"
          aria-expanded={help}
          aria-controls="device-help"
          onClick={() => setHelp(!help)}
        >
          {t("note.how")}
        </button>
      </p>
      {help ? (
        <section id="device-help" class="sheet" aria-labelledby="device-help-h">
          <h3 id="device-help-h" tabIndex={-1} ref={heading}>
            {t("help.title")}
          </h3>
          <ol class="help-steps">
            {(["help.1", "help.2", "help.3", "help.4", "help.5"] as const).map((k) => (
              <li key={k}>
                <Rich text={t(k)} />
              </li>
            ))}
          </ol>
          <p class="muted">{t("help.typed")}</p>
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
        {t("note.ok")}
      </button>
    </aside>
  );
}
