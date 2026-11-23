/**
 * Renders the shared prompt templates. The red-flags prompt (step 1) contains the message and is
 * only ever given to the ONLY_ON_DEVICE model. The cloud prompt is built in privacy/payload.ts.
 */
import redFlagsTemplate from "../../../shared/prompts/redflags.md?raw";
import { stripTemplateComments } from "./privacy/payload";

/** Conservative on-device budget: Android input must stay < 4,000 tokens including the prompt. */
export const MAX_MESSAGE_CHARS = 6000;

export interface RenderedPrompt {
  readonly system: string;
  readonly user: string;
}

function split(template: string): RenderedPrompt {
  const [, afterSystem = ""] = template.split("<!-- SYSTEM -->");
  const [system = "", user = ""] = afterSystem.split("<!-- USER -->");
  return { system: stripTemplateComments(system), user: stripTemplateComments(user) };
}

export function renderRedFlagsPrompt(
  message: string,
  patternHints: readonly string[] = [],
): RenderedPrompt {
  const { system, user } = split(redFlagsTemplate);
  const hints = patternHints.length > 0 ? patternHints.map((h) => `- ${h}`).join("\n") : "- (none)";
  return {
    system: system.replace("{{PATTERN_HINTS}}", () => hints),
    user: user.replace("{{MESSAGE}}", () => message.slice(0, MAX_MESSAGE_CHARS)),
  };
}
