import type { DeviceAiState } from "../ai/availability";
import type { RanOn } from "../ai/routing";

export const SAFETY_LINE = "Check the display before pressing Start.";

export function chipText(state: DeviceAiState): string {
  switch (state.kind) {
    case "checking":
      return "Checking this computer…";
    case "ready":
      return "Ready on this device";
    case "warming":
      return "Getting ready…";
    case "downloadable":
      return "On-device AI is not set up yet";
    case "downloading":
      return state.progress === null
        ? "Getting on-device AI…"
        : `Getting on-device AI… ${Math.round(state.progress * 100)}%`;
    case "error":
      return "On-device AI couldn't be set up";
    case "unsupported":
      return "This computer can't run on-device AI";
  }
}

/** Shown under every answer: where it was worked out. */
export function answeredWhere(ranOn: RanOn): string {
  return ranOn === "cloud" ? "Answered online" : "Answered on this device";
}
