/**
 * Answers in the person's language. Every instruction word comes from the templates in
 * shared/panel-locales/answers.json (English matches today's answers word for word); no model
 * writes instructions. Control names are always the printed text, exactly as on the panel. The
 * meaning in brackets is left out when the panel is printed in the answer language; otherwise it
 * is the English meaning translated on the device (`tr`, from the app), or the English meaning
 * when no translator is available.
 */
import TABLE from "../../../shared/panel-locales/answers.json";
import { languageName } from "./printed";
import type { Control } from "./types";

export const LANGS = ["en", "nl", "es", "de", "fr", "zh", "ja", "hi"] as const;
export type Lang = (typeof LANGS)[number];

interface LangInfo {
  /** In English ("Dutch"). */
  name: string;
  /** In the language itself ("Nederlands"): the chip's words. */
  native: string;
  /** Speech recognition and read-aloud tag ("nl-NL"). */
  speech: string;
  /** On-device translation code ("nl"). */
  translate: string;
}
const STRINGS = TABLE.strings as Readonly<Record<Lang, Readonly<Record<string, string>>>>;
export const LANG_INFO = TABLE.languages as Readonly<Record<Lang, LangInfo>>;

export const isLang = (x: unknown): x is Lang => LANGS.includes(x as Lang);

/** Every key a language needs (all of English's, except English-only ordinals). */
export const localeKeys = (): string[] => Object.keys(STRINGS.en);

/** The template for `key` in `lang` (English when a language has none), placeholders filled. */
export function say(lang: Lang, key: string, params: Record<string, string | number> = {}): string {
  const t = STRINGS[lang]?.[key] ?? STRINGS.en[key] ?? key;
  return t.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/** A language's own template, or undefined (for coverage checks and English-only keys). */
export const template = (lang: Lang, key: string): string | undefined => STRINGS[lang]?.[key];

/**
 * How an answer is worded: its language, and the on-device translation of English meanings
 * (identity when none: the English meaning is shown).
 */
export interface Voice {
  lang: Lang;
  tr: (english: string) => string;
}
export const ENGLISH: Voice = { lang: "en", tr: (s) => s };

/** A number with its unit or mark ("40'", "1:30", "20 °C", "15 min"): never translated. */
const NUMBER = /(\d[\d:.,]*\s*(?:'|"|′|″|°\s*[CF]?|%|(?:min|sec|kg|lb|ml|h|s|g|l)\b)?)/i;

/** The word parts of a text, without its numbers and units (what the translator is given). */
export function wordParts(text: string): string[] {
  return text
    .split(NUMBER)
    .filter((_, i) => i % 2 === 0)
    .map((p) => p.trim())
    .filter((p) => /\p{L}/u.test(p));
}

/** The numbers of a text with their units ("40'", "1:30", "15 min"), as written. */
export function numberParts(text: string): string[] {
  return text
    .split(NUMBER)
    .filter((_, i) => i % 2 === 1)
    .map((p) => p.trim())
    .filter(Boolean);
}

/**
 * A text in the answer language: its word parts translated on the device, its numbers, units and
 * times exactly as written ("Super Quick 40'" → "超高速 40'", never "40 feet").
 */
export function trText(v: Voice, text: string): string {
  if (v.lang === "en") return text;
  return text
    .split(NUMBER)
    .map((p, i) => {
      if (i % 2 === 1 || !/\p{L}/u.test(p)) return p;
      const lead = /^\s*/.exec(p)?.[0] ?? "";
      const trail = /\s*$/.exec(p)?.[0] ?? "";
      return `${lead}${v.tr(p.trim())}${trail}`;
    })
    .join("");
}

const NAME_TO_LANG: Readonly<Record<string, Lang>> = {
  English: "en",
  Dutch: "nl",
  Flemish: "nl",
  Spanish: "es",
  German: "de",
  French: "fr",
  Chinese: "zh",
  Japanese: "ja",
  Hindi: "hi",
};

/** The language a control is printed in, as an answer language, or null (unknown or other). */
export function printedLang(c: Control | undefined): Lang | null {
  if (!c?.language?.trim()) return null;
  return NAME_TO_LANG[languageName(c.language)] ?? null;
}

/**
 * The panel's printed language when it isn't English (for the one-tap chip, "Nederlands" on a
 * Dutch panel): the language most of its printed controls are in.
 */
export function panelLang(controls: readonly Control[]): Lang | null {
  const n = new Map<Lang, number>();
  for (const c of controls) {
    const l = printedLang(c);
    if (l) n.set(l, (n.get(l) ?? 0) + 1);
  }
  const best = [...n.entries()].sort((a, b) => b[1] - a[1])[0];
  return best && best[0] !== "en" ? best[0] : null;
}

/** An ordinal in words ("second") where the language has them, else its number form ("2e"). */
export function ordinal(lang: Lang, n: number): string {
  return template(lang, `ord.${n}`) ?? say(lang, "ord.n", { n });
}
