import type { DeviceAiState } from "../ai/availability";
import { chipText } from "./copy";

interface Props {
  readonly state: DeviceAiState;
  /** Must be wired to a click: Chrome only starts the download from a user gesture. */
  readonly onGetDeviceAi: () => void;
}

/** Always-visible on-device model status. Plain words, no jargon. */
export function StatusChip({ state, onGetDeviceAi }: Props) {
  const canDownload = state.kind === "downloadable" || state.kind === "error";
  const progress = state.kind === "downloading" ? state.progress : null;
  return (
    <div class={`chip chip--${state.kind}`} role="status" aria-live="polite">
      <span class="chip__dot" aria-hidden="true" />
      <span class="chip__text">{chipText(state)}</span>
      {progress !== null && (
        <progress class="chip__progress" max={1} value={progress} aria-label="Download progress">
          {Math.round(progress * 100)}%
        </progress>
      )}
      {canDownload && (
        <button type="button" class="button button--small" onClick={onGetDeviceAi}>
          {state.kind === "error" ? "Try again" : "Get on-device AI"}
        </button>
      )}
    </div>
  );
}
