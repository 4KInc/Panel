package com.heartlinmachado.panel.core

/**
 * Ambiguous goals (2h), port of vague.ts: a goal that only says what kind of job ("wash my
 * clothes") on a panel with two or more programs gets one short question with the panel's own
 * programs as tap choices, before any model call.
 */
/** "Which cycle?": the appliance's own word for its main choices, from the Scan. */
fun vagueText(map: PanelMap): String = if (!map.programWord.isNullOrEmpty()) "Which ${map.programWord}?" else VAGUE_OTHER
const val VAGUE_OTHER = "Which one?"
private const val MAX_CHOICES = 6

/** Positions that mean off (the Scan marks them, in any language). */
private fun isOff(c: Control, o: String) = (c.offOptions ?: emptyList()).any { it.lowercase() == o.lowercase() }

private fun cycleButton(c: Control) =
    c.group == "cycle" && (c.kind == "button" || c.kind == "dial_position") && c.options.isEmpty() && c.statusLight != true

fun cycleChoices(map: PanelMap): List<String> {
    val dials = map.controls.filter { c -> c.kind == "dial" && c.options.count { !isOff(c, it) } >= 2 }
    // The Scan's program selector first, else the first dial with two or more positions.
    val dial = dials.firstOrNull { it.roles?.contains("programSelector") == true } ?: dials.firstOrNull()
    if (dial != null) return dial.options.filter { !isOff(dial, it) }.map { shownOption(dial, it) }.take(MAX_CHOICES)
    return map.controls.filter(::cycleButton).map { it.label }.take(MAX_CHOICES)
}

/**
 * One question for a goal that only says what kind of job, in this appliance's own words: every
 * word of the goal is in the Scan's generic requests, the appliance's name or its program word.
 */
fun vagueQuestion(map: PanelMap, goal: String): AskQuestion? {
    if (Regex("\\d").containsMatchIn(goal) || map.genericGoals.isNullOrEmpty()) return null
    val generic = (map.genericGoals + map.appliance + (map.programWord ?: "")).flatMap { contentWords(it) }.toSet()
    val words = contentWords(goal)
    if (words.isEmpty() || !words.all { it in generic }) return null
    val choices = cycleChoices(map)
    if (choices.size < 2) return null
    // A goal that names one of the choices is not vague.
    if (choices.any { goalMentions(goal, it) }) return null
    return AskQuestion(vagueText(map), choices = choices, refine = true)
}

fun refinedGoal(goal: String, choice: String) = "${goal.trim()}, $choice"
