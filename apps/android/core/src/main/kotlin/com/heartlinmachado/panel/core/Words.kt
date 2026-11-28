// Port of packages/panel-core/src/words.ts: steps in plain words for the screen and read-aloud,
// in English or another answer language (templates from Locale.kt).
package com.heartlinmachado.panel.core

val SAFETY_LINE: String = say("en", "safety.start")

/** The safety line for an answer with no Start-type step: its last step is the check. */
val SAFETY_CHANGE: String = say("en", "safety.change")

private val START_WORD = Regex("\\bstart\\b", RegexOption.IGNORE_CASE)

/**
 * True when the control is a Start-type control: the Scan's start role. The word check is the
 * fallback only when no control on the map has that role, so the safety line never disappears.
 */
fun isStartControl(map: PanelMap, id: String): Boolean {
    val c = byId(map, id) ?: return false
    return if (map.controls.any { it.roles?.contains("start") == true }) c.roles?.contains("start") == true
    else START_WORD.containsMatchIn("${c.label} ${c.meaning ?: ""}")
}

/**
 * The safety line an answer ends with: "Check the display before pressing Start." when a step
 * presses a Start-type control (or there are no steps), else "Check the display shows the change."
 */
fun safetyLine(map: PanelMap, steps: List<Step>, lang: String = "en", suggested: Boolean = false): String {
    val start = steps.isEmpty() || steps.any { isStartControl(map, it.controlId) }
    // Suggested steps (the compose fallback): one line, "Suggested steps: check the display …".
    if (suggested) return say(lang, if (start) "safety.suggestedStart" else "safety.suggestedChange")
    return say(lang, if (start) "safety.start" else "safety.change")
}

/** "en" or a language code → a Voice (no translator: English meanings). */
fun voiceOf(lang: String): Voice = if (lang == "en") ENGLISH else Voice(lang) { it }

private val WS_ALL = Js.re("\\s+")

/** Same words, ignoring case and spacing. */
private fun same(a: String, b: String) =
    Js.replaceAll(oneLine(a).lowercase(), WS_ALL, "") == Js.replaceAll(oneLine(b).lowercase(), WS_ALL, "")

private val LETTER = Regex("\\p{L}")
fun hasLetters(s: String): Boolean = LETTER.containsMatchIn(s)

private val UP_ARROW = Js.re("\\s*▲")
private val DOWN_ARROW = Js.re("\\s*▼")
private val ICON_LABEL = Js.re("^\\[[^\\]]+\\]$")
private val ARROW_TAIL = Js.re("^(.*?)(\\s*[▲▼].*)?$")

/**
 * A control's name in an answer that isn't English: the printed text exactly as on the panel,
 * then its meaning in the answer language in brackets, unless the panel is printed in that
 * language or the meaning says the same. A control with nothing printed (icons, an arrow) is
 * called by its meaning in the answer language.
 */
fun localName(c: Control?, name: String, v: Voice, speech: Boolean = false): String {
    fun arrows(t: String) =
        if (speech) {
            val up = say(v.lang, "arrow.up")
            val down = say(v.lang, "arrow.down")
            DOWN_ARROW.replace(UP_ARROW.replace(t) { " $up" }) { " $down" }
        } else t
    if (c == null) return arrows(name)
    iconHeadline(c)?.let { return iconWords(it, v) }
    // Maps saved before Scans recorded printed text: the label is what's printed (in English).
    val raw = if (c.printedText == null && !c.isIconOnly && !ICON_LABEL.containsMatchIn(Js.trim(c.label))) name else c.printedText
    val printed = if (!raw.isNullOrEmpty() && !c.isIconOnly) printedName(oneLine(raw)) else ""
    if (printed.isEmpty() || !hasLetters(printed)) {
        // Nothing to read on it: its name ("Freezer ▲", an icon's name) in the answer language.
        val m = ARROW_TAIL.find(name)
        val words = Js.trim(m?.groupValues?.get(1) ?: name)
        val tail = m?.groupValues?.get(2) ?: ""
        return arrows(if (hasLetters(words)) "${trText(v, words)}$tail" else name)
    }
    if (printedLang(c) == v.lang) return arrows(printed)
    val meaning = trText(v, meaningOfName(c, name))
    return arrows(if (same(meaning, printed)) printed else "$printed ($meaning)")
}

/** "Auto mode (A button)": an icon-only control by its meaning, then a short icon hint. */
private fun iconWords(ih: IconHeadline, v: Voice): String {
    val hint = if (ih.hint.length > 1) trText(v, ih.hint) else ih.hint
    return "${trText(v, ih.meaning)} (${say(v.lang, "detail.iconButton", "icon" to hint)})"
}

/** The English meaning behind a step's name (the name's own words when the Scan gave none). */
private fun meaningOfName(c: Control, name: String): String = printedName(c.meaning ?: name)

private val UNIT_WORDS = Js.re("°\\s*[CF]\\b|\\b(min|sec|kg|lb)\\b", ignoreCase = true)

/** A dial position in an answer that isn't English: as printed, then its meaning (same rules). */
fun localOption(c: Control?, option: String, v: Voice): String {
    val printed = printedOption(c, option) ?: option
    if (c != null && printedLang(c) == v.lang) return printed
    // Numbers and units ("40'", "30°C", "15 min") stay as printed, never translated.
    if (!hasLetters(Js.replaceAll(option, UNIT_WORDS, ""))) return printed
    val meaning = trText(v, option)
    return if (same(meaning, printed)) printed else "$printed ($meaning)"
}

private val HOLD_TO = Js.re("\\bhold to\\s+", ignoreCase = true)
private val STARTS_DIGIT = Js.re("^\\d")
private val ICON_NAME = Regex("^\\[[^\\]]+]$")

/**
 * One step in plain words. "screen" shows printed text that isn't English next to the English
 * ("Press 加热 (Heat)"); "speech" says the English and where to look. In another answer language
 * (`lang`), every word comes from its templates and names follow [localName].
 */
fun stepWords(map: PanelMap, s: Step, voice: String = "screen", lang: String = "en"): String =
    stepWords(map, s, voice, voiceOf(lang))

fun stepWords(map: PanelMap, s: Step, voice: String, lang: Voice): String {
    val v = lang
    val en = v.lang == "en"
    fun t(key: String, vararg p: Pair<String, Any?>) = say(v.lang, key, *p)
    val x = byId(map, s.controlId)
    fun named(id: String?, name: String): String {
        val c = byId(map, id)
        if (!en) return localName(c, name, v, voice == "speech")
        iconHeadline(c)?.let { return iconWords(it, v) }
        return if (voice == "speech") spokenName(c, name, "en") else shownName(c, name)
    }
    fun opt(o: String) =
        if (!en) localOption(x, o, v) else if (voice == "speech") spokenOption(x, o, "en") else shownOption(x, o)
    // Printed hints are not part of the name: "°C/°F Hold 3 sec" → "°C/°F".
    val label = x?.label ?: s.controlId
    // An older map's "[snowflake icon]" name is said as the icon in plain words, never in brackets.
    val plain = if (ICON_NAME.matches(label.trim())) iconName(label) else printedName(label)
    // A dial named after one of its own positions ("Uit") is "the dial".
    val isDial = x?.kind == "dial"
    val anon = isDial && dialNamedByPosition(x)
    val noun = if (x != null) dialNoun(x) else "dial"
    fun theNoun(n: String) =
        if (n in listOf("dial", "ring", "knob", "wheel")) t("noun.$n") else if (en) "the $n" else t("noun.dial")
    val name = if (anon) theNoun(noun) else named(s.controlId, plain)
    val untilV = s.until ?: ""
    val sup = SUPERLATIVE_UNTIL.entries.firstOrNull { it.value == untilV }?.key
    val until = when {
        sup != null -> t(if (sup == "lastLight") "step.isLit" else "step.isShown", "value" to t("what.$sup"))
        STARTS_DIGIT.containsMatchIn(untilV) -> t("step.displayShows", "value" to untilV)
        x?.group == "mode" -> t("step.modeShows", "value" to opt(untilV))
        else -> t("step.isLit", "value" to opt(untilV))
    }
    val seconds = s.seconds?.takeIf { it != 0.0 && !it.isNaN() }
    return when (s.action) {
        "hold" -> {
            // Two buttons held together: "Hold Spin and Ready in together for 3 seconds".
            val other = s.withId?.let { byId(map, it) }
            if (other != null) {
                val b = named(other.id, printedName(other.label))
                return if (seconds != null) t("step.holdTogether", "a" to name, "b" to b, "seconds" to seconds)
                else t("step.holdTogetherStart", "a" to name, "b" to b)
            }
            // "Hold to Start" → "Hold Start …".
            val what = Js.trim(Js.replaceFirst(plain, HOLD_TO, "")).ifEmpty { plain }
            val n = named(s.controlId, what)
            if (seconds != null) t("step.hold", "name" to n, "seconds" to seconds) else t("step.holdStart", "name" to n)
        }
        "turn_to" -> when {
            s.until.isNullOrEmpty() -> t("step.turnDialTo", "to" to name)
            anon && noun == "dial" -> t("step.turnDialTo", "to" to opt(s.until))
            else -> t("step.turnTo", "name" to name, "to" to opt(s.until))
        }
        "press_until" -> {
            // A dial is turned, never pressed.
            if (isDial) return t("step.turnUntil", "name" to name, "until" to until)
            val altC = if (!s.altId.isNullOrEmpty()) byId(map, s.altId) else null
            val alt = altC?.let { named(it.id, it.label) }
            if (!alt.isNullOrEmpty()) t("step.pressOrUntil", "name" to name, "alt" to alt, "until" to until)
            else t("step.pressUntil", "name" to name, "until" to until)
        }
        "enter" -> {
            val key = ENTER_WHAT.entries.firstOrNull { it.value == s.until }?.key
            val what = when {
                s.until == null -> t("what.amount")
                key != null -> t("what.${if (key == "count") "number" else key}")
                en -> s.until
                else -> t("what.number")
            }
            t("step.enter", "what" to what)
        }
        "slide" -> if (!s.until.isNullOrEmpty()) t("step.slideTo", "name" to name, "to" to opt(s.until)) else t("step.slide", "name" to name)
        else -> when {
            isDial -> t("step.turn", "name" to name)
            (s.times ?: 1) > 1 -> t("step.pressTimes", "name" to name, "times" to (s.times ?: 1))
            else -> t("step.press", "name" to name)
        }
    }
}

private val SETTING_Q = Js.re("^Which setting should (.+) be turned to\\?$")
private val WHICH_Q = Js.re("^Which (.+)\\?$")

/**
 * A question in the answer language (English: as asked). The rules word their questions in
 * English; the same templates say them in another language, with the control's local name.
 */
fun questionWords(map: PanelMap, q: AskQuestion, lang: Voice = ENGLISH): String {
    val v = lang
    if (v.lang == "en") return q.text
    if (q.text == "Which cycle should the dial be on?") return say(v.lang, "question.cycle")
    if (q.text == "Which one?") return say(v.lang, "question.whichOne")
    val c = byId(map, q.controlId)
    SETTING_Q.find(q.text)?.groupValues?.get(1)?.takeIf { it.isNotEmpty() }?.let {
        return say(v.lang, "question.setting", "name" to localName(c, it, v))
    }
    WHICH_Q.find(q.text)?.groupValues?.get(1)?.takeIf { it.isNotEmpty() }?.let {
        return say(v.lang, "question.which", "word" to trText(v, it))
    }
    return q.text
}

fun questionWords(map: PanelMap, q: AskQuestion, lang: String): String = questionWords(map, q, voiceOf(lang))

/** A question's tap choice in the answer language: a dial position, as printed (+ meaning). */
fun choiceWords(map: PanelMap, q: AskQuestion, choice: String, lang: Voice = ENGLISH): String {
    if (lang.lang == "en" || q.controlId.isNullOrEmpty()) return choice
    return localOption(byId(map, q.controlId), choice, lang)
}

fun choiceWords(map: PanelMap, q: AskQuestion, choice: String, lang: String): String =
    choiceWords(map, q, choice, voiceOf(lang))

private val ARROW_REST = Js.re("\\s*[▲▼].*$")

/**
 * The English words an answer in `lang` needs translated (control meanings, positions, icons,
 * the appliance and a missing function), for the app's on-device translator. Empty for English.
 */
fun wordsToTranslate(map: PanelMap, steps: List<Step>, lang: String, extra: List<String> = emptyList()): List<String> {
    if (lang == "en") return emptyList()
    val out = LinkedHashSet<String>()
    fun add(s: String?) {
        val t = Js.trim(Js.replaceFirst(s ?: "", ARROW_REST, ""))
        out.addAll(wordParts(t))
    }
    for (s in steps)
        for (id in listOf(s.controlId, s.withId, s.altId)) {
            val c = byId(map, id)
            if (c == null || printedLang(c) == lang) continue
            add(c.meaning ?: c.label)
            add(printedName(c.label))
            if (!c.icon.isNullOrEmpty()) add(iconName(c.icon))
            if (!s.until.isNullOrEmpty() && !STARTS_DIGIT.containsMatchIn(s.until)) add(s.until)
        }
    for (c in map.controls)
        if (c.options.isNotEmpty() && printedLang(c) != lang) c.options.forEach(::add)
    extra.forEach(::add)
    return out.toList()
}
