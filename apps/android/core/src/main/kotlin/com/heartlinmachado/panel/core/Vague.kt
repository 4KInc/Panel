package com.heartlinmachado.panel.core

/**
 * Ambiguous goals (2h), port of vague.ts: a goal that only says what kind of job ("wash my
 * clothes") on a panel with two or more programs gets one short question with the panel's own
 * programs as tap choices, before any model call.
 */
private val GENERIC = (
    "wash washing dry drying cook cooking heat heating run clean cleaning clothe clothes laundry " +
        "dish dishes load stuff thing something food cycle program programme meal usual regular " +
        "want need some again go"
    ).split(" ").map { it.replace(Regex("(ing|ed|es|s)$"), "") }.toSet()

const val VAGUE_LAUNDRY = "Which cycle?"
const val VAGUE_OTHER = "Which one?"
private const val MAX_CHOICES = 6
private val OFF = Regex("^(off|uit|aus)$", RegexOption.IGNORE_CASE)

private fun cycleButton(c: Control) =
    c.group == "cycle" && (c.kind == "button" || c.kind == "dial_position") && c.options.isEmpty() && c.statusLight != true

fun cycleChoices(map: PanelMap): List<String> {
    val dial = map.controls.find { c -> c.kind == "dial" && c.options.count { !OFF.matches(it) } >= 2 }
    if (dial != null) return dial.options.filter { !OFF.matches(it) }.map { shownOption(dial, it) }.take(MAX_CHOICES)
    return map.controls.filter(::cycleButton).map { it.label }.take(MAX_CHOICES)
}

fun vagueQuestion(map: PanelMap, goal: String): AskQuestion? {
    if (Regex("\\d").containsMatchIn(goal)) return null
    val words = contentWords(goal)
    if (words.isEmpty() || !words.all { it in GENERIC }) return null
    val choices = cycleChoices(map)
    if (choices.size < 2) return null
    val laundry = Regex("wash|dry|dish|laundry", RegexOption.IGNORE_CASE).containsMatchIn(map.appliance)
    return AskQuestion(if (laundry) VAGUE_LAUNDRY else VAGUE_OTHER, choices = choices, refine = true)
}

fun refinedGoal(goal: String, choice: String) = "${goal.trim()}, $choice"
