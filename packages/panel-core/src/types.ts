/** Panel map, recipe and step types. Pure data; shared with the Kotlin port via JSON vectors. */
export const KINDS = [
  "button",
  "toggle",
  "arrow_up",
  "arrow_down",
  "dial",
  "dial_position",
  "keypad_digit",
  "slider",
] as const;
export type Kind = (typeof KINDS)[number];

export const GROUPS = [
  "power",
  "cycle",
  "option",
  "temperature",
  "time",
  "keypad",
  "start",
  "cancel",
  "navigation",
  "volume",
  "channel",
  "mode",
  "other",
] as const;
export type Group = (typeof GROUPS)[number];

/**
 * What part a control plays, from the Scan (never from its words): rules check these, not names.
 * start: starts or resumes the main job; cancel: stops, pauses or clears; off: switches it off;
 * setsTime / setsPower / setsAmount: sets a time, a power level, an amount (then digits or arrows);
 * addsTime: each press adds a fixed time; hasHold: holding it does something; dial: turned;
 * programSelector: picks the main program; optionSelector: adds or changes an option.
 */
export const ROLES = [
  "start",
  "cancel",
  "off",
  "setsTime",
  "setsPower",
  "setsAmount",
  "addsTime",
  "hasHold",
  "dial",
  "programSelector",
  "optionSelector",
] as const;
export type Role = (typeof ROLES)[number];

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Control {
  id: string;
  label: string;
  kind: Kind;
  group: Group;
  function: string;
  box: Box;
  pressMode: "press" | "hold";
  holdSeconds: number | null;
  /** What holding does when it differs from pressing ("control lock", "fast freeze"). */
  holdFunction: string | null;
  /** Printed options the control steps through or selects (lights next to a Cycles button). */
  options: string[];
  isIconOnly: boolean;
  confidence: number;
  mergedOrUncertain: boolean;
  /** dial_position: the id of the dial it belongs to. */
  dial?: string;
  /** Set when a person confirmed or renamed it in the confirm step. */
  confirmed?: boolean;
  /**
   * The person said what holding it does is unknown: never suggest a hold, and press it only
   * when the goal names it (a fridge's speaker button).
   */
  holdUnknown?: boolean;
  /** A status light, not a button ("Clean", "Sanitized"): never pressed. */
  statusLight?: boolean;
  /**
   * Two-button hold: the id of the other button held together with this one (a bracket or key
   * symbol printed across both, "3 sec."). Both carry it, with the same holdSeconds/holdFunction.
   */
  holdWith?: string;
  /** A button that adds time ("Add 30 Sec"): seconds added per press; null when unknown. */
  addsSeconds?: number | null;
  /** From a Scan: the text exactly as printed, in any script ("加热"). `label` is the English name. */
  printedText?: string;
  /** From a Scan: the printed text's language, in English words ("Chinese"). */
  language?: string;
  /** From a Scan: a short English meaning ("Heat"). Older maps: the label (see meaningOf). */
  meaning?: string;
  /** From a Scan, icon-only controls: the icon ("snowflake icon"). */
  icon?: string;
  /** From a Scan: `options` exactly as printed, same order, when printed in another language. */
  printedOptions?: string[];
  /** From a Scan: the part it plays (see ROLES). Absent on old maps: a logged word fallback. */
  roles?: Role[];
  /** From a Scan: what it acts on ("left zone temperature"), from its label and the heading over it. */
  target?: string;
  /** From a Scan: 5–10 everyday phrasings a person might use for it ("darker", "start it"). */
  aliases?: string[];
  /** From a Scan: the options that mean off, in any language. */
  offOptions?: string[];
  /** From a Scan: everyday words for each option ("Dark": burnt, well done). */
  optionAliases?: { option: string; aliases: string[] }[];
  /** From a Scan: what a person calls it (button, knob, ring, wheel, dial, slider, switch). */
  noun?: string;
}

export type RecipeAction =
  "press" | "hold" | "press_until" | "enter_time" | "enter_number" | "set_number" | "choose";
export const RECIPE_ACTIONS: readonly RecipeAction[] = [
  "press",
  "hold",
  "press_until",
  "enter_time",
  "enter_number",
  "set_number",
  "choose",
];
export const PARAMS = ["minutes", "seconds", "power", "temperature", "count", "option"] as const;
export type ParamName = (typeof PARAMS)[number];

export interface RecipeStep {
  action: RecipeAction;
  controlId?: string;
  /** set_number: the arrows. */
  upId?: string;
  downId?: string;
  param?: ParamName;
  seconds?: number;
  /** press_until: the light or word to reach; "{option}" means the filled option. */
  until?: string;
  /** The appliance needs this step even when the person doesn't mention it (kept by R2). */
  required?: boolean;
}
export interface Recipe {
  id: string;
  goal: string;
  params: ParamName[];
  /** For the "option" param: which control each option label means. */
  options: { label: string; controlId: string }[];
  steps: RecipeStep[];
}

export interface PanelMap {
  appliance: string;
  /** `text`: what the display shows, exactly as printed (any script), when the Scan read it. */
  display: { currentValue: number | null; unit: string | null; text?: string | null };
  controls: Control[];
  recipes: Recipe[];
  /**
   * From a Scan only, never saved: degrees clockwise the photo must turn for its printed text to
   * read normally. The app turns the photo and the boxes (rotateMap) and drops it.
   */
  upright?: 90 | 180 | 270;
  /** From a Scan only: some controls look cut off at the edge of the photo (said, not blocking). */
  cutOff?: boolean;
  /** From a Scan: the word this appliance uses for its main choices ("program", "mode"); "" if none. */
  programWord?: string;
  /** From a Scan: jobs this kind of appliance usually has its own button for ("keep warm"). */
  usualJobs?: string[];
  /** From a Scan: requests that only say the kind of job, not which program ("bake some bread"). */
  genericGoals?: string[];
  /** Set once the per-control semantics (aliases, target, roles) were written for this map. */
  semantics?: number;
  /**
   * Suggestion chips already in other languages (answer language → English chip → its text), so
   * they need no download: the bundled samples ship them. Display only: a chip asks its English goal.
   */
  chipText?: Partial<Record<string, Record<string, string>>>;
}

/** enter: type a value the goal didn't give on the number pad ("Enter the weight"); `until` says what. */
export type StepAction = "press" | "hold" | "turn_to" | "press_until" | "slide" | "enter";
export interface Step {
  controlId: string;
  action: StepAction;
  /** press: how many times (default 1). */
  times?: number;
  seconds?: number | null;
  /** press_until: what the display or light should show; turn_to on a dial: the position;
   *  enter: what to type ("the weight", "the cook time"). */
  until?: string;
  /** press_until with unknown direction: the other arrow. */
  altId?: string;
  /** From a recipe step marked required: R2 never drops it. */
  required?: boolean;
  /** hold: the other button held together with this one (a two-button hold). */
  withId?: string;
}

export interface Corrections {
  /** Rename / re-describe a control after a person confirmed what it is. */
  rename?: Record<
    string,
    Partial<
      Pick<
        Control,
        | "id"
        | "label"
        | "function"
        | "holdFunction"
        | "holdSeconds"
        | "kind"
        | "group"
        | "options"
        | "pressMode"
        | "holdUnknown"
        | "statusLight"
        | "addsSeconds"
      >
    >
  >;
  /** Split one box that covered several buttons into its real buttons (box divided evenly). */
  split?: Record<string, Partial<Control>[]>;
  /** Buttons the map missed: a person tapped their spot and named them. */
  add?: (Partial<Control> & { label: string; box: Box })[];
  /** Not buttons (status lights such as Clean or Sanitized): left out of the map. */
  remove?: string[];
}

/** A step the rules dropped instead of guessing, asked back as one short question. */
export interface AskQuestion {
  text: string;
  /** The control the answer sets (a dial): tapping a choice adds that step. */
  controlId?: string;
  /** The printed positions to offer as tap choices. */
  choices?: string[];
  /** A vague goal: tapping a choice asks again with it (refinedGoal), instead of adding a step. */
  refine?: boolean;
}
