/**
 * The on-device model configuration, shared by the availability check (availability.ts) and the
 * Firebase AI Logic device model (hybrid.ts). Chrome's LanguageModel.availability() must be asked
 * with the SAME options that create() will use, or the answer may not match.
 * Text in, text out, English only (the Firebase SDK otherwise defaults to also expecting images).
 * No Firebase imports here.
 */
export const DEVICE_LANGUAGE_OPTIONS = {
  expectedInputs: [{ type: "text" as const, languages: ["en"] }],
  expectedOutputs: [{ type: "text" as const, languages: ["en"] }],
};
