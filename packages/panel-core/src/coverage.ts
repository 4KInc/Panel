/**
 * Never a stand-in program for a job the appliance doesn't do. A goal names functions ("quick dry":
 * dry; "quick wash with extra dry": wash and dry). Each one must be somewhere in what the Scan
 * learned about this appliance: its kind, its usual jobs and requests, its saved tasks, and every
 * control's names, meanings, options and everyday words. A function found nowhere is a can't-do
 * that names it ("This washer doesn't dry."), decided in plain code before any model call, so a
 * washer never answers "quick dry" with its Quick/Mix wash.
 *
 * The part of the goal the appliance can do is offered as a suggestion, never answered silently:
 * "quick wash with extra dry" on a dryer → "Try: extra dry". With nothing left, the suggestion is
 * the same goal with the appliance's own job ("quick dry" on a washer → "quick wash").
 *
 * Generic: the words are per function, in English and the answer languages; nothing here names an
 * appliance or a program. Spin is not dry: "spin dry" never counts as drying, and a washer's spin
 * is mentioned as what it is ("removes water, doesn't dry").
 */
import type { Control, PanelMap } from "./types";

interface Fn {
  readonly name: string;
  /** "This washer doesn't {verb}." */
  readonly verb: string;
  /** The goal asks for it (lower case; English and the answer languages). */
  readonly goal: RegExp;
  /** What the Scan learned says the appliance does it (lower case, English and printed words). */
  readonly on: RegExp;
  /** The goal asks for it in English (a suggestion swaps the word only then). */
  readonly en: RegExp;
}

const FNS: readonly Fn[] = [
  {
    name: "dry",
    verb: "dry",
    goal: /\b(dry|drying|dried|tumble)\b|\bdro(og|gen)|\bsec(ar|ado|a|her|hage|age)\b|séch|\btrockn|\btrocken|烘干|干衣|乾燥|सुखा/,
    on: /\bdr(y|ying|ied|yer|ier)\b|tumble|\bdro(og|gen)|\btrock|séch|\bsec(ado|her|hage)\b|烘|乾燥/,
    en: /\b(dry|drying|dried|tumble)\b/,
  },
  {
    name: "wash",
    verb: "wash",
    goal: /\b(wash|washing|washed|launder)\b|\bwassen\b|\bwasprogramma|\bafwas|\blava(r|do|ge)?\b|\blaver\b|\bwasch|\bwäsch|洗|धो|धुलाई/,
    on: /wash|\bwassen\b|\bwasprogramma|\bafwas|wasch|\blav(ar|ado|age|er)\b|洗/,
    en: /\b(wash|washing|washed|launder)\b/,
  },
  {
    name: "spin",
    verb: "spin",
    goal: /\bspin|centrifug|schleuder|\bessor|脱水|स्पिन/,
    on: /\bspin|centrifug|schleuder|\bessor|脱水/,
    en: /\bspin/,
  },
  {
    name: "rinse",
    verb: "rinse",
    goal: /\brins|\bspoel|aclar|enjuag|\brinç|漂洗|すすぎ/,
    on: /\brins|\bspoel|aclar|enjuag|漂洗|すすぎ/,
    en: /\brins/,
  },
  {
    name: "cook",
    verb: "cook or heat food",
    goal: /\b(cook|cooking|bake|baking|roast|roasting|reheat|heat up|warm up)\b|\bkoken\b|\bbakken\b|opwarmen|cocinar|hornear|calentar|\bkochen\b|\bbacken\b|aufwärmen|erhitzen|\bcuire\b|réchauffer|加热|烹饪|烤|温め|焼|पका|गर्म/,
    on: /cook|bake|roast|heat|warm|grill|broil|micro|oven|fry|fryer|toast|popcorn|defrost|reheat|steam|kook|bak|verwarm|加热|烤/,
    en: /\b(cook|cooking|bake|baking|roast|roasting|reheat|heat up|warm up)\b/,
  },
  {
    name: "cool",
    verb: "cool",
    goal: /\b(cool|cooling|chill|chilling|colder|fridge|refrigerator|freezer)\b|\bkoel|enfri|\bkühl|refroid|制冷|冷却|冷や|ठंडा/,
    on: /\bcool(ing)?\b|\bchill|fridge|refrigerat|\bfreez|\bice\b|\bair condition|\bac\b|\bkoel|kühl|froid|frío|冷/,
    en: /\b(cool|cooling|chill|chilling|colder)\b/,
  },
  {
    name: "freeze",
    verb: "freeze",
    goal: /\b(freeze|freezing|frozen)\b|\bvries|\bbevries|congel|gefrier|\beinfrier|冷冻|冷凍/,
    on: /\bfreez(e|er|ing)\b|\bvries|congel|gefrier|冻|凍/,
    en: /\b(freeze|freezing|frozen)\b/,
  },
  {
    name: "ice",
    verb: "make ice",
    goal: /\b(ice|ice cubes?)\b|\bijs(blokjes)?\b|\bhielo\b|\beis(würfel)?\b|\bglaçons?\b|冰块|製氷|氷/,
    on: /\bice\b|\bijs\b|\bhielo\b|\beis\b|glaçon|冰|氷/,
    en: /\b(ice|ice cubes?)\b/,
  },
  {
    name: "fan",
    verb: "have a fan",
    goal: /\bfan\b|ventilat|\bventilador\b|\blüfter\b|风扇|ファン|पंखा/,
    on: /\bfan\b|ventil|airflow|air flow|blow|lüfter|风|ファン|purif/,
    en: /\bfan\b|ventilat/,
  },
];

/** "Spin dry" removes water; it doesn't dry. Never counted as drying (map or goal). */
const NOT_DRY =
  /\bspin[\s-]*dr(y|ying)\b|\bcentrifug\w*\b|\bdrip[\s-]*dry\b|\bdry[\s-]*clean\w*\b/g;

const low = (s: string | null | undefined) => (s ?? "").toLowerCase();

function controlTexts(c: Control): string[] {
  return [
    c.label,
    c.meaning,
    c.printedText,
    c.function,
    c.holdFunction,
    c.target,
    c.icon,
    ...c.options,
    ...(c.printedOptions ?? []),
    ...(c.aliases ?? []),
    ...(c.optionAliases ?? []).flatMap((o) => [o.option, ...o.aliases]),
  ].map(low);
}

/** Everything the Scan learned about what this appliance does, lower case, "spin dry" taken out. */
export function learnedText(map: PanelMap): string {
  return [
    map.appliance,
    map.programWord,
    ...(map.usualJobs ?? []),
    ...(map.genericGoals ?? []),
    ...map.recipes.flatMap((r) => [r.goal, ...r.options.map((o) => o.label)]),
    ...map.controls.filter((c) => !c.statusLight).flatMap(controlTexts),
  ]
    .map(low)
    .join(" | ")
    .replace(NOT_DRY, " ");
}

/** The functions a goal asks for, in the order they're listed above ("dry", "wash"). */
export function goalFunctions(goal: string): Fn[] {
  const g = low(goal).replace(NOT_DRY, " ");
  return FNS.filter((f) => f.goal.test(g));
}

/** What the appliance can't do, with what it can instead. */
export interface Lacks {
  /** The function nothing on the appliance does ("dry"). */
  readonly fn: string;
  /** "This washer doesn't {verb}." */
  readonly verb: string;
  /** The goal to offer instead ("extra dry"; "quick wash"), or null when there's nothing close. */
  readonly tryGoal: string | null;
  /** The appliance's spin, when the missing job is drying ("Spin/Drain"): "removes water, doesn't dry". */
  readonly spin: string | null;
}

/** Joining words between the parts of one goal, in the answer languages. */
const JOIN =
  /\s*(?:,|\+|&|\bwith\b|\band\b|\bthen\b|\bplus\b|\bmet\b|\ben\b|\bcon\b|\by\b|\bmit\b|\bund\b|\bavec\b|\bet\b|\bpuis\b|\bdan\b|\bdaarna\b)\s*/i;

/** Numbers and units that belong to the missing job ("40 minutes", "60 °C"). */
const AMOUNTS =
  /\b\d+(?:[.,]\d+)?\s*(?:minutes?|mins?|min|m|hours?|hrs?|h|uur|minuten|minutos|°\s*[cf]?|degrees?|graden)?(?=\s|$|[.,!?'’])['’]?/gi;

const tidy = (s: string) =>
  s
    .replace(AMOUNTS, " ")
    .replace(/\b(for|in|at|voor|op|de|para|für|pour)\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[,.;:\s]+|[,.;:\s]+$/g, "");

/** Jobs close enough that one stands in as a suggestion for the other (laundry; cold). */
const FAMILIES: readonly (readonly string[])[] = [
  ["wash", "dry", "spin", "rinse"],
  ["cool", "freeze", "ice"],
];
const family = (name: string) => FAMILIES.find((f) => f.includes(name)) ?? [name];

/** The appliance's own job (by its kind) in the missing job's family ("washer", dry → wash), or null. */
function ownJob(map: PanelMap, covered: readonly Fn[], missing: Fn): Fn | null {
  const near = covered.filter((f) => f !== missing && family(missing.name).includes(f.name));
  const kind = low(map.appliance).replace(NOT_DRY, " ");
  return near.find((f) => f.on.test(kind)) ?? null;
}

/** The spin control or option the Scan read, by its English name ("Spin/Drain"), if any. */
function spinName(map: PanelMap): string | null {
  const spin = FNS.find((f) => f.name === "spin") as Fn;
  for (const c of map.controls) {
    if (c.statusLight) continue;
    const opt = c.options.find((o) => spin.on.test(low(o)));
    if (opt) return opt;
    if (spin.on.test(low(c.meaning ?? c.label))) return c.meaning ?? c.label;
  }
  return null;
}

/**
 * The first function the goal asks for that nothing on this appliance does, with the closest thing
 * it can do; null when every function the goal names is covered (or it names none).
 */
export function lacksFunction(map: PanelMap, goal: string): Lacks | null {
  const asked = goalFunctions(goal);
  if (!asked.length) return null;
  const text = learnedText(map);
  const missing = asked.find((f) => !f.on.test(text));
  if (!missing) return null;
  const covered = FNS.filter((f) => f.on.test(text));
  // The parts of the goal that don't ask for anything missing ("extra dry" of "quick wash with
  // extra dry"): offered on their own, when they still ask for something this appliance does.
  const absent = asked.filter((f) => !f.on.test(text));
  const parts = goal.split(JOIN).filter(Boolean);
  const kept = parts.filter((p) => !absent.some((f) => f.goal.test(low(p).replace(NOT_DRY, " "))));
  const rest = tidy(kept.join(" "));
  let tryGoal: string | null = null;
  if (kept.length < parts.length && rest && goalFunctions(rest).length) tryGoal = rest;
  else {
    // Nothing left of its own: the same goal with this appliance's job ("quick dry" → "quick wash"),
    // without the missing job's numbers.
    const own = ownJob(map, covered, missing);
    // A goal in another language: the job's own name ("Wash"), never "Wash rápido".
    if (own && !absent.every((f) => f.en.test(low(goal).replace(NOT_DRY, " ")))) tryGoal = own.name;
    else if (own) {
      let swapped = low(goal).replace(NOT_DRY, " ");
      // Whole words: "drying" → "wash", never "washing" + "ing".
      for (const f of absent)
        swapped = swapped.replace(new RegExp(`(?:${f.goal.source})[^\\s,.]*`, "g"), own.name);
      const t = tidy(swapped);
      tryGoal = t && t !== own.name && t.includes(own.name) ? t : own.name;
    }
  }
  return {
    fn: missing.name,
    verb: missing.verb,
    tryGoal: tryGoal ? tryGoal.charAt(0).toUpperCase() + tryGoal.slice(1) : null,
    // A washer's spin, said as what it is; never a microwave's turntable.
    spin: missing.name === "dry" && ownJob(map, covered, missing) ? spinName(map) : null,
  };
}

/** "This washer doesn't dry." */
export const lacksLine = (appliance: string, l: Pick<Lacks, "verb">) =>
  `This ${appliance} doesn't ${l.verb}.`;

/** "Spin/Drain removes water, but it doesn't dry." */
export const spinLine = (spin: string) => `${spin} removes water, but it doesn't dry.`;
