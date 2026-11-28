package com.heartlinmachado.panel.core

/**
 * Arrow pairs (▲/▼) that each set one thing on a panel with several (Freezer ▲/▼ and
 * Refrigerator ▲/▼ under "Temperature"), port of steppers.ts: named after what they set, a stated
 * value or "colder"/"warmer" on the named one answered in code, and never "can't" when the goal
 * names a target.
 */
private fun isArrow(c: Control) = c.kind == "arrow_up" || c.kind == "arrow_down"

private val MOVE = (
    "up down arrow arrows increase increases decrease decreases raise raises lower lowers higher " +
        "plus minus temp temperature temperatures setting settings set sets adjust adjusts level " +
        "button key icon triangle pointing control"
    ).split(" ").toSet()

private fun key(w: String) = w.removeSuffix("s")
private val SYMBOLS = Regex("[\\[\\]▲▼↑↓+−]")
private val SPLIT = Regex("[^\\p{L}\\p{N}]+")

/** What the arrow sets ("Freezer"), from its meaning, label or function; null if it doesn't say. */
fun stepperTarget(c: Control): String? {
    if (!isArrow(c)) return null
    for (s in listOf(c.meaning, c.label, c.function)) {
        val words = (s ?: "").replace(SYMBOLS, " ").split(SPLIT)
            .filter { it.isNotEmpty() && it.lowercase() !in MOVE && contentWords(it).isNotEmpty() }
        if (words.isNotEmpty()) {
            val t = words.joinToString(" ")
            return t.substring(0, 1).uppercase() + t.substring(1)
        }
    }
    return null
}

private fun targetKeys(t: String) = contentWords(t).map(::key)

data class Stepper(val target: String, val up: Control? = null, val down: Control? = null)

/** The panel's arrow pairs that name what they set, one per target (in group). */
fun steppers(map: PanelMap): List<Stepper> {
    val byKey = LinkedHashMap<String, Stepper>()
    for (c in map.controls.filter(::isArrow)) {
        val t = stepperTarget(c) ?: continue
        val k = "${c.group}|${targetKeys(t).joinToString(" ")}"
        val s = byKey[k] ?: Stepper(t)
        byKey[k] = if (c.kind == "arrow_up") s.copy(up = s.up ?: c) else s.copy(down = s.down ?: c)
    }
    return byKey.values.toList()
}

/** The words a person might use for one pair: the Scan's target and everyday words for each arrow. */
private fun pairWords(s: Stepper): Set<String> =
    listOfNotNull(s.up, s.down).flatMap { c -> listOf(c.target ?: "") + (c.aliases ?: emptyList()) }
        .flatMap { t -> contentWords(t).map(::key) }
        .filter { it !in MOVE && !isDirectionWord(it) }
        .toCollection(LinkedHashSet())

/**
 * The safety floor: the shipped app's lookup, the pair whose target every word of the goal names,
 * with its one built-in plain word ("fridge" is the refrigerator). Used only when the learned words
 * find no pair.
 */
private val FLOOR_SAME = mapOf("fridge" to "refrigerator", "fridges" to "refrigerator")
private fun floorKey(w: String) = FLOOR_SAME[w] ?: w.removeSuffix("s")

private fun floorStepper(all: List<Stepper>, goal: String): Stepper? {
    val g = contentWords(goal).map(::floorKey).toSet()
    val hit = all.filter { s -> contentWords(s.target).map(::floorKey).all { it in g } }
    return if (hit.size == 1) hit[0] else null
}

data class StepperMatch(val stepper: Stepper, val floor: Boolean)

/** The one pair whose target the goal names, and whether the safety floor found it; null if none or two. */
fun stepperMatch(map: PanelMap, goal: String): StepperMatch? {
    val g = contentWords(goal).map(::key).toSet()
    val all = steppers(map)
    var hit = all.filter { s -> targetKeys(s.target).all { it in g } }
    if (hit.size != 1) {
        // The Scan's words for each pair, less the words every pair shares ("temperature", "colder").
        val words = all.map(::pairWords)
        fun shared(w: String) = words.all { w in it }
        hit = all.filterIndexed { i, _ -> words[i].any { it in g && !shared(it) } }
    }
    if (hit.size == 1) return StepperMatch(hit[0], false)
    return floorStepper(all, goal)?.let { StepperMatch(it, true) }
}

/** The one pair whose target the goal names ("the fridge" → Refrigerator); null if none or two. */
fun stepperFor(map: PanelMap, goal: String): Stepper? = stepperMatch(map, goal)?.stepper

private val ONLY_SYMBOLS = Regex("^[\\s▲▼↑↓+−-]*$")

/** "Freezer ▲": arrows named after what they set, where it tells pairs apart (2+). */
fun namedArrows(map: PanelMap): PanelMap {
    if (steppers(map).size < 2) return map
    return map.copy(controls = map.controls.map { c ->
        val t = stepperTarget(c)
        val printed = c.printedText
        if (t == null || (!printed.isNullOrEmpty() && !c.isIconOnly && !ONLY_SYMBOLS.matches(printed))) c
        else c.copy(label = "$t ${if (c.kind == "arrow_up") "▲" else "▼"}", icon = null)
    })
}


/** Steps for a goal on a named temperature arrow pair: a stated number or a direction. */
fun stepperAnswer(map: PanelMap, goal: String): List<Step>? {
    val s = stepperFor(map, goal) ?: return null
    val first = s.up ?: s.down ?: return null
    if (first.group != "temperature") return null
    val n = numberTarget(goal)
    if (n != null) {
        val until = "${Js.num(n)}${unitFor(map, first)}"
        // The display's value says which way, but only when it shows one thing (one pair).
        val cur = if (steppers(map).size == 1) displayValue(map) else null
        if (cur != null && cur != n) {
            val one = (if (n > cur) s.up else s.down) ?: first
            return listOf(Step(one.id, "press_until", until = until))
        }
        return listOf(Step(first.id, "press_until", until = until, altId = if (s.up != null && s.down != null) s.down.id else null))
    }
    val down = DOWN_WORDS.containsMatchIn(goal)
    val up = UP_WORDS.containsMatchIn(goal)
    if (down == up) return null
    val c = (if (down) s.down else s.up) ?: return null
    return listOf(Step(c.id, "press"))
}
