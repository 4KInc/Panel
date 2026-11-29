// Port of packages/panel-core/src/locale.ts: answers in the person's language. Every instruction
// word comes from the templates in shared/panel-locales/answers.json (on the classpath as
// /answers.json, read once at runtime); English matches today's answers word for word. Control
// names are always the printed text; the meaning in brackets is left out when the panel is printed
// in the answer language, otherwise it is the English meaning translated on the device (`tr`), or
// the English meaning when no translator is available.
package com.heartlinmachado.panel.core

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject

val LANGS: List<String> = listOf("en", "nl", "es", "de", "fr", "zh", "ja", "hi")

data class LangInfo(
    /** In English ("Dutch"). */
    val name: String,
    /** In the language itself ("Nederlands"): the chip's words. */
    val native: String,
    /** Speech recognition and read-aloud tag ("nl-NL"). */
    val speech: String,
    /** On-device translation code ("nl"). */
    val translate: String,
)

private class LocaleTable(val languages: Map<String, LangInfo>, val strings: Map<String, Map<String, String>>)

private val TABLE: LocaleTable by lazy {
    val text = LocaleTable::class.java.getResourceAsStream("/answers.json")?.use { it.readBytes().toString(Charsets.UTF_8) }
        ?: error("answers.json is not on the classpath (core/build.gradle.kts resources)")
    val root = parseJson(text).jsonObject
    fun JsonObject.s(k: String) = (this[k] as JsonPrimitive).content
    val languages = LinkedHashMap<String, LangInfo>()
    for ((code, e) in root["languages"]!!.jsonObject) {
        val o = e.jsonObject
        languages[code] = LangInfo(o.s("name"), o.s("native"), o.s("speech"), o.s("translate"))
    }
    val strings = LinkedHashMap<String, Map<String, String>>()
    for ((code, e) in root["strings"]!!.jsonObject) {
        val m = LinkedHashMap<String, String>()
        for ((k, v) in e.jsonObject) m[k] = (v as JsonPrimitive).content
        strings[code] = m
    }
    LocaleTable(languages, strings)
}

val LANG_INFO: Map<String, LangInfo> get() = TABLE.languages

fun isLang(x: Any?): Boolean = x is String && x in LANGS

/** Every key a language needs (all of English's, except English-only ordinals). */
fun localeKeys(): List<String> = TABLE.strings.getValue("en").keys.toList()

private val PLACEHOLDER = Regex("\\{([A-Za-z0-9_]+)\\}")

/** A placeholder value the way JS `String(x)` writes it (3, not 3.0). */
private fun paramText(v: Any?): String = when (v) {
    null -> "undefined"
    is Double -> Js.num(v)
    is Float -> Js.num(v.toDouble())
    else -> v.toString()
}

/** The template for `key` in `lang` (English when a language has none), placeholders filled. */
fun say(lang: String, key: String, params: Map<String, Any?> = emptyMap()): String {
    val t = TABLE.strings[lang]?.get(key) ?: TABLE.strings.getValue("en")[key] ?: key
    return PLACEHOLDER.replace(t) { m -> if (params.containsKey(m.groupValues[1])) paramText(params[m.groupValues[1]]) else m.value }
}

fun say(lang: String, key: String, vararg params: Pair<String, Any?>): String = say(lang, key, mapOf(*params))

/** A language's own template, or null (for coverage checks and English-only keys). */
fun template(lang: String, key: String): String? = TABLE.strings[lang]?.get(key)

/**
 * How an answer is worded: its language, and the on-device translation of English meanings
 * (identity when none: the English meaning is shown).
 */
data class Voice(val lang: String, val tr: (String) -> String)

val ENGLISH: Voice = Voice("en") { it }

/** A number with its unit or mark ("40'", "1:30", "20 °C", "15 min"): never translated. */
private val NUMBER_UNIT = Js.re("(\\d[\\d:.,]*\\s*(?:'|\"|′|″|°\\s*[CF]?|%|(?:min|sec|kg|lb|ml|h|s|g|l)\\b)?)", ignoreCase = true)
private val LETTER_RE = Regex("\\p{L}")
private val LEAD_WS = Js.re("^\\s*")
private val TRAIL_WS = Js.re("\\s*$")

/** JS `text.split(NUMBER_UNIT)`: the text between numbers at even indexes, the numbers at odd ones. */
private fun splitNumbers(text: String): List<String> {
    val out = ArrayList<String>()
    var last = 0
    for (m in NUMBER_UNIT.findAll(text)) {
        out.add(text.substring(last, m.range.first))
        out.add(m.groupValues[1])
        last = m.range.last + 1
    }
    out.add(text.substring(last))
    return out
}

/** The numbers of a text with their units ("40'", "1:30", "15 min"), as written. */
fun numberParts(text: String): List<String> =
    splitNumbers(text).filterIndexed { i, _ -> i % 2 == 1 }.map(Js::trim).filter { it.isNotEmpty() }

/** The word parts of a text, without its numbers and units (what the translator is given). */
fun wordParts(text: String): List<String> =
    splitNumbers(text).filterIndexed { i, _ -> i % 2 == 0 }.map(Js::trim).filter { LETTER_RE.containsMatchIn(it) }

/**
 * A text in the answer language: its word parts translated on the device, its numbers, units and
 * times exactly as written ("Super Quick 40'" → "超高速 40'", never "40 feet").
 */
fun trText(v: Voice, text: String): String {
    if (v.lang == "en") return text
    return splitNumbers(text).mapIndexed { i, p ->
        if (i % 2 == 1 || !LETTER_RE.containsMatchIn(p)) p
        else {
            val lead = LEAD_WS.find(p)?.value ?: ""
            val trail = TRAIL_WS.find(p)?.value ?: ""
            "$lead${v.tr(Js.trim(p))}$trail"
        }
    }.joinToString("")
}

private val NAME_TO_LANG = mapOf(
    "English" to "en", "Dutch" to "nl", "Flemish" to "nl", "Spanish" to "es", "German" to "de",
    "French" to "fr", "Chinese" to "zh", "Japanese" to "ja", "Hindi" to "hi",
)

/** The language a control is printed in, as an answer language, or null (unknown or other). */
fun printedLang(c: Control?): String? {
    if (c?.language == null || Js.trim(c.language).isEmpty()) return null
    return NAME_TO_LANG[languageName(c.language)]
}

/**
 * The panel's printed language when it isn't English (for the one-tap chip, "Nederlands" on a
 * Dutch panel): the language most of its printed controls are in.
 */
fun panelLang(controls: List<Control>): String? {
    val n = LinkedHashMap<String, Int>()
    for (c in controls) {
        val l = printedLang(c) ?: continue
        n[l] = (n[l] ?: 0) + 1
    }
    val best = n.entries.sortedByDescending { it.value }.firstOrNull()
    return if (best != null && best.key != "en") best.key else null
}

/** An ordinal in words ("second") where the language has them, else its number form ("2e"). */
fun ordinal(lang: String, n: Int): String = template(lang, "ord.$n") ?: say(lang, "ord.n", "n" to n)
