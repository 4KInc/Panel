/**
 * Meanings in the answer language, translated on the device only: Chrome's Translator API.
 * Never a cloud call. When no on-device translator is available, the English meaning is shown.
 * A language that can be downloaded is downloaded from a click ("Show button meanings in …").
 */
import { LANG_INFO, type Lang } from "@panel/core";

export type TranslateStatus = "available" | "downloadable" | "unavailable";

interface LocalTranslator {
  translate(text: string): Promise<string>;
}
interface TranslatorApi {
  availability(o: { sourceLanguage: string; targetLanguage: string }): Promise<string>;
  create(o: { sourceLanguage: string; targetLanguage: string }): Promise<LocalTranslator>;
}

const api = (): TranslatorApi | undefined =>
  (globalThis as { Translator?: TranslatorApi }).Translator;

const pair = (lang: Lang) => ({ sourceLanguage: "en", targetLanguage: LANG_INFO[lang].translate });

/** English → `lang` on this device: ready, downloadable (from a click), or not on this browser. */
export async function translateStatus(lang: Lang): Promise<TranslateStatus> {
  const T = api();
  if (lang === "en") return "available";
  if (!T?.availability) return "unavailable";
  try {
    const s = await T.availability(pair(lang));
    if (s === "available") return "available";
    if (s === "downloadable" || s === "downloading") return "downloadable";
    return "unavailable";
  } catch {
    return "unavailable";
  }
}

const made = new Map<Lang, Promise<LocalTranslator | null>>();
const done = new Map<string, string>();

function translatorFor(lang: Lang): Promise<LocalTranslator | null> {
  let t = made.get(lang);
  if (!t) {
    t = (async () => {
      try {
        return (await api()?.create(pair(lang))) ?? null;
      } catch {
        return null;
      }
    })();
    made.set(lang, t);
    // A failed create (blocked, no space) can be tried again later.
    void t.then((x) => {
      if (!x) made.delete(lang);
    });
  }
  return t;
}

/**
 * The words in `lang`, as {english: translated}. Words that can't be translated are left out (the
 * English is shown). `download` allows fetching the language pack (only from a click).
 */
export async function translateWords(
  lang: Lang,
  words: readonly string[],
  download = false,
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (lang === "en" || !words.length) return out;
  const status = await translateStatus(lang);
  if (status === "unavailable" || (status === "downloadable" && !download)) return out;
  const t = await translatorFor(lang);
  if (!t) return out;
  for (const w of words) {
    const key = `${lang}\n${w}`;
    let v = done.get(key);
    if (v === undefined) {
      try {
        v = (await t.translate(w)).trim();
        if (v) done.set(key, v);
      } catch {
        v = "";
      }
    }
    if (v) out[w] = v;
  }
  return out;
}

/**
 * Start getting `lang` ready now (a Scan saved while another language is chosen: the tap allows the
 * download), so its chips are translated as soon as the new appliance has them.
 */
export function prepareLanguage(lang: Lang): void {
  if (lang === "en") return;
  void translateStatus(lang).then((s) => {
    if (s === "downloadable") void translatorFor(lang);
  });
}

/** True while `lang` is being downloaded on this device (from a click elsewhere). */
export function translatePreparing(lang: Lang): boolean {
  return made.has(lang);
}

/** For tests: forget translators and translations. */
export function resetTranslations(): void {
  made.clear();
  done.clear();
}
