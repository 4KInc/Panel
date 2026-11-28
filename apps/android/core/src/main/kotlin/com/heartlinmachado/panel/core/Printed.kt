// Port of packages/panel-core/src/printed.ts: any appliance, any language. A control keeps an
// English working name (`label`) and, from a Scan, the text as printed, its language, its English
// meaning and the icon. Answers show both when they differ; read-aloud says the English.
package com.heartlinmachado.panel.core

private val LATIN = Regex("^[\\p{IsLatin}\\p{N}\\p{P}\\p{S}\\p{Z}\\t\\n\\x0B\\f\\r\\uFEFF]*\\z")

/** Latin letters, digits, punctuation, symbols and spaces only (English, Spanish, German, …). */
fun isLatinScript(s: String): Boolean = LATIN.matches(s)

/** Full-width digits and colons ("１：３０") → "1:30". */
fun halfWidth(s: String): String {
    val sb = StringBuilder(s.length)
    for (ch in s) sb.append(
        when (ch) {
            in '０'..'９' -> '0' + (ch - '０')
            '：' -> ':'
            '．' -> '.'
            '　' -> ' '
            else -> ch
        },
    )
    return sb.toString()
}

private val ICON_GENERIC = Js.re("\\b(icon|symbol|sign|shape|logo|glyph|graphic|image|picture|button)\\b", ignoreCase = true)
private val ICON_JOIN = Js.re("\\b(?:with|inside|around|over|under|above|below|on|in|and|of|between|surrounded|next)\\b", ignoreCase = true)
private val ICON_LETTER = Js.re("\\b(?:letter|character|number)\\s+([A-Za-z0-9])\\b", ignoreCase = true)
private val ICON_ONE_CHAR = Js.re("^\\s*([A-Za-z0-9])\\s*$")
private val ICON_BRACKETED = Js.re("^\\[[^\\]]+\\]$")

/**
 * A short name for an icon, for a hint ("A" for "Letter A inside circle with arrows", "moon" for
 * "Crescent moon with stars"): its letter, else the last word before "with", "inside", "around"….
 */
fun iconHint(icon: String): String {
    val head = ICON_JOIN.find(icon)?.let { icon.substring(0, it.range.first) } ?: icon
    val letter = ICON_LETTER.find(head) ?: ICON_ONE_CHAR.find(head)
    val l = letter?.groupValues?.get(1)
    if (!l.isNullOrEmpty()) return l.uppercase()
    val words = Js.split(Js.trim(Js.replaceAll(head, ICON_GENERIC, " ")), WS).filter { it.isNotEmpty() }
    return (words.lastOrNull() ?: iconName(icon)).lowercase()
}

/** What an icon-only control does, and a short hint of its icon (see [iconHeadline]). */
data class IconHeadline(val meaning: String, val hint: String)

/**
 * An icon-only control said by what it does, with a short icon hint: "Auto mode" and "A" for an
 * "A in a circle" button ("Press Auto mode (A button)"). Null when nothing better than the icon
 * description is known (then the icon is the name), and for arrows (named by what they set).
 */
fun iconHeadline(c: Control?): IconHeadline? {
    if (c == null || !isIconControl(c) || c.kind == "arrow_up" || c.kind == "arrow_down") return null
    val icon = iconName(c.icon ?: c.label)
    val m = Js.trim(c.meaning ?: (if (ICON_BRACKETED.containsMatchIn(Js.trim(c.label))) "" else c.label))
    if (m.isEmpty() || sameWords(m, icon) || sameWords(m, iconName(c.label))) return null
    return IconHeadline(m.substring(0, 1).uppercase() + m.substring(1), iconHint(icon))
}

/** The control's English meaning; maps saved before Scan recorded meanings use the name. */
fun meaningOf(c: Control): String = c.meaning ?: c.label

private fun upFirstP(s: String) = if (s.isEmpty()) s else s.substring(0, 1).uppercase() + s.substring(1)

/** "[speaker icon]" → "Speaker"; never brackets (as printed.ts). */
fun iconName(token: String): String {
    val w = token.trim().replace(Regex("^\\[|]$"), "").replace(Regex("\\s+icon$", RegexOption.IGNORE_CASE), "").trim()
    return upFirstP(w)
}

/** Every "[x icon]" in a sentence, as the icon's plain name. */
fun withIconNames(s: String): String = s.replace(Regex("\\[([^\\]]+)]")) { iconName(it.value) }

/** Icons only, or a bracketed icon name from an older map. */
fun isIconControl(c: Control): Boolean =
    c.isIconOnly || ((c.printedText ?: "").trim().isEmpty() && !c.icon.isNullOrBlank()) ||
        Regex("^\\[[^\\]]+]$").matches(c.label.trim())

/** An icon-only control's icon, in plain words, when it says something the English name doesn't. */
fun iconDiffers(c: Control): String? {
    if (!isIconControl(c)) return null
    val icon = iconName(c.icon ?: c.label)
    return if (oneLine(icon).lowercase() == oneLine(iconName(c.label)).lowercase()) null else icon
}

private val WS = Js.re("\\s+")

/** One line, one space: printed text often breaks across lines ("Start⏎Stop"). */
fun oneLine(s: String): String = Js.trim(Js.replaceAll(s, WS, " "))

private fun norm(s: String) = oneLine(s).lowercase()
private val SPACES = Regex("\\s+")
/** Same words, only spaced differently ("Towels/ Sheets" and "Towels/Sheets"): not a translation. */
fun sameWords(a: String, b: String) = norm(halfWidth(a)).replace(SPACES, "") == norm(halfWidth(b)).replace(SPACES, "")

/** The printed text when it says something the English name doesn't (another language). */
fun printedDiffers(c: Control): String? {
    val p = c.printedText?.let(::oneLine)
    if (p.isNullOrEmpty() || c.isIconOnly) return null
    return if (sameWords(p, c.label)) null else p
}

/** Answers are English for now; the phrases are kept in one table so another language can be added. */
val ANSWER_LANGUAGES = listOf("en")

class Phrases(
    val press: (String, Int) -> String,
    val hold: (String, Double?) -> String,
    val holdTogether: (String, String, Double?) -> String,
    val turnTo: (String, String) -> String,
    val turnDialTo: (String) -> String,
    val turnUntil: (String, String) -> String,
    val turn: (String) -> String,
    val pressUntil: (String, String?, String) -> String,
    val displayShows: (String) -> String,
    val modeShows: (String) -> String,
    val isLit: (String) -> String,
    val enter: (String?) -> String,
    val slide: (String, String?) -> String,
    val markedScript: (String) -> String,
    val markedText: (String) -> String,
    val markedIcon: (String) -> String,
    val markedSetting: (String) -> String,
)

val PHRASES: Map<String, Phrases> = mapOf(
    "en" to Phrases(
        press = { n, t -> "Press $n${if (t > 1) " $t times" else ""}" },
        hold = { n, s -> "Hold $n" + if (s != null && s != 0.0 && !s.isNaN()) " for ${Js.num(s)} seconds" else " until it starts" },
        holdTogether = { a, b, s -> "Hold $a and $b together" + if (s != null && s != 0.0 && !s.isNaN()) " for ${Js.num(s)} seconds" else " until it starts" },
        turnTo = { n, to -> "Turn $n to $to" },
        turnDialTo = { p -> "Turn the dial to $p" },
        turnUntil = { n, u -> "Turn $n until $u" },
        turn = { n -> "Turn $n" },
        pressUntil = { n, alt, u -> "Press $n${if (!alt.isNullOrEmpty()) " or $alt" else ""} until $u" },
        displayShows = { v -> "the display shows $v" },
        modeShows = { v -> "$v shows" },
        isLit = { v -> "$v is lit" },
        enter = { w -> "Enter ${w ?: "the amount"} on the number pad" },
        slide = { n, to -> if (!to.isNullOrEmpty()) "Slide $n to $to" else "Slide $n" },
        markedScript = { lang -> "the button marked with $lang characters" },
        markedText = { p -> "the button marked $p" },
        markedIcon = { i -> "the button with the ${if (i.isEmpty()) i else i.substring(0, 1).lowercase() + i.substring(1)} icon" },
        markedSetting = { p -> "the setting marked ${Js.replaceAll(p, PRIMES, "")}" },
    ),
)

private val LANGUAGE_NAME = mapOf(
    "zh" to "Chinese", "ja" to "Japanese", "ko" to "Korean", "ar" to "Arabic", "he" to "Hebrew",
    "hi" to "Hindi", "ru" to "Russian", "el" to "Greek", "th" to "Thai",
)
private val PAREN_TAIL = Js.re("\\s*\\(.*\\)\\s*$")

/** "zh" / "chinese" / "Chinese (Simplified)" → "Chinese". */
fun languageName(language: String?): String {
    val l = Js.trim(language ?: "")
    if (l.isEmpty()) return "other"
    val code = LANGUAGE_NAME[l.lowercase().take(2)]
    if (code != null && l.length <= 5) return code
    val word = Js.replaceFirst(l, PAREN_TAIL, "")
    return word.take(1).uppercase() + word.drop(1)
}

/** On screen: "加热 (Heat)" when the printed text differs, else the name. */
fun shownName(c: Control?, name: String): String {
    val p = c?.let { printedDiffers(it) ?: iconDiffers(it) }
    return if (p != null) "$p ($name)" else name
}

/** Read aloud: the English name, then where to look when the printed text is different. */
fun spokenName(c: Control?, name0: String, lang: String = "en"): String {
    // "Freezer ▲" is read "Freezer up".
    val name = name0.replace(Regex("\\s*▲"), " up").replace(Regex("\\s*▼"), " down")
    val icon = c?.let(::iconDiffers)
    if (c != null && icon != null && printedDiffers(c) == null) return "$name (${PHRASES.getValue(lang).markedIcon(icon)})"
    val p = c?.let(::printedDiffers) ?: return name
    val ph = PHRASES.getValue(lang)
    val where = if (isLatinScript(p)) ph.markedText(p) else ph.markedScript(languageName(c.language))
    return "$name ($where)"
}

private val PRIMES = Js.re("['′’]")

/** The option as printed, when the panel prints it differently ("Extra Snel 40'"), else null. */
fun printedOption(c: Control?, option: String): String? {
    val po = c?.printedOptions
    if (po.isNullOrEmpty()) return null
    val i = c.options.indexOfFirst { norm(it) == norm(option) }
    val p = if (i >= 0) po.getOrNull(i) else null
    return if (!p.isNullOrEmpty() && !sameWords(p, option)) oneLine(p) else null
}

/** A printed option on screen: "高 (High)" when printed differently, else the option. */
fun shownOption(c: Control?, option: String): String {
    val p = printedOption(c, option)
    return if (p != null) "$p ($option)" else option
}

/** Read aloud: "Super Quick 40' (the setting marked Extra Snel 40)" when printed differently. */
fun spokenOption(c: Control?, option: String, lang: String = "en"): String {
    // Only a printed name a voice can say (Latin script); the button's own name says the script.
    val p = printedOption(c, option)
    return if (p != null && isLatinScript(p)) "$option (${PHRASES.getValue(lang).markedSetting(p)})" else option
}

/** A dial named after one of its own positions ("Uit"), or with nothing printed on it: "the dial". */
fun dialNamedByPosition(c: Control?): Boolean {
    if (c == null || c.kind != "dial") return false
    if (c.printedText != null && Js.trim(c.printedText).isEmpty() && c.icon.isNullOrBlank()) return true
    val names = listOf(c.label, c.printedText ?: "").map(::norm).filter { it.isNotEmpty() }
    return (c.options + (c.printedOptions ?: emptyList())).any { norm(it) in names }
}

private val DIAL_NOUN = Js.re("\\b(ring|wheel|knob)\\b", true)

/** What a dial with no usable name is called: the Scan's word for it; old maps read its name. */
fun dialNoun(c: Control): String =
    c.noun?.takeIf { it.isNotEmpty() } ?: DIAL_NOUN.find("${c.label} ${c.meaning ?: ""}")?.groupValues?.get(1)?.lowercase() ?: "dial"

/** A button with nothing printed on or next to it and no icon: what it does is a guess. */
fun blankButton(c: Control): Boolean =
    (c.kind == "button" || c.kind == "toggle") && c.printedText != null &&
        Js.trim(c.printedText).isEmpty() && c.icon.isNullOrBlank() && c.confirmed != true

private val UNITS: List<Pair<Regex, String>> = listOf(
    Js.re("℃|度|°\\s*C\\b", ignoreCase = true) to "°C",
    Js.re("℉|°\\s*F\\b", ignoreCase = true) to "°F",
    Js.re("分|min", ignoreCase = true) to "min",
    Js.re("秒|sec\\b|s\\b", ignoreCase = true) to "s",
    Js.re("%|％") to "%",
)
private val CLOCK = Js.re("(\\d{1,2}):(\\d{2})")
private val NUMBER = Js.re("-?\\d+(?:\\.\\d+)?")

/** What the display shows, from its printed text (any script): "２２℃" → 22 °C, "1:30" → 90 s ("time"). */
fun displayFromText(text: String?): Display {
    val t = halfWidth(text ?: "")
    CLOCK.find(t)?.let { m ->
        return Display(Js.toNumber(m.groupValues[1]) * 60 + Js.toNumber(m.groupValues[2]), "time")
    }
    val n = NUMBER.find(t) ?: return Display(null, null)
    val rest = t.substring(n.range.last + 1)
    val unit = UNITS.firstOrNull { it.first.containsMatchIn(rest) }?.second
    return Display(Js.toNumber(n.value), unit)
}

/** The display number the rules count from (R6): the model's number, else read from the text. */
fun displayValue(map: PanelMap): Double? {
    val d = map.display
    val cur = d.currentValue
    if (cur != null && !cur.isNaN() && !cur.isInfinite()) return cur
    val read = displayFromText(d.text)
    return if (read.unit == "time") null else read.currentValue
}

/** A control's name for the model: the English name, plus printed text and icon when recorded. */
fun nameForModel(c: Control): String {
    val p = printedDiffers(c)
    val icon = c.icon
    return c.label + (if (p != null) " (printed: $p)" else "") +
        (if (!icon.isNullOrEmpty() && !c.label.contains(icon)) " (icon: $icon)" else "")
}

private val ENGLISH_LANGUAGE = Js.re("^(english|en)\\b", ignoreCase = true)
private val BRACKETS = Js.re("^\\[|\\]$")

/**
 * The English working name: the printed text when it's English, else its English meaning;
 * icon-only controls: the icon in brackets. A raw control with `label` (older reads) keeps it.
 */
/** The name of a button with nothing printed on it, no icon and no meaning. */
const val BLANK_NAME = "Blank button"

fun workingLabel(o: kotlinx.serialization.json.JsonObject): String {
    if (o.containsKey("label") && o["label"] !is kotlinx.serialization.json.JsonNull) return Js.str(o["label"])
    val printed = oneLine(halfWidth(o.str("printedText") ?: ""))
    val icon = o.str("icon")?.let { Js.replaceAll(Js.trim(it), BRACKETS, "") }
    // Icons only: what it does (from the icon), never a bracketed placeholder.
    if (!icon.isNullOrEmpty() && (printed.isEmpty() || o.bool("isIconOnly") == true)) {
        val m = o.str("meaning")?.let(Js::trim)
        return if (!m.isNullOrEmpty()) m.substring(0, 1).uppercase() + m.substring(1) else iconName(icon)
    }
    val language = o.str("language")
    val english = language.isNullOrEmpty() || ENGLISH_LANGUAGE.containsMatchIn(Js.trim(language))
    if (printed.isNotEmpty() && english && isLatinScript(printed)) return printed
    val meaning = o.str("meaning")?.let(Js::trim)
    // Nothing printed, no icon, no meaning: a blank button, never its raw id.
    return meaning?.ifEmpty { null } ?: printed.ifEmpty { null } ?: BLANK_NAME
}
