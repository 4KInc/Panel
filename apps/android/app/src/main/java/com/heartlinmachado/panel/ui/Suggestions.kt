package com.heartlinmachado.panel.ui

import com.heartlinmachado.panel.core.PanelMap
import com.heartlinmachado.panel.core.startsWithVerb

/**
 * Display only, as web `ui/suggest.ts`: the words a person sees on a suggestion chip, the echo of
 * their goal, and a question's choices. What is asked never changes: a chip still asks with the
 * saved how-to's own goal, so the answer is the same; only the words shown are plainer.
 */

/** A suggestion chip: the plain words shown, and the goal that is asked. */
data class Suggestion(val label: String, val goal: String)

private val WS = Regex("\\s+")

/** Words that describe the machine rather than what a person wants, dropped from a chip. */
private val MACHINE_WORDS = Regex("\\b(indicator|function|feature)\\b")

/** "toggle X", "enable X", "turn X on or off" → X: the thing a person names. */
private val LEADS = listOf(
    Regex("^(?:toggle|enable|activate|select|choose|use|turn on|switch on)\\s+(?:the\\s+)?(.+)$"),
    Regex("^(?:turn|switch)\\s+(.+?)\\s+on\\s+or\\s+off$"),
    Regex("^(?:turn|switch)\\s+on\\s+or\\s+off\\s+(?:the\\s+)?(.+)$"),
    Regex("^(.+?)\\s+on\\s+or\\s+off$"),
)

/** "lock or unlock X" → "lock the X"; "open or close X" → "open the X". */
private val EITHER = Regex("^(\\w+)\\s+or\\s+(?:un\\1|\\w+)\\s+(?:the\\s+)?(.+)$")

/**
 * A saved how-to's goal in plain words for a chip: "toggle gentle drying" → "Gentle drying",
 * "lock or unlock controls" → "Lock the buttons", "reset water filter indicator" → "Reset water
 * filter". Never empty: falls back to the goal as written.
 */
fun chipLabel(goal: String): String {
    var s = goal.trim().replace(WS, " ").lowercase()
    if (s.isEmpty()) return goal.trim()
    s = MACHINE_WORDS.replace(s, " ").replace(WS, " ").trim()
    for (r in LEADS) {
        val m = r.find(s) ?: continue
        s = m.groupValues[1].trim()
        break
    }
    EITHER.find(s)?.let { m -> s = "${m.groupValues[1]} the ${m.groupValues[2]}" }
    s = s.replace(Regex("\\bcontrols\\b"), "buttons").replace(Regex("\\bthe the\\b"), "the").trim()
    if (s.isEmpty()) s = goal.trim().lowercase()
    return s.replaceFirstChar { it.uppercase() }
}

/**
 * Up to [max] chips: the person's own tasks first (their words, as typed), then the saved how-tos
 * (without blanks to fill), in plain words, with near-duplicates ("toggle X" and "enable X") once.
 */
fun suggestionChips(map: PanelMap, tasks: List<String>, max: Int = 4): List<Suggestion> {
    val seen = mutableSetOf<String>()
    val out = mutableListOf<Suggestion>()
    fun add(label: String, goal: String) {
        val key = label.lowercase().replace(Regex("[^\\p{L}\\p{N} ]"), "").replace(WS, " ").trim()
        if (key.isEmpty() || !seen.add(key) || out.size >= max) return
        out += Suggestion(label, goal)
    }
    for (t in tasks) add(t.trim().replaceFirstChar { it.uppercase() }, t.trim())
    for (r in map.recipes) if ('{' !in r.goal && '}' !in r.goal) add(chipLabel(r.goal), r.goal)
    return out
}

/** The goal to ask for words a person typed or tapped: a chip's own goal when they match one. */
fun goalFor(words: String, chips: List<Suggestion>): String =
    chips.firstOrNull { it.label.equals(words.trim(), ignoreCase = true) }?.goal ?: words

/**
 * The goal echoed back in the person's own words: a typed goal as "To set the fridge to 36
 * degrees" ([to] is the template with {goal}); a chip as its plain words ("Gentle drying").
 */
fun echoGoal(goal: String, shown: String, to: String): String {
    // A chip's plain words (always capitalised) stand alone; a typed goal that starts with a verb
    // reads "To …", also after a choice is added ("To dry my clothes, Easy-Care Extra Dry"); any
    // other goal is shown as typed, capitalised ("Highest fan speed"). As web's suggest.ts.
    if (shown != goal && shown.firstOrNull()?.isUpperCase() == true) return shown
    val g = shown.trim().trimEnd('.', '!', '?')
    val lower = if (g.length > 1 && g[1].isUpperCase()) g else g.replaceFirstChar { it.lowercase() }
    return if (startsWithVerb(lower)) to.replace("{goal}", lower) else lower.replaceFirstChar { it.uppercase() }
}

/**
 * A question's choice as the English first and the printed words smaller below: "kastdroog extra
 * (Easy-Care Extra Dry)" → ("Easy-Care Extra Dry", "kastdroog extra"). English-only: (choice, null).
 */
fun choiceParts(choice: String): Pair<String, String?> {
    val m = Regex("^(.+?)\\s*\\(([^()]+)\\)\\s*$").find(choice.trim()) ?: return choice.trim() to null
    val printed = m.groupValues[1].trim()
    val english = m.groupValues[2].trim()
    return if (english.equals(printed, ignoreCase = true)) printed to null else english to printed
}
