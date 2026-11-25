/** Scoring rules from the spike brief. Pure functions. */

export interface PanelExpected {
  readonly file: string;
  readonly goal: string;
  readonly expected: readonly string[];
}
export interface SinkExpected {
  readonly file: string;
  readonly productType: string;
  readonly signalWord: string;
  readonly mixWarnings: readonly string[];
  readonly activeIngredients: readonly string[];
}

export interface PanelOutput {
  controls: {
    label: string;
    type: string;
    approxRegion: { x: number; y: number; w: number; h: number };
  }[];
  steps: { order: number; controlLabel: string; action: string }[];
  top3PerStep: string[][];
  confidence: number;
}
export interface SinkOutput {
  productType: string;
  top3ProductTypes: string[];
  signalWord: string;
  mixWarnings: string[];
  activeIngredients: string[];
  confidence: number;
}

export const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Equal after normalising, or (for words ≥ 3 chars) one contains the other: "Defrost" ~ "Auto Defrost". */
export function labelMatch(expected: string, got: string): boolean {
  const a = norm(expected);
  const b = norm(got);
  if (!a || !b) return false;
  if (a === b) return true;
  return a.length >= 3 && b.length >= 3 && (a.includes(b) || b.includes(a));
}

// ---------- Panel: tolerant matching ----------

const DIGIT_WORDS: Record<string, string> = {
  zero: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
};

/** Lowercase tokens. Symbols become words first: ▲ ^ ↑ → up, ▼ ↓ → down, + → plus, − → minus. */
export function tokens(s: string): string[] {
  // A control whose whole label is a "v" (or "^") is an arrow icon.
  if (/^\s*[vV]\s*$/.test(s)) return ["down"];
  if (/^\s*-\s*$/.test(s)) return ["minus"];
  // A TV remote's "*" key is the Options button.
  if (/^\s*\*\s*$/.test(s)) return ["options"];
  const t = s
    .toLowerCase()
    .replace(/[▲△↑^]/g, " up ")
    .replace(/[▼▽↓]/g, " down ")
    .replace(/\+/g, " plus ")
    .replace(/[−–]/g, " minus ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return t ? t.split(" ").map((w) => DIGIT_WORDS[w] ?? w) : [];
}

/** "Defrost Weight/Time" → [["defrost"], ["weight","time"]]: each word, with "/" alternatives. */
function words(label: string): string[][] {
  return label
    .split(/\s+/)
    .map((w) => w.split("/").flatMap(tokens))
    .filter((alts) => alts.length > 0);
}

function special(expected: string, text: string): boolean | null {
  const e = tokens(expected).join(" ");
  const c = new Set(tokens(text));
  if (e === "up arrow") return c.has("up") || c.has("increase") || c.has("raise");
  if (e === "down arrow") return c.has("down") || c.has("decrease") || c.has("lower");
  if (e === "plus") return c.has("plus") || c.has("increase");
  if (e === "minus") return c.has("minus") || c.has("decrease");
  if (e === "system switch to heat") {
    return (c.has("system") || c.has("switch")) && c.has("heat");
  }
  return null;
}

/**
 * Does a model-named control match the expected label? Case/punctuation-insensitive, extra words
 * ignored ("Press the Bake button" ✓ Bake), "/" alternatives ("Start" ✓ Start/Pause), and the
 * head word suffices for multi-word labels ("Defrost" ✓ Defrost Weight/Time). A candidate that is
 * exactly a DIFFERENT control on this panel is rejected ("Delay Start" ✗ Start).
 */
export function controlMatch(
  expected: string,
  candidate: string,
  inventory: readonly string[] = [],
): boolean {
  const sp = special(expected, candidate);
  if (sp !== null) return sp;
  const c = tokens(candidate);
  if (c.length === 0) return false;
  const cs = new Set(c);
  const ws = words(expected);
  if (ws.length === 0) return false;
  const exp = tokens(expected).join(" ");
  const cj = c.join(" ");
  for (const other of inventory) {
    const o = tokens(other).join(" ");
    if (o && o !== exp && o === cj) return false;
  }
  if (ws.every((alts) => alts.some((a) => cs.has(a)))) return true;
  return ws.length > 1 && (ws[0] ?? []).some((a) => cs.has(a));
}

export interface PanelScore {
  readonly strict: boolean;
  readonly loose: boolean;
  readonly stepHits: readonly boolean[];
  readonly hallucinations: readonly string[];
  readonly stepsReturned: number;
}

type Step = PanelOutput["steps"][number];

export function scorePanel(
  exp: PanelExpected,
  out: PanelOutput,
  inventory: readonly string[] = [],
): PanelScore {
  const steps: Step[] = [...(out.steps ?? [])].sort((a, b) => a.order - b.order);
  const top3 = out.top3PerStep ?? [];
  const candidatesFor = (i: number): string[] => [...(top3[i] ?? []), steps[i]?.controlLabel ?? ""];
  const stepText = (i: number): string =>
    [steps[i]?.controlLabel, steps[i]?.action, ...(top3[i] ?? [])].filter(Boolean).join(" ");

  const hitAt = (label: string, i: number, useAction: boolean): boolean => {
    if (special(label, "") !== null && tokens(label).join(" ") === "system switch to heat") {
      return controlMatch(label, stepText(i), inventory);
    }
    const cands = candidatesFor(i);
    if (useAction && steps[i]?.action) cands.push(steps[i]?.action ?? "");
    return cands.some((cand) => controlMatch(label, cand, inventory));
  };

  // Strict: expected step i appears in step i's top3 or as its controlLabel.
  const stepHits = exp.expected.map((label, i) => hitAt(label, i, false));
  const strict = stepHits.length > 0 && stepHits.every(Boolean);

  // Loose: every expected control appears somewhere in the returned steps, in order.
  let j = 0;
  for (let i = 0; i < steps.length && j < exp.expected.length; i++) {
    if (hitAt(exp.expected[j] as string, i, true)) j++;
  }
  const loose = exp.expected.length > 0 && j === exp.expected.length;

  // Hallucination: a step whose control isn't on the panel (per the hand-made inventory).
  const hallucinations = inventory.length
    ? steps
        .map((s) => s.controlLabel)
        .filter((label) => tokens(label).length > 0)
        .filter(
          (label) => !inventory.some((inv) => controlMatch(inv, label) || controlMatch(label, inv)),
        )
    : [];

  return { strict, loose, stepHits, hallucinations, stepsReturned: steps.length };
}

// ---------- Sink ----------

/** Product types treated as the same thing. */
const TYPE_GROUPS: readonly (readonly string[])[] = [
  [
    "multi purpose cleaner",
    "multipurpose cleaner",
    "all purpose cleaner",
    "multi surface cleaner",
    "disinfectant spray",
  ],
  [
    "dish soap",
    "dishwashing liquid",
    "dish detergent",
    "dishwashing soap",
    "dish liquid",
    "dishwashing detergent",
  ],
];

function typeGroup(t: string): number {
  const n = norm(t);
  return TYPE_GROUPS.findIndex((g) => g.some((x) => n === x || n.includes(x)));
}

/** "toilet cleaner" ✓ "toilet bowl cleaner": substring, ≥2/3 word overlap, or same synonym group. */
export function productTypeMatch(expected: string, got: string): boolean {
  if (labelMatch(expected, got)) return true;
  const g = typeGroup(expected);
  if (g !== -1 && g === typeGroup(got)) return true;
  const a = new Set(norm(expected).split(" "));
  const b = new Set(norm(got).split(" "));
  const inter = [...a].filter((w) => b.has(w)).length;
  return inter / new Set([...a, ...b]).size >= 2 / 3;
}

/** Fuzzy phrase match: ≥ 70% of the expected phrase's words appear in one returned phrase. */
export function phraseFound(expected: string, got: readonly string[]): boolean {
  const e = norm(expected).split(" ").filter(Boolean);
  return got.some((g) => {
    const words = new Set(norm(g).split(" "));
    return e.length > 0 && e.filter((w) => words.has(w)).length / e.length >= 0.7;
  });
}

/** Letters only, parentheticals like "(C12-16)" dropped: "Alkyl (C12-16) dimethylbenzyl…" ✓. */
const chem = (s: string) =>
  s
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[^a-z]/g, "");
export function ingredientFound(expected: string, got: readonly string[]): boolean {
  const e = chem(expected);
  return got.some((g) => {
    const c = chem(g);
    return c.length >= 6 && (c.includes(e) || e.includes(c));
  });
}

export interface SinkScore {
  readonly typeOk: boolean;
  readonly signalWordOk: boolean;
  readonly mixFound: number;
  readonly mixTotal: number;
  readonly missingMix: readonly string[];
  readonly ingFound: number;
  readonly ingTotal: number;
  readonly pass: boolean;
}

export function scoreSink(exp: SinkExpected, out: SinkOutput): SinkScore {
  const typeOk = [out.productType, ...(out.top3ProductTypes ?? [])].some((t) =>
    productTypeMatch(exp.productType, t ?? ""),
  );
  const signalWordOk = norm(exp.signalWord) === norm(out.signalWord ?? "");
  const missingMix = exp.mixWarnings.filter((m) => !phraseFound(m, out.mixWarnings ?? []));
  const ingFound = exp.activeIngredients.filter((i) =>
    ingredientFound(i, out.activeIngredients ?? []),
  ).length;
  return {
    typeOk,
    signalWordOk,
    mixFound: exp.mixWarnings.length - missingMix.length,
    mixTotal: exp.mixWarnings.length,
    missingMix,
    ingFound,
    ingTotal: exp.activeIngredients.length,
    pass: typeOk && signalWordOk && missingMix.length === 0,
  };
}

export function median(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
}
