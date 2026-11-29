/** Steps in plain words for the screen and read-aloud. */
import { printedName } from "./goal";
import {
  iconName,
  dialNamedByPosition,
  dialNoun,
  oneLine,
  iconHeadline,
  printedOption,
  shownName,
  shownOption,
  spokenName,
  spokenOption,
  type AnswerLanguage,
} from "./printed";
import {
  ENGLISH,
  numberParts,
  printedLang,
  say,
  trText,
  wordParts,
  type Lang,
  type Voice,
} from "./locale";
import { byId, ENTER_WHAT, SUPERLATIVE_UNTIL } from "./steps";
import type { AskQuestion, Control, PanelMap, Step } from "./types";

export const SAFETY_LINE = say("en", "safety.start");
/** The safety line for an answer with no Start-type step: its last step is the check. */
export const SAFETY_CHANGE = say("en", "safety.change");

/** Start by its English name or meaning: only for maps where no control has the start role. */
const startByWords = (c: Control) => /\bstart\b/i.test(`${c.label} ${c.meaning ?? ""}`);

/**
 * True when the control is a Start-type control: the Scan's start role. The word check is the
 * fallback only when no control on the map has that role, so the safety line never disappears.
 */
export function isStartControl(map: PanelMap, id: string): boolean {
  const c = byId(map, id);
  if (!c) return false;
  return map.controls.some((x) => x.roles?.includes("start"))
    ? Boolean(c.roles?.includes("start"))
    : startByWords(c);
}

/**
 * The safety line an answer ends with: "Check the display before pressing Start." when a step
 * presses a Start-type control (or there are no steps), else "Check the display shows the change."
 */
export function safetyLine(
  map: PanelMap,
  steps: readonly Step[],
  lang: Lang = "en",
  suggested = false,
): string {
  const start = !steps.length || steps.some((s) => isStartControl(map, s.controlId));
  // Suggested steps (the compose fallback): one line, "Suggested steps: check the display …".
  if (suggested) return say(lang, start ? "safety.suggestedStart" : "safety.suggestedChange");
  return say(lang, start ? "safety.start" : "safety.change");
}

/** "en" or a Voice → a Voice (no translator: English meanings). */
export const voiceOf = (v: AnswerLanguage | Lang | Voice): Voice =>
  typeof v === "string" ? (v === "en" ? ENGLISH : { lang: v, tr: (s) => s }) : v;

/** Same words, ignoring case, spacing and full-width forms. */
const same = (a: string, b: string) =>
  oneLine(a).toLowerCase().replace(/\s+/g, "") === oneLine(b).toLowerCase().replace(/\s+/g, "");
export const hasLetters = (s: string) => /\p{L}/u.test(s);

/**
 * A control's name in an answer that isn't English: the printed text exactly as on the panel,
 * then its meaning in the answer language in brackets, unless the panel is printed in that
 * language or the meaning says the same. A control with nothing printed (icons, an arrow) is
 * called by its meaning in the answer language.
 */
export function localName(c: Control | undefined, name: string, v: Voice, speech = false): string {
  const arrows = (t: string) =>
    speech
      ? t
          .replace(/\s*▲/g, ` ${say(v.lang, "arrow.up")}`)
          .replace(/\s*▼/g, ` ${say(v.lang, "arrow.down")}`)
      : t;
  if (!c) return arrows(name);
  const ih = iconHeadline(c);
  if (ih) return iconWords(ih, v);
  // Maps saved before Scans recorded printed text: the label is what's printed (in English).
  const raw =
    c.printedText === undefined && !c.isIconOnly && !/^\[[^\]]+\]$/.test(c.label.trim())
      ? name
      : c.printedText;
  const printed = raw && !c.isIconOnly ? printedName(oneLine(raw)) : "";
  if (!printed || !hasLetters(printed)) {
    // Nothing to read on it: its name ("Freezer ▲", an icon's name) in the answer language.
    const m = /^(.*?)(\s*[▲▼].*)?$/u.exec(name);
    const words = (m?.[1] ?? name).trim();
    const tail = m?.[2] ?? "";
    return arrows(hasLetters(words) ? `${trText(v, words)}${tail}` : name);
  }
  if (printedLang(c) === v.lang) return arrows(printed);
  const meaning = trText(v, meaningOfName(c, name));
  return arrows(same(meaning, printed) ? printed : `${printed} (${meaning})`);
}

/** "Auto mode (A button)": an icon-only control by its meaning, then a short icon hint. */
function iconWords(ih: { meaning: string; hint: string }, v: Voice): string {
  const hint = ih.hint.length > 1 ? trText(v, ih.hint) : ih.hint;
  return `${trText(v, ih.meaning)} (${say(v.lang, "detail.iconButton", { icon: hint })})`;
}

/** The English meaning behind a step's name (the name's own words when the Scan gave none). */
function meaningOfName(c: Control, name: string): string {
  return printedName(c.meaning ?? name);
}

/** A dial position in an answer that isn't English: as printed, then its meaning (same rules). */
export function localOption(c: Control | undefined, option: string, v: Voice): string {
  const printed = printedOption(c, option) ?? option;
  if (c && printedLang(c) === v.lang) return printed;
  // Numbers and units ("40'", "30°C", "15 min") stay as printed, never translated.
  if (!hasLetters(option.replace(/°\s*[CF]\b|\b(min|sec|kg|lb)\b/gi, ""))) return printed;
  const meaning = trText(v, option);
  return same(meaning, printed) ? printed : `${printed} (${meaning})`;
}

/**
 * One step in plain words. "screen" shows printed text that isn't English next to the English
 * ("Press 加热 (Heat)"); "speech" says the English and where to look ("Press Heat (the button
 * marked with Chinese characters)"). In another answer language (`lang`), every word comes from
 * its templates and names follow `localName`.
 */
export function stepWords(
  map: PanelMap,
  s: Step,
  voice: "screen" | "speech" = "screen",
  lang: AnswerLanguage | Lang | Voice = "en",
): string {
  const v = voiceOf(lang);
  const en = v.lang === "en";
  const T = (key: string, p: Record<string, string | number> = {}) => say(v.lang, key, p);
  const x = byId(map, s.controlId);
  const named = (id: string | undefined, name: string) => {
    const c = byId(map, id);
    if (!en) return localName(c, name, v, voice === "speech");
    const ih = iconHeadline(c);
    if (ih) return iconWords(ih, v);
    return voice === "speech" ? spokenName(c, name, "en") : shownName(c, name);
  };
  const opt = (o: string) =>
    !en ? localOption(x, o, v) : voice === "speech" ? spokenOption(x, o, "en") : shownOption(x, o);
  // Printed hints are not part of the name: "°C/°F Hold 3 sec" → "°C/°F".
  const label = x ? x.label : s.controlId;
  // An older map's "[snowflake icon]" name is said as the icon in plain words, never in brackets.
  const plain = /^\[[^\]]+\]$/.test(label.trim()) ? iconName(label) : printedName(label);
  // A dial named after one of its own positions ("Uit") is "the dial".
  const isDial = x?.kind === "dial";
  const anon = isDial && dialNamedByPosition(x);
  const noun = x ? dialNoun(x) : "dial";
  const theNoun = (n: string) =>
    ["dial", "ring", "knob", "wheel"].includes(n)
      ? T(`noun.${n}`)
      : en
        ? `the ${n}`
        : T("noun.dial");
  const name = anon ? theNoun(noun) : named(s.controlId, plain);
  const untilV = s.until ?? "";
  const sup = (Object.keys(SUPERLATIVE_UNTIL) as (keyof typeof SUPERLATIVE_UNTIL)[]).find(
    (k) => SUPERLATIVE_UNTIL[k] === untilV,
  );
  const until = sup
    ? T(sup === "lastLight" ? "step.isLit" : "step.isShown", { value: T(`what.${sup}`) })
    : /^\d/.test(untilV)
      ? T("step.displayShows", { value: untilV })
      : x?.group === "mode"
        ? T("step.modeShows", { value: opt(untilV) })
        : T("step.isLit", { value: opt(untilV) });
  switch (s.action) {
    case "hold": {
      // Two buttons held together: "Hold Spin and Ready in together for 3 seconds".
      const other = s.withId ? byId(map, s.withId) : undefined;
      if (other) {
        const b = named(other.id, printedName(other.label));
        return s.seconds
          ? T("step.holdTogether", { a: name, b, seconds: s.seconds })
          : T("step.holdTogetherStart", { a: name, b });
      }
      // "Hold to Start" → "Hold Start …" (the printed word a person looks for is "Start").
      const what = plain.replace(/\bhold to\s+/i, "").trim() || plain;
      const n = named(s.controlId, what);
      return s.seconds
        ? T("step.hold", { name: n, seconds: s.seconds })
        : T("step.holdStart", { name: n });
    }
    case "turn_to":
      if (!s.until) return T("step.turnDialTo", { to: name });
      return anon && noun === "dial"
        ? T("step.turnDialTo", { to: opt(s.until) })
        : T("step.turnTo", { name, to: opt(s.until) });
    case "press_until": {
      // A dial is turned, never pressed.
      if (isDial) return T("step.turnUntil", { name, until });
      const altC = s.altId ? byId(map, s.altId) : undefined;
      const alt = altC ? named(altC.id, altC.label) : null;
      return alt
        ? T("step.pressOrUntil", { name, alt, until })
        : T("step.pressUntil", { name, until });
    }
    case "enter": {
      const key = Object.entries(ENTER_WHAT).find(([, w]) => w === s.until)?.[0];
      const what =
        s.until === undefined
          ? T("what.amount")
          : key
            ? T(`what.${key === "count" ? "number" : key}`)
            : en
              ? s.until
              : T("what.number");
      return T("step.enter", { what });
    }
    case "slide":
      return s.until ? T("step.slideTo", { name, to: opt(s.until) }) : T("step.slide", { name });
    default:
      return isDial
        ? T("step.turn", { name })
        : (s.times ?? 1) > 1
          ? T("step.pressTimes", { name, times: s.times ?? 1 })
          : T("step.press", { name });
  }
}

/**
 * A question in the answer language (English: as asked). The rules word their questions in
 * English; the same templates say them in another language, with the control's local name.
 */
export function questionWords(map: PanelMap, q: AskQuestion, lang: Lang | Voice = "en"): string {
  const v = voiceOf(lang);
  if (v.lang === "en") return q.text;
  if (q.text === "Which cycle should the dial be on?") return say(v.lang, "question.cycle");
  if (q.text === "Which one?") return say(v.lang, "question.whichOne");
  const c = byId(map, q.controlId);
  const setting = /^Which setting should (.+) be turned to\?$/.exec(q.text);
  if (setting?.[1]) return say(v.lang, "question.setting", { name: localName(c, setting[1], v) });
  const which = /^Which (.+)\?$/.exec(q.text);
  if (which?.[1]) return say(v.lang, "question.which", { word: trText(v, which[1]) });
  return q.text;
}

/** A question's tap choice in the answer language: a dial position, as printed (+ meaning). */
export function choiceWords(
  map: PanelMap,
  q: AskQuestion,
  choice: string,
  lang: Lang | Voice = "en",
): string {
  const v = voiceOf(lang);
  if (v.lang === "en" || !q.controlId) return choice;
  return localOption(byId(map, q.controlId), choice, v);
}

/**
 * The English words an answer in `lang` needs translated (control meanings, positions, icons,
 * the appliance and a missing function), for the app's on-device translator. Empty for English.
 */
export function wordsToTranslate(
  map: PanelMap,
  steps: readonly Step[],
  lang: Lang,
  extra: readonly string[] = [],
): string[] {
  if (lang === "en") return [];
  const out = new Set<string>();
  const add = (s: string | undefined | null) => {
    const t = (s ?? "").replace(/\s*[▲▼].*$/u, "").trim();
    for (const w of wordParts(t)) out.add(w);
  };
  for (const s of steps)
    for (const id of [s.controlId, s.withId, s.altId]) {
      const c = byId(map, id);
      if (!c || printedLang(c) === lang) continue;
      add(c.meaning ?? c.label);
      add(printedName(c.label));
      if (c.icon) add(iconName(c.icon));
      if (s.until && !/^\d/.test(s.until)) add(s.until);
    }
  for (const c of map.controls)
    if (c.options.length && printedLang(c) !== lang) c.options.forEach(add);
  extra.forEach(add);
  return [...out];
}

// ---------- Suggestion chips in the answer language ----------

const CJK = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}";
const CJK_GAP = new RegExp(`(?<=[${CJK}])\\s+(?=[${CJK}])`, "gu");
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * On a panel printed in the answer language, its English names with the printed words: each
 * control's meaning and each option ("Super Quick 40'" → "Extra Snel 40'"), longest first.
 */
function printedPairs(map: PanelMap, lang: Lang): [string, string][] {
  const out: [string, string][] = [];
  for (const c of map.controls) {
    if (printedLang(c) !== lang) continue;
    const p = c.printedText ? printedName(oneLine(c.printedText)) : "";
    if (c.meaning && p && hasLetters(p)) out.push([c.meaning, p]);
    c.options.forEach((o, i) => {
      const po = c.printedOptions?.[i];
      if (po?.trim() && hasLetters(po)) out.push([o, oneLine(po)]);
    });
  }
  return out
    .filter(([e]) => hasLetters(e) && e.trim().length > 2)
    .sort((a, b) => b[0].length - a[0].length);
}

/** A chip's text cut into its own words and the printed names it uses (kept as printed). */
function chipSegments(
  map: PanelMap,
  label: string,
  lang: Lang,
): { text: string; printed: boolean }[] {
  let segs = [{ text: label, printed: false }];
  for (const [english, printed] of printedPairs(map, lang)) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(english)}(?![\\p{L}\\p{N}])`, "iu");
    segs = segs.flatMap((s) => {
      if (s.printed) return [s];
      const out: { text: string; printed: boolean }[] = [];
      let rest = s.text;
      for (let m = re.exec(rest); m; m = re.exec(rest)) {
        if (m.index > 0) out.push({ text: rest.slice(0, m.index), printed: false });
        out.push({ text: printed, printed: true });
        rest = rest.slice(m.index + m[0].length);
      }
      if (rest) out.push({ text: rest, printed: false });
      return out;
    });
  }
  return segs;
}

/**
 * A chip part as the translator is given it: first letter lower, as in the saved goal ("resume
 * drying"), so a verb isn't read as a noun ("Resume" → "CV"). An acronym ("TV") keeps it.
 */
const asGoal = (t: string) =>
  /^\p{Lu}\p{Ll}/u.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t;
const lowered = (v: Voice): Voice => ({ lang: v.lang, tr: (w) => v.tr(asGoal(w)) });

/** The digits of a text, in order of size (to compare a translation with what it translates). */
const digits = (t: string) => (t.match(/\d+/g) ?? []).sort().join(" ");

/**
 * A chip part with a number, translated whole (so the words can move around it, as Japanese
 * needs: "30 秒間加熱"), only when every number and unit comes back exactly as written; never
 * "40 feet" for "40'". Null: translate the words around the numbers instead.
 */
function wholeWithNumbers(v: Voice, part: string, known: (w: string) => boolean): string | null {
  const whole = part.trim();
  const nums = numberParts(whole);
  if (!nums.length || !hasLetters(whole) || !known(asGoal(whole))) return null;
  const out = v.tr(asGoal(whole));
  return nums.every((n) => out.includes(n)) && digits(out) === digits(whole) ? out : null;
}

/** A chip's text that came with the appliance in this language (the samples ship them). */
export function storedChip(map: PanelMap, label: string, lang: Lang): string | undefined {
  const t = lang === "en" ? undefined : map.chipText?.[lang]?.[label];
  return t?.trim() ? t : undefined;
}

/** The words of a chip to give the on-device translator (no printed names; numbers kept). */
export function chipParts(map: PanelMap, label: string, lang: Lang): string[] {
  if (lang === "en" || storedChip(map, label, lang)) return [];
  return chipSegments(map, label, lang)
    .filter((s) => !s.printed)
    .flatMap((s) => [
      ...(numberParts(s.text).length && hasLetters(s.text) ? [s.text.trim()] : []),
      ...wordParts(s.text),
    ])
    .map(asGoal);
}

/**
 * A suggestion chip's text in the answer language. Display only: tapping it still asks the
 * how-to's own English goal, so the buttons are the same in every language. Its words come from
 * the on-device translator (`known` says which have a translation); numbers, times and units stay
 * as written, and on a panel printed in the answer language its printed names are used ("Extra
 * Snel 40'"). Any word not translated yet: the whole chip stays English, never half translated.
 */
export function chipWords(
  map: PanelMap,
  label: string,
  v: Voice,
  known: (english: string) => boolean,
): string {
  if (v.lang === "en") return label;
  const stored = storedChip(map, label, v.lang);
  if (stored) return stored;
  const out: string[] = [];
  for (const s of chipSegments(map, label, v.lang)) {
    if (s.printed) {
      out.push(s.text);
      continue;
    }
    const whole = wholeWithNumbers(v, s.text, known);
    if (whole !== null) {
      const lead = /^\s*/.exec(s.text)?.[0] ?? "";
      const trail = /\s*$/.exec(s.text)?.[0] ?? "";
      out.push(`${lead}${whole}${trail}`);
      continue;
    }
    if (!wordParts(s.text).every((w) => known(asGoal(w)))) return label;
    out.push(trText(lowered(v), s.text));
  }
  // No space between Chinese or Japanese words ("制作爆米花", not "制作 爆米花").
  const text = out.join("").replace(CJK_GAP, "");
  return text.charAt(0).toLocaleUpperCase(v.lang) + text.slice(1);
}
