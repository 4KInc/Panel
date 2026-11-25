/** Plain-language copy for older adults. No jargon ("website", not "domain"). Never says "safe". */
import { REASON_COPY, type FlagKind, type RequestType } from "@second-look/core";
import type { DeviceAiState } from "../ai/availability";
import type { DegradedReason } from "../pipeline/deviceCheck";

export function flagText(kind: FlagKind): string {
  return REASON_COPY[`FLAG_${kind}`];
}

export function requestText(type: RequestType): string {
  return REASON_COPY[`REQUEST_${type}`];
}

export const DEGRADED_COPY: Readonly<Record<DegradedReason, { title: string; body: string }>> = {
  unsupported: {
    title: "A limited check on this computer",
    body: "This computer can't run the private on-device check, so we'll check only the phone number and website in the message.",
  },
  "not-set-up": {
    title: "A limited check for now",
    body: "The private on-device check isn't set up on this computer yet, so we'll check only the phone number and website in the message. You can set it up with the “Get on-device AI” button at the top.",
  },
  "check-failed": {
    title: "A limited check this time",
    body: "The private on-device check didn't finish this time, so we'll check only the phone number and website in the message.",
  },
};

export function chipText(state: DeviceAiState): string {
  switch (state.kind) {
    case "checking":
      return "Checking this computer…";
    case "ready":
      return "Ready on this device";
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

export const FOUND_IN_MESSAGE_LABEL = "Found in the message — do not use these to contact anyone";

export function formatSeconds(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} seconds`;
}
