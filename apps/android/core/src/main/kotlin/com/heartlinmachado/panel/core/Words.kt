// Port of packages/panel-core/src/words.ts: steps in plain words for the screen and read-aloud.
package com.heartlinmachado.panel.core

const val SAFETY_LINE = "Check the display before pressing Start."

/** The safety line for an answer with no Start-type step: its last step is the check. */
const val SAFETY_CHANGE = "Check the display shows the change."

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

/** "Check the display before pressing Start." when a step presses Start (or none), else the change. */
fun safetyLine(map: PanelMap, steps: List<Step>): String =
    if (steps.isEmpty() || steps.any { isStartControl(map, it.controlId) }) SAFETY_LINE else SAFETY_CHANGE

private val HOLD_TO = Js.re("\\bhold to\\s+", ignoreCase = true)
private val STARTS_DIGIT = Js.re("^\\d")

/**
 * One step in plain words. "screen" shows printed text that isn't English next to the English
 * ("Press 加热 (Heat)"); "speech" says the English and where to look.
 */
fun stepWords(map: PanelMap, s: Step, voice: String = "screen", lang: String = "en"): String {
    val p = PHRASES.getValue(lang)
    val x = byId(map, s.controlId)
    fun named(id: String?, name: String): String {
        val c = byId(map, id)
        return if (voice == "speech") spokenName(c, name, lang) else shownName(c, name)
    }
    fun opt(v: String) = if (voice == "speech") spokenOption(x, v, lang) else shownOption(x, v)
    // Printed hints are not part of the name: "°C/°F Hold 3 sec" → "°C/°F".
    val label = x?.label ?: s.controlId
    // An older map's "[snowflake icon]" name is said as the icon in plain words, never in brackets.
    val plain = if (Regex("^\\[[^\\]]+]$").matches(label.trim())) iconName(label) else printedName(label)
    // A dial named after one of its own positions ("Uit") is "the dial".
    val isDial = x?.kind == "dial"
    val anon = isDial && dialNamedByPosition(x)
    val name = if (anon) "the ${dialNoun(x!!)}" else named(s.controlId, plain)
    return when (s.action) {
        "hold" -> {
            // Two buttons held together: "Hold Spin and Ready in together for 3 seconds".
            val other = s.withId?.let { byId(map, it) }
            if (other != null) return p.holdTogether(name, named(other.id, printedName(other.label)), s.seconds)
            // "Hold to Start" → "Hold Start …".
            val what = Js.trim(Js.replaceFirst(plain, HOLD_TO, "")).ifEmpty { plain }
            p.hold(named(s.controlId, what), s.seconds)
        }
        "turn_to" -> when {
            s.until.isNullOrEmpty() -> p.turnDialTo(name)
            anon && name == "the dial" -> p.turnDialTo(opt(s.until))
            else -> p.turnTo(name, opt(s.until))
        }
        "press_until" -> {
            val altC = if (!s.altId.isNullOrEmpty()) byId(map, s.altId) else null
            val alt = altC?.let { named(it.id, it.label) }
            val u = s.until ?: ""
            val until = when {
                STARTS_DIGIT.containsMatchIn(u) -> p.displayShows(u)
                x?.group == "mode" -> p.modeShows(opt(u))
                else -> p.isLit(opt(u))
            }
            // A dial is turned, never pressed.
            if (isDial) p.turnUntil(name, until) else p.pressUntil(name, alt, until)
        }
        "enter" -> p.enter(s.until)
        "slide" -> p.slide(name, if (!s.until.isNullOrEmpty()) opt(s.until) else null)
        else -> if (isDial) p.turn(name) else p.press(name, s.times ?: 1)
    }
}
