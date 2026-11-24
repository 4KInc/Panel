/** Prompts and JSON response constraints for the two ideas. */

const region = {
  type: "object",
  properties: {
    x: { type: "number", minimum: 0, maximum: 1 },
    y: { type: "number", minimum: 0, maximum: 1 },
    w: { type: "number", minimum: 0, maximum: 1 },
    h: { type: "number", minimum: 0, maximum: 1 },
  },
  required: ["x", "y", "w", "h"],
  additionalProperties: false,
};

export const PANEL_SCHEMA = {
  type: "object",
  properties: {
    controls: {
      type: "array",
      maxItems: 24,
      items: {
        type: "object",
        properties: {
          label: { type: "string" },
          type: {
            type: "string",
            enum: ["button", "dial", "knob", "touch-area", "switch", "other"],
          },
          approxRegion: region,
        },
        required: ["label", "type", "approxRegion"],
        additionalProperties: false,
      },
    },
    steps: {
      type: "array",
      maxItems: 8,
      items: {
        type: "object",
        properties: {
          order: { type: "integer" },
          controlLabel: { type: "string" },
          action: { type: "string" },
        },
        required: ["order", "controlLabel", "action"],
        additionalProperties: false,
      },
    },
    top3PerStep: {
      type: "array",
      maxItems: 8,
      items: { type: "array", minItems: 3, maxItems: 3, items: { type: "string" } },
    },
    confidence: { type: "number", minimum: 0, maximum: 1 },
  },
  required: ["controls", "steps", "top3PerStep", "confidence"],
  additionalProperties: false,
};

export const SINK_SCHEMA = {
  type: "object",
  properties: {
    productType: { type: "string" },
    top3ProductTypes: { type: "array", minItems: 3, maxItems: 3, items: { type: "string" } },
    signalWord: { type: "string", enum: ["DANGER", "WARNING", "CAUTION", "NONE"] },
    mixWarnings: { type: "array", maxItems: 3, items: { type: "string" } },
    activeIngredients: { type: "array", maxItems: 6, items: { type: "string" } },
    confidence: { type: "number", minimum: 0, maximum: 1 },
  },
  required: [
    "productType",
    "top3ProductTypes",
    "signalWord",
    "mixWarnings",
    "activeIngredients",
    "confidence",
  ],
  additionalProperties: false,
};

export const SYSTEM_PROMPT =
  "You read photos carefully and answer only with JSON that matches the requested shape. Use the exact text printed on labels and buttons when you can read it.";

export function panelPrompt(goal: string): string {
  return [
    "This photo shows the control panel of a home appliance.",
    `The user's goal: "${goal}".`,
    "1. List the controls you can see: their printed label (exact text, or a short description if there is no text), type, and approximate position as a box (x, y, width, height) in fractions 0–1 of the image, measured from the top-left corner.",
    "2. List the steps to reach the goal, in order: which control to use and what to do (press, turn, hold, enter a number).",
    "3. For each step, give your top 3 candidate control labels, best first (top3PerStep, same order as steps).",
    "4. confidence: 0–1.",
  ].join("\n");
}

export function sinkPrompt(): string {
  return [
    "Read this household product label.",
    "productType: 1-3 words (e.g. toilet bowl cleaner, dish soap). top3ProductTypes: best 3 guesses.",
    "signalWord: as printed (DANGER, WARNING, CAUTION) or NONE.",
    'mixWarnings: exact phrases warning against mixing (e.g. "Never use with chlorine bleach"), else [].',
    'activeIngredients: only names listed under "Active ingredients", else [].',
  ].join("\n");
}
