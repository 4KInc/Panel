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

/**
 * Message length per on-device call. Chrome's on-device budget is 9,216 tokens (prompt, schema
 * and output share it); ~3,000 characters is ~750 tokens, leaving room for the system prompt and
 * response constraint, and also fits Android's < 4,000-token limit.
 */
export const CHUNK_CHARS = 3000;
/** Soft limit for the paste box. Longer text is accepted, but only this much is checked on-device. */
export const SOFT_LIMIT_CHARS = 9000;
export const MAX_CHUNKS = Math.ceil(SOFT_LIMIT_CHARS / CHUNK_CHARS);
