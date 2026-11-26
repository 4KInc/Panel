import type { DeviceAiState } from "../ai/availability";
import type { RanOn } from "../ai/routing";
import { t } from "./strings";

export const SAFETY_LINE = "Check the display before pressing Start.";

export function chipText(state: DeviceAiState): string {
  switch (state.kind) {
    case "checking":
      return t("status.checking");
    case "ready":
      return t("status.ready");
    case "warming":
      return t("status.warming");
    case "downloadable":
      return t("status.downloadable");
    case "downloading":
      return state.progress === null
        ? t("status.downloading")
        : t("status.downloadingPct", { pct: Math.round(state.progress * 100) });
    case "error":
      return t("status.error");
    case "unsupported":
      return t("status.unsupported");
  }
}

/** The answer chip: where it was worked out, in what it means for you. */
export function answeredWhere(ranOn: RanOn): string {
  return ranOn === "cloud" ? t("where.online") : t("where.device");
}

/** Tap the chip: the one-line detail, with the time it took. */
export function answeredDetail(ranOn: RanOn, latencyMs: number): string {
  const s = (latencyMs / 1000).toFixed(1);
  return ranOn === "cloud" ? t("where.online.detail") : t("where.device.detail", { s });
}

/**
 * The can't-do line: "This dryer can't make toast." The appliance is its name without anything in
 * brackets ("Dryer (Dutch labels)" → "dryer"); a goal that doesn't start with a verb is quoted.
 */
export function cantLine(name: string, goal: string): string {
  const bare = name
    .replace(/\([^)]*\)/g, "")
    .trim()
    .toLowerCase();
  const appliance = bare && bare.split(/\s+/).length <= 3 ? bare : t("cant.appliance");
  const g = goal.trim().replace(/[.!?,;:]+$/, "");
  const first = g.split(/\s+/)[0]?.toLowerCase() ?? "";
  const noVerb = !g || /^\d/.test(first) || ["a", "an", "the", "some", "my"].includes(first);
  return noVerb
    ? t("cant.do", { appliance, goal: g })
    : t("cant.verb", { appliance, goal: g.charAt(0).toLowerCase() + g.slice(1) });
}
