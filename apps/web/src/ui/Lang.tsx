import { LANG_INFO, LANGS, type Lang } from "@panel/core";
import { useState } from "preact/hooks";
import { t } from "./strings";

/**
 * The answer language: "English", a one-tap chip for the panel's own language ("Nederlands" on a
 * Dutch panel), the current choice, and "More languages" for all eight. The chips say each
 * language in itself; the rest of the screen's chrome stays in English.
 */
export function LangBar({
  lang,
  panelLang,
  onChange,
}: {
  lang: Lang;
  /** The language the panel is printed in, when it isn't English. */
  panelLang: Lang | null;
  onChange: (lang: Lang) => void;
}) {
  const [more, setMore] = useState(false);
  const quick = [...new Set<Lang>(["en", ...(panelLang ? [panelLang] : []), lang])];
  const chip = (l: Lang) => (
    <button
      key={l}
      type="button"
      class={`chip lang-chip${l === lang ? " is-on" : ""}`}
      aria-pressed={l === lang}
      lang={l}
      onClick={() => {
        onChange(l);
        setMore(false);
      }}
    >
      {LANG_INFO[l].native}
    </button>
  );
  return (
    <div class="lang-bar" role="group" aria-label={t("lang.label")}>
      <div class="chips chips--row">
        {quick.map(chip)}
        <button
          type="button"
          class="chip lang-chip lang-chip--more"
          aria-expanded={more}
          aria-controls="lang-list"
          onClick={() => setMore(!more)}
        >
          {t("lang.more")}
        </button>
      </div>
      {more ? (
        <div id="lang-list" class="chips lang-list" role="group" aria-label={t("lang.pick")}>
          {LANGS.map(chip)}
        </div>
      ) : null}
    </div>
  );
}
