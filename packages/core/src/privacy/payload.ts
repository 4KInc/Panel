/**
 * Builds the exact request body for the cloud indicator check (step 4).
 * Accepts `Indicators` only — never a string — and re-verifies at runtime that it came from the gate.
 * The returned `prompt` is what goes over the network; the UI shows it in "What was sent".
 */
import cloudCheckTemplate from "../../../../shared/prompts/cloudcheck.md?raw";
import { DOMAIN_PATTERN } from "../schemas";
import { assertIndicators, type Indicators } from "./gate";

export interface CloudCheckRequest {
  readonly prompt: string;
  /** Pretty JSON of exactly the indicators included in `prompt`, for the "What was sent" panel. */
  readonly sentJson: string;
}

/** Strip the leading HTML comment block used for template documentation. */
export function stripTemplateComments(template: string): string {
  return template.replace(/<!--[\s\S]*?-->\s*/g, "").trim();
}

export function buildCloudCheckRequest(
  indicators: Indicators,
  officialDomains: readonly string[] = [],
): CloudCheckRequest {
  assertIndicators(indicators);
  // Official domains come from the curated directory; still validate so nothing else slips in.
  const safeOfficial = officialDomains
    .map((d) => d.toLowerCase())
    .filter((d) => DOMAIN_PATTERN.test(d) && d.length <= 253);
  const sentJson = JSON.stringify(indicators, null, 2);
  const prompt = stripTemplateComments(cloudCheckTemplate)
    .replace("{{INDICATORS_JSON}}", () => sentJson)
    .replace("{{OFFICIAL_DOMAINS_JSON}}", () => JSON.stringify(safeOfficial));
  return { prompt, sentJson };
}
