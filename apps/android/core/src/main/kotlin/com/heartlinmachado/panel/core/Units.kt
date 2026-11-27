package com.heartlinmachado.panel.core

/**
 * Units (2e), port of units.ts: the panel keeps its own units; a goal value in the other unit is
 * converted to the panel's before answering, and said ("20 °C (68 °F)").
 */
data class UnitNote(val shown: String, val asked: String)

data class ConvertedGoal(val goal: String, val notes: List<UnitNote>)

private fun panelText(map: PanelMap): String = (
    listOf(map.display.unit ?: "", map.display.text ?: "") +
        map.controls.flatMap { c -> listOf(c.label, c.printedText ?: "", c.function) + c.options + (c.printedOptions ?: emptyList()) } +
        map.recipes.map { it.goal }
    ).joinToString(" \n ")

private val CF_SWITCH = Regex("°\\s*C\\s*/\\s*°?\\s*F", RegexOption.IGNORE_CASE)

fun panelTempUnit(map: PanelMap): String? {
    val d = (map.display.unit ?: "").uppercase()
    if (Regex("^°?C$").matches(d)) return "°C"
    if (Regex("^°?F$").matches(d)) return "°F"
    val t = panelText(map).replace(CF_SWITCH, "")
    val c = Regex("°\\s*C\\b|\\bcelsius\\b|\\d\\s*º\\s*C\\b", RegexOption.IGNORE_CASE).containsMatchIn(t)
    val f = Regex("°\\s*F\\b|\\bfahrenheit\\b", RegexOption.IGNORE_CASE).containsMatchIn(t)
    return if (c && !f) "°C" else if (f && !c) "°F" else null
}

fun panelWeightUnit(map: PanelMap): String? {
    val t = panelText(map)
    val kg = Regex("\\bkg\\b|\\bkilo", RegexOption.IGNORE_CASE).containsMatchIn(t)
    val lb = Regex("\\blbs?\\b|\\bpounds?\\b", RegexOption.IGNORE_CASE).containsMatchIn(t)
    return if (kg && !lb) "kg" else if (lb && !kg) "lb" else null
}

fun panelClock(map: PanelMap): String? {
    val t = panelText(map)
    val h24 = Regex("\\b24\\s*h\\b|\\b(1[3-9]|2[0-3]):[0-5]\\d\\b", RegexOption.IGNORE_CASE).containsMatchIn(t)
    val h12 = Regex("\\b\\d{1,2}(:[0-5]\\d)?\\s*(am|pm)\\b|\\bAM\\b|\\bPM\\b").containsMatchIn(t)
    return if (h24 && !h12) "24h" else if (h12 && !h24) "12h" else null
}

private fun roundTo(n: Double, step: Double) = Math.round(n / step) * step
private fun num(n: Double): String {
    val r = Math.round(n * 10) / 10.0
    return if (r == Math.floor(r)) r.toLong().toString() else String.format(java.util.Locale.ROOT, "%.1f", r)
}

private val TEMP = Regex("(\\d+(?:[.,]\\d+)?)\\s*(?:°\\s*|º\\s*|degrees?\\s+|deg\\s+)?(celsius|centigrade|fahrenheit|c|f)\\b(?![a-z])", RegexOption.IGNORE_CASE)
private val WEIGHT = Regex("(\\d+(?:[.,]\\d+)?)\\s*(pounds?|lbs?|kilograms?|kilos?|kg|grams?|g)\\b", RegexOption.IGNORE_CASE)
private val CLOCK12 = Regex("\\b(\\d{1,2})(?::([0-5]\\d))?\\s*(am|pm|a\\.m\\.|p\\.m\\.)", RegexOption.IGNORE_CASE)
private val CLOCK24 = Regex("\\b(1[3-9]|2[0-3]|0\\d):([0-5]\\d)\\b")

private fun splice(s: String, m: MatchResult, with: String) = s.substring(0, m.range.first) + with + s.substring(m.range.last + 1)

fun convertGoalUnits(map: PanelMap, goal: String): ConvertedGoal {
    var g = goal
    val notes = ArrayList<UnitNote>()
    val temp = panelTempUnit(map)
    TEMP.find(g)?.let { t ->
        if (temp == null) return@let
        val v = t.groupValues[1].replace(",", ".").toDouble()
        val said = if (t.groupValues[2].startsWith("f", ignoreCase = true)) "°F" else "°C"
        if (said != temp) {
            val to = if (said == "°F") roundTo((v - 32) * 5 / 9, 1.0) else roundTo(v * 9 / 5 + 32, 1.0)
            notes.add(UnitNote("${num(to)} $temp", "${num(v)} $said"))
            g = splice(g, t, "${num(to)} degrees")
        }
    }
    val weight = panelWeightUnit(map)
    WEIGHT.find(g)?.let { w ->
        if (weight == null) return@let
        val v = w.groupValues[1].replace(",", ".").toDouble()
        val u = w.groupValues[2].lowercase()
        val kg = if (u.startsWith("k")) v else if (u.startsWith("g")) v / 1000 else null
        val lb = if (u.startsWith("p") || u.startsWith("l")) v else null
        if (weight == "kg" && lb != null) {
            val to = roundTo(lb * 0.4536, 0.1)
            notes.add(UnitNote("${num(to)} kg", "${num(v)} lb"))
            g = splice(g, w, "${num(to)} kg")
        } else if (weight == "lb" && kg != null) {
            val to = roundTo(kg / 0.4536, 0.1)
            notes.add(UnitNote("${num(to)} lb", "${num(v)} ${if (u.startsWith("g")) "g" else "kg"}"))
            g = splice(g, w, "${num(to)} lb")
        }
    }
    val clock = panelClock(map)
    val c12 = CLOCK12.find(g)
    if (clock == "24h" && c12 != null) {
        var h = c12.groupValues[1].toInt() % 12
        if (c12.groupValues[3].startsWith("p", ignoreCase = true)) h += 12
        val to = "${h.toString().padStart(2, '0')}:${c12.groupValues[2].ifEmpty { "00" }}"
        notes.add(UnitNote(to, c12.value.trim()))
        g = splice(g, c12, to)
    }
    val c24 = CLOCK24.find(g)
    if (clock == "12h" && c24 != null && c12 == null) {
        val h = c24.groupValues[1].toInt()
        val to = "${if (h % 12 == 0) 12 else h % 12}:${c24.groupValues[2]} ${if (h >= 12) "PM" else "AM"}"
        notes.add(UnitNote(to, c24.value))
        g = splice(g, c24, to)
    }
    return ConvertedGoal(g, notes)
}

data class NotedUnits(val steps: List<Step>, val unplaced: List<UnitNote>)

/** Say the conversion where the value appears ("20°C (68 °F)"), else return it as unplaced. */
fun noteUnits(steps: List<Step>, notes: List<UnitNote>): NotedUnits {
    val out = steps.toMutableList()
    val unplaced = ArrayList<UnitNote>()
    for (n in notes) {
        val value = n.shown.split(" ").first()
        val re = Regex("(^|[^\\d.])${value.replace(".", "\\.")}(\\s*(°\\s*[CF]|kg|lb)?)?(?![\\d.])", RegexOption.IGNORE_CASE)
        val i = out.indexOfFirst { it.until != null && re.containsMatchIn(it.until) }
        if (i >= 0) out[i] = out[i].copy(until = "${out[i].until!!.trim()} (${n.asked})")
        else unplaced.add(n)
    }
    return NotedUnits(out, unplaced)
}

fun unitLine(n: UnitNote) = "${n.asked} is ${n.shown} on this panel."
