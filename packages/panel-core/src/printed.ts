/**
 * Any appliance, any language. A control keeps an English working name (`label`, what the rules
 * and matching use) and, from a Scan, the text exactly as printed, its language, its English
 * meaning and, for icon-only controls, the icon. Answers show both when they differ
 * ("Press 加热 (Heat)"); read-aloud says the English and where to look.
 */
import type { Control, PanelMap } from "./types";

/** Latin letters, digits, punctuation, symbols and spaces only (English, Spanish, German, …). */
export function isLatinScript(s: string): boolean {
  return /^[\p{Script=Latin}\p{N}\p{P}\p{S}\s]*$/u.test(s);
}

/** Full-width digits and colons ("１：３０", common on East Asian panels) → "1:30". */
export function halfWidth(s: string): string {
  return s
    .replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xff10 + 48))
    .replace(/：/g, ":")
    .replace(/．/g, ".")
    .replace(/\u3000/g, " ");
}

/** "[speaker icon]" → "Speaker"; never brackets. */
export function iconName(token: string): string {
  const w = token
    .trim()
    .replace(/^\[|\]$/g, "")
    .replace(/\s+icon$/i, "")
    .trim();
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/** Every "[x icon]" in a sentence, as the icon's plain name. */
export function withIconNames(s: string): string {
  return s.replace(/\[([^\]]+)\]/g, (m) => iconName(m));
}

/** Icons only (nothing printed says what it is), or a bracketed icon name from an older map. */
export function isIconControl(c: Control): boolean {
  return (
    c.isIconOnly ||
    (!(c.printedText ?? "").trim() && Boolean(c.icon?.trim())) ||
    /^\[[^\]]+\]$/.test(c.label.trim())
  );
}

/**
 * An icon-only control's icon, in plain words, when it says something the English name doesn't
 * ("Circular arrow around steam lines" for Keep warm), else null. The icon plays the part printed
 * text plays on a labelled button.
 */
export function iconDiffers(c: Control): string | null {
  if (!isIconControl(c)) return null;
  const icon = iconName(c.icon ?? c.label);
  return norm(icon) === norm(iconName(c.label)) ? null : icon;
}

const ICON_GENERIC = /\b(icon|symbol|sign|shape|logo|glyph|graphic|image|picture|button)\b/gi;

/**
 * A short name for an icon, for a hint ("A" for "Letter A inside circle with arrows", "moon" for
 * "Crescent moon with stars"): its letter, else the last word before "with", "inside", "around"….
 */
export function iconHint(icon: string): string {
  const head =
    icon.split(
      /\b(?:with|inside|around|over|under|above|below|on|in|and|of|between|surrounded|next)\b/i,
    )[0] ?? icon;
  const letter =
    /\b(?:letter|character|number)\s+([A-Za-z0-9])\b/i.exec(head) ??
    /^\s*([A-Za-z0-9])\s*$/.exec(head);
  if (letter?.[1]) return letter[1].toUpperCase();
  const words = head.replace(ICON_GENERIC, " ").trim().split(/\s+/).filter(Boolean);
  return (words.at(-1) ?? iconName(icon)).toLowerCase();
}

/**
 * An icon-only control said by what it does, with a short icon hint: "Auto mode" and "A" for an
 * "A in a circle" button ("Press Auto mode (A button)"). Null when nothing better than the icon
 * description is known (then the icon is the name), and for arrows (named by what they set).
 */
export function iconHeadline(c: Control | undefined): { meaning: string; hint: string } | null {
  if (!c || !isIconControl(c) || c.kind === "arrow_up" || c.kind === "arrow_down") return null;
  const icon = iconName(c.icon ?? c.label);
  const m = (c.meaning ?? (/^\[[^\]]+\]$/.test(c.label.trim()) ? "" : c.label)).trim();
  if (!m || sameWords(m, icon) || sameWords(m, iconName(c.label))) return null;
  return { meaning: m.charAt(0).toUpperCase() + m.slice(1), hint: iconHint(icon) };
}

/** The control's English meaning; maps saved before Scan recorded meanings use the name. */
export function meaningOf(c: Control): string {
  return c.meaning ?? c.label;
}

/** One line, one space: printed text often breaks across lines ("Start⏎Stop"). */
export const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const norm = (s: string) => oneLine(s).toLowerCase();
/** Same words, only spaced differently ("Towels/ Sheets" and "Towels/Sheets"): not a translation. */
export const sameWords = (a: string, b: string) =>
  norm(halfWidth(a)).replace(/\s+/g, "") === norm(halfWidth(b)).replace(/\s+/g, "");

/** The printed text when it says something the English name doesn't (another language). */
export function printedDiffers(c: Control): string | null {
  const p = c.printedText ? oneLine(c.printedText) : "";
  if (!p || c.isIconOnly) return null;
  return sameWords(p, c.label) ? null : p;
}

/** Answers are English for now; the phrases are kept in one table so another language can be added. */
export const ANSWER_LANGUAGES = ["en"] as const;
export type AnswerLanguage = (typeof ANSWER_LANGUAGES)[number];

export interface Phrases {
  press: (name: string, times: number) => string;
  hold: (name: string, seconds: number | null | undefined) => string;
  holdTogether: (a: string, b: string, seconds: number | null | undefined) => string;
  turnTo: (name: string, to: string) => string;
  turnDialTo: (position: string) => string;
  /** A dial with no printed positions, turned until the display shows a value. */
  turnUntil: (name: string, until: string) => string;
  turn: (name: string) => string;
  pressUntil: (name: string, alt: string | null, until: string) => string;
  displayShows: (v: string) => string;
  modeShows: (v: string) => string;
  isLit: (v: string) => string;
  enter: (what: string | undefined) => string;
  slide: (name: string, to: string | undefined) => string;
  /** Spoken: where to look for a control whose printed text isn't English. */
  markedScript: (language: string) => string;
  markedText: (printed: string) => string;
  /** Spoken: where to look for an icon-only control. */
  markedIcon: (icon: string) => string;
  /** Spoken: a dial setting whose printed name isn't English. */
  markedSetting: (printed: string) => string;
}

export const PHRASES: Readonly<Record<AnswerLanguage, Phrases>> = {
  en: {
    press: (n, t) => `Press ${n}${t > 1 ? ` ${t} times` : ""}`,
    hold: (n, s) => `Hold ${n}${s ? ` for ${s} seconds` : " until it starts"}`,
    holdTogether: (a, b, s) =>
      `Hold ${a} and ${b} together${s ? ` for ${s} seconds` : " until it starts"}`,
    turnTo: (n, to) => `Turn ${n} to ${to}`,
    turnDialTo: (p) => `Turn the dial to ${p}`,
    turnUntil: (n, u) => `Turn ${n} until ${u}`,
    turn: (n) => `Turn ${n}`,
    pressUntil: (n, alt, u) => `Press ${n}${alt ? ` or ${alt}` : ""} until ${u}`,
    displayShows: (v) => `the display shows ${v}`,
    modeShows: (v) => `${v} shows`,
    isLit: (v) => `${v} is lit`,
    enter: (w) => `Enter ${w ?? "the amount"} on the number pad`,
    slide: (n, to) => (to ? `Slide ${n} to ${to}` : `Slide ${n}`),
    markedScript: (lang) => `the button marked with ${lang} characters`,
    markedText: (p) => `the button marked ${p}`,
    markedIcon: (i) => `the button with the ${i.charAt(0).toLowerCase()}${i.slice(1)} icon`,
    markedSetting: (p) => `the setting marked ${p.replace(/['′’]/g, "")}`,
  },
};

const LANGUAGE_NAME: Readonly<Record<string, string>> = {
  zh: "Chinese",
  ja: "Japanese",
  ko: "Korean",
  ar: "Arabic",
  he: "Hebrew",
  hi: "Hindi",
  ru: "Russian",
  el: "Greek",
  th: "Thai",
};

/** "zh" / "chinese" / "Chinese (Simplified)" → "Chinese". */
export function languageName(language: string | undefined): string {
  const l = (language ?? "").trim();
  if (!l) return "other";
  const code = LANGUAGE_NAME[l.toLowerCase().slice(0, 2)];
  if (code && l.length <= 5) return code;
  const word = l.replace(/\s*\(.*\)\s*$/, "");
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** On screen: "加热 (Heat)" when the printed text differs, else the name. */
export function shownName(c: Control | undefined, name: string): string {
  const p = c && (printedDiffers(c) ?? iconDiffers(c));
  return p ? `${p} (${name})` : name;
}

/** Read aloud: the English name, then where to look when the printed text is different. */
export function spokenName(
  c: Control | undefined,
  name: string,
  lang: AnswerLanguage = "en",
): string {
  // "Freezer ▲" is read "Freezer up".
  name = name.replace(/\s*▲/g, " up").replace(/\s*▼/g, " down");
  const icon = c && iconDiffers(c);
  if (c && icon && !printedDiffers(c)) return `${name} (${PHRASES[lang].markedIcon(icon)})`;
  const p = c && printedDiffers(c);
  if (!p || !c) return name;
  const where = isLatinScript(p)
    ? PHRASES[lang].markedText(p)
    : PHRASES[lang].markedScript(languageName(c.language));
  return `${name} (${where})`;
}

/** The option as printed, when the panel prints it differently ("Extra Snel 40'"), else null. */
export function printedOption(c: Control | undefined, option: string): string | null {
  if (!c?.printedOptions?.length) return null;
  const i = c.options.findIndex((o) => norm(o) === norm(option));
  const p = i >= 0 ? c.printedOptions[i] : undefined;
  return p && !sameWords(p, option) ? oneLine(p) : null;
}

/** A printed option on screen: "高 (High)" when printed differently, else the option. */
export function shownOption(c: Control | undefined, option: string): string {
  const p = printedOption(c, option);
  return p ? `${p} (${option})` : option;
}

/** Read aloud: "Super Quick 40' (the setting marked Extra Snel 40)" when printed differently. */
export function spokenOption(
  c: Control | undefined,
  option: string,
  lang: AnswerLanguage = "en",
): string {
  // Only a printed name a voice can say (Latin script); the button's own name says the script.
  const p = printedOption(c, option);
  return p && isLatinScript(p) ? `${option} (${PHRASES[lang].markedSetting(p)})` : option;
}

/**
 * A dial the Scan named after one of its own positions ("Uit", the Off position), or one with
 * nothing printed on it: its name says nothing a person can find, so answers call it "the dial".
 */
export function dialNamedByPosition(c: Control | undefined): boolean {
  if (!c || c.kind !== "dial") return false;
  // Nothing printed on it and no icon: the Scan's name for it is a description, not a name.
  if (c.printedText !== undefined && !c.printedText.trim() && !c.icon?.trim()) return true;
  const names = [c.label, c.printedText ?? ""].map(norm).filter(Boolean);
  return [...c.options, ...(c.printedOptions ?? [])].some((o) => names.includes(norm(o)));
}

/**
 * What a dial with no usable name is called: the Scan's word for it ("ring"); a control without
 * one (old maps) looks for ring, wheel or knob in its own name, else "dial".
 */
export function dialNoun(c: Control): string {
  if (c.noun) return c.noun;
  const m = /\b(ring|wheel|knob)\b/i.exec(`${c.label} ${c.meaning ?? ""}`);
  return m?.[1] ? m[1].toLowerCase() : "dial";
}

/**
 * A button with nothing printed on or next to it and no icon (a thermostat's two blank keys):
 * whatever the Scan says it does is a guess.
 */
export function blankButton(c: Control): boolean {
  return (
    (c.kind === "button" || c.kind === "toggle") &&
    c.printedText !== undefined &&
    !c.printedText.trim() &&
    !c.icon?.trim() &&
    !c.confirmed
  );
}

const UNITS: readonly [RegExp, string][] = [
  [/℃|度|°\s*C\b/i, "°C"],
  [/℉|°\s*F\b/i, "°F"],
  [/分|min/i, "min"],
  [/秒|sec\b|s\b/i, "s"],
  [/%|％/, "%"],
];

/**
 * What the display shows, from its printed text when the model gave no number (any script):
 * "２２℃" → 22 °C, "温度 18度" → 18 °C, "1:30" → 1:30 (90 s, unit "time").
 */
export function displayFromText(text: string | null | undefined): {
  currentValue: number | null;
  unit: string | null;
} {
  const t = halfWidth(text ?? "");
  const clock = /(\d{1,2}):(\d{2})/.exec(t);
  if (clock) return { currentValue: Number(clock[1]) * 60 + Number(clock[2]), unit: "time" };
  const n = /-?\d+(?:\.\d+)?/.exec(t);
  if (!n) return { currentValue: null, unit: null };
  const rest = t.slice(n.index + n[0].length);
  const unit = UNITS.find(([re]) => re.test(rest))?.[1] ?? null;
  return { currentValue: Number(n[0]), unit };
}

/** The display number the rules count from (R6): the model's number, else read from the text. */
export function displayValue(map: PanelMap): number | null {
  const d = map.display;
  if (d.currentValue !== null && Number.isFinite(d.currentValue)) return d.currentValue;
  const fromText = displayFromText(d.text);
  return fromText.unit === "time" ? null : fromText.currentValue;
}

/**
 * A control's name for the model: the English name, plus the printed text and the icon when the
 * Scan recorded them, so matching can use meaning, printed text and icon ("Heat (printed: 加热)").
 */
export function nameForModel(c: Control): string {
  const p = printedDiffers(c);
  return `${c.label}${p ? ` (printed: ${p})` : ""}${c.icon && !c.label.includes(c.icon) ? ` (icon: ${c.icon})` : ""}`;
}

/**
 * The panel's temperature unit: the display's, else printed on the display or the control, else
 * "°". Never converted.
 */
export function unitFor(map: PanelMap, c: Control): string {
  const u = map.display?.unit?.trim();
  if (u && /°|℃|℉/.test(u)) return u.replace("℃", "°C").replace("℉", "°F");
  const printed = `${map.display?.text ?? ""} ${c.printedText ?? ""} ${c.label}`;
  if (/°\s*C\b|℃/i.test(printed)) return "°C";
  if (/°\s*F\b|℉/i.test(printed)) return "°F";
  return "°";
}
