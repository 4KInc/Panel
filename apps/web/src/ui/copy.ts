import type { DeviceAiState } from "../ai/availability";
import type { RanOn } from "../ai/routing";
import type { Lang } from "@panel/core";
import { t, tl } from "./strings";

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
export function answeredWhere(ranOn: RanOn, lang: Lang = "en"): string {
  return ranOn === "cloud" ? tl(lang, "where.online") : tl(lang, "where.device");
}

/** Tap the chip: the one-line detail, with the time it took. */
export function answeredDetail(ranOn: RanOn, latencyMs: number, lang: Lang = "en"): string {
  const s = (latencyMs / 1000).toFixed(1);
  return ranOn === "cloud"
    ? tl(lang, "where.online.detail")
    : tl(lang, "where.device.detail", { s });
}

/**
 * The can't-do line: "This dryer can't make toast." The appliance is its name without anything in
 * brackets ("Dryer (Dutch labels)" → "dryer"); a goal that doesn't start with a verb is quoted.
 */
export function cantLine(
  name: string,
  goal: string,
  lang: Lang = "en",
  tr: (s: string) => string = (s) => s,
): string {
  const appliance = lang === "en" ? applianceWord(name) : tr(applianceWord(name));
  const g = goal.trim().replace(/[.!?,;:]+$/, "");
  const first = g.split(/\s+/)[0]?.toLowerCase() ?? "";
  const noVerb = !g || /^\d/.test(first) || ["a", "an", "the", "some", "my"].includes(first);
  return noVerb
    ? tl(lang, "cant.do", { appliance, goal: g })
    : tl(lang, "cant.verb", { appliance, goal: g.charAt(0).toLowerCase() + g.slice(1) });
}

/**
 * A job the appliance doesn't do (decided in code): "This washer doesn't dry." Other languages use
 * the can't-do template with the job in that language ("Dit apparaat kan “drogen” niet.").
 */
export function lacksLine(
  name: string,
  verb: string,
  lang: Lang = "en",
  tr: (s: string) => string = (s) => s,
): string {
  return lang === "en"
    ? t("cant.lacks", { appliance: applianceWord(name), verb })
    : tl(lang, "cant.verb", { appliance: tr(applianceWord(name)), goal: tr(verb) });
}

/** The appliance's name for a sentence: no brackets, lower case; "appliance" if long or empty. */
export function applianceWord(name: string): string {
  const bare = name
    .replace(/\([^)]*\)/g, "")
    .trim()
    .toLowerCase();
  return bare && bare.split(/\s+/).length <= 3 ? bare : t("cant.appliance");
}

/** No button for the function the goal names: say so and ask for a tap on the photo. */
export function missingLine(
  name: string,
  fn: string,
  lang: Lang = "en",
  tr: (s: string) => string = (s) => s,
): string {
  if (lang === "en") return t("missing.line", { fn, appliance: applianceWord(name) });
  return tl(lang, "missing.line", { fn: tr(fn), appliance: tr(applianceWord(name)) });
}
