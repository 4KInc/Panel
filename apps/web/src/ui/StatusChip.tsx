import type { DeviceAiState } from "../ai/availability";
import { chipText } from "./copy";
import { t } from "./strings";

interface Props {
  readonly state: DeviceAiState;
  /** Must be wired to a click: Chrome only starts the download from a user gesture. */
  readonly onGetDeviceAi: () => void;
}

/** Always-visible status: warming up, works offline, or answers online. Plain words, no jargon. */
export function StatusChip({ state, onGetDeviceAi }: Props) {
  const canDownload = state.kind === "downloadable" || state.kind === "error";
  const progress = state.kind === "downloading" ? state.progress : null;
  const busy =
    state.kind === "checking" || state.kind === "warming" || state.kind === "downloading";
  // Plain text, no pill: a small spinner while it's getting ready, else a quiet dot.
  return (
    <div class={`chip chip--plain chip--${state.kind}`} role="status" aria-live="polite">
      <span class={busy ? "spinner" : "chip__dot"} aria-hidden="true" />
      <span class="chip__text">{chipText(state)}</span>
      {progress !== null && (
        <progress class="chip__progress" max={1} value={progress} aria-label={t("status.progress")}>
          {Math.round(progress * 100)}%
        </progress>
      )}
      {canDownload && (
        <button type="button" class="button button--small" onClick={onGetDeviceAi}>
          {state.kind === "error" ? t("status.retry") : t("status.get")}
        </button>
      )}
    </div>
  );
}
