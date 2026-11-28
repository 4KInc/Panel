package com.heartlinmachado.panel.core

import kotlin.math.hypot

/*
 * Never substitute a control (port of missing.ts). A goal that names a function with its own
 * button is answered with that button or not at all: when nothing on the appliance is it, there is
 * no answer, never Power or Start as a stand-in. The person can then tap the button on the photo.
 *
 * The functions come from two places, joined, so learning can only add: the appliance's own usual
 * jobs (learned from its Scan) and a small built-in safety floor (the shipped app's list). "Missing"
 * needs both to find nothing; "safety floor" is logged when the floor changes the answer.
 */

private class FloorFunction(val name: String, val goal: Regex, val on: Regex)

private val FLOOR = listOf(
    FloorFunction("keep warm", Js.re("\\bkeep(?:\\s+\\w+)?\\s+warm\\b|\\bkeep-warm\\b|\\bwarming\\b"), Js.re("warm")),
    FloorFunction("defrost", Js.re("\\b(defrost|thaw)"), Js.re("defrost|thaw")),
    FloorFunction(
        "child lock",
        Js.re("\\b(child|kid)[\\s-]?lock|\\block\\s+the\\s+(buttons|keys|controls|panel)\\b"),
        Js.re("lock"),
    ),
    FloorFunction("popcorn", Js.re("\\bpopcorn\\b"), Js.re("popcorn")),
    FloorFunction("reheat", Js.re("\\breheat"), Js.re("reheat")),
    FloorFunction("steam", Js.re("\\bsteam"), Js.re("steam")),
    FloorFunction("grill", Js.re("\\b(grill|broil)"), Js.re("grill|broil")),
    FloorFunction("dehydrate", Js.re("\\bdehydrat"), Js.re("dehydrat")),
    FloorFunction("turbo", Js.re("\\bturbo\\b"), Js.re("turbo|boost")),
)

private fun texts(c: Control): List<String> = (
    listOf(c.label, c.meaning ?: "", c.printedText ?: "", c.icon ?: "", c.function, c.holdFunction ?: "") + c.options
    ).map { it.lowercase() }

private fun floorFunction(goal: String): FloorFunction? {
    val g = goal.lowercase()
    return FLOOR.firstOrNull { it.goal.containsMatchIn(g) }
}

data class LearnedFunction(val name: String, val controls: List<Control>)

/** The function a goal names: the floor's name when it names it, else the job; controls joined. */
data class NamedFunction(val name: String, val controls: List<Control>, val learned: LearnedFunction?)

fun namedFunction(map: PanelMap, goal: String): NamedFunction? {
    val job = usualJob(map, goal)
    val f = floorFunction(goal)
    if (job == null && f == null) return null
    val learned = job?.let { LearnedFunction(it, jobControls(map, it)) }
    val ids = LinkedHashSet<String>()
    learned?.controls?.forEach { ids.add(it.id) }
    if (f != null) {
        for (c in jobControls(map, f.name)) ids.add(c.id)
        for (c in map.controls) if (c.statusLight != true && texts(c).any { f.on.containsMatchIn(it) }) ids.add(c.id)
    }
    return NamedFunction(f?.name ?: job!!, map.controls.filter { it.id in ids }, learned)
}

/** "keep warm" when the goal names a function and nothing on this appliance is it; else null. */
fun missingFunction(map: PanelMap, goal: String): String? {
    val n = namedFunction(map, goal) ?: return null
    return if (n.controls.isEmpty()) n.name else null
}

/** What the learned words alone would say is missing (to count the floor's changes). */
fun missingByLearned(map: PanelMap, goal: String): String? {
    val l = namedFunction(map, goal)?.learned ?: return null
    return if (l.controls.isEmpty()) l.name else null
}

data class NoSubstitute(val steps: List<Step>, val missing: String?, val fired: List<String>)

private fun keepOwn(name: String, own: List<Control>, steps: List<Step>): NoSubstitute {
    if (own.isEmpty()) return NoSubstitute(emptyList(), name, listOf("no control for the named function"))
    if (steps.any { s -> own.any { it.id == s.controlId } }) return NoSubstitute(steps, null, emptyList())
    if (own.size == 1) {
        val only = own[0]
        return NoSubstitute(
            listOf(Step(only.id, if (only.pressMode == "hold") "hold" else "press")),
            null,
            listOf("named function: its own button, no substitute"),
        )
    }
    return NoSubstitute(steps, null, listOf("named function: two buttons, steps kept"))
}

private fun sameSteps(a: List<Step>, b: List<Step>) =
    a.size == b.size && a.indices.all { a[it].controlId == b[it].controlId && a[it].action == b[it].action }

/**
 * After the rules: the steps never stand in for a named function. Missing → no steps. Present but
 * not pressed → press that one button, when there is exactly one; with two or more, steps are kept.
 */
fun noSubstitute(map: PanelMap, goal: String, steps: List<Step>): NoSubstitute {
    val n = namedFunction(map, goal) ?: return NoSubstitute(steps, null, emptyList())
    val out = keepOwn(n.name, n.controls, steps)
    val alone = n.learned?.let { keepOwn(it.name, it.controls, steps) } ?: NoSubstitute(steps, null, emptyList())
    if (!sameSteps(out.steps, alone.steps) || (out.missing != null) != (alone.missing != null))
        return out.copy(fired = out.fired + "safety floor: no stand-in")
    return out
}

/** The one-time look at a tapped spot: only a crop of the photo is sent. */
fun spotPrompt(fn: String, appliance: String): String = listOf(
    MAP_PROMPT,
    "",
    "This photo is a close crop around one spot on a $appliance's buttons. The person thinks the button in the centre is the \"$fn\" button.",
    "Return exactly one control: the button in the centre of this crop, with what it really does (don't just repeat the guess). Same fields. If there is no button there, return an empty controls list.",
).joinToString("\n")

/**
 * The crop sent for a tapped spot (0–1 of the photo): a square about 30% of the photo's shorter
 * side, centred on the tap and kept inside the photo. Only this area is ever sent.
 */
fun spotCrop(x: Double, y: Double, width: Double, height: Double): Box {
    val side = 0.3 * minOf(width, height)
    val w = minOf(1.0, side / width)
    val h = minOf(1.0, side / height)
    fun clamp(v: Double, size: Double) = maxOf(0.0, minOf(1 - size, v - size / 2))
    return Box(clamp(x, w), clamp(y, h), w, h)
}

/**
 * Add the looked-at button (boxes relative to the crop) to the map, at its place in the whole
 * photo, confirmed. The person pointed at it as the [fn] button, so when the look describes it in
 * other words, [fn] becomes its meaning. Null when the look found no button.
 */
fun addSpotControl(map: PanelMap, look: PanelMap, crop: Box, fn: String? = null): Pair<PanelMap, Control>? {
    fun dist(c: Control) = hypot(c.box.x + c.box.w / 2 - 0.5, c.box.y + c.box.h / 2 - 0.5)
    val seen = look.controls.sortedBy(::dist).firstOrNull() ?: return null
    val ids = map.controls.map { it.id }.toSet()
    val base = seen.id.ifEmpty { "spot" }
    var id = base
    var n = 2
    while (id in ids) id = "${base}_${n++}"
    val box = Box(crop.x + seen.box.x * crop.w, crop.y + seen.box.y * crop.h, seen.box.w * crop.w, seen.box.h * crop.h)
    // A button already on the map at that spot (its centre inside the new box) is updated, never doubled.
    fun cx(c: Control) = c.box.x + c.box.w / 2
    fun cy(c: Control) = c.box.y + c.box.h / 2
    val there = map.controls
        .filter { it.statusLight != true && cx(it) >= box.x && cx(it) <= box.x + box.w && cy(it) >= box.y && cy(it) <= box.y + box.h }
        .minByOrNull { hypot(cx(it) - (box.x + box.w / 2), cy(it) - (box.y + box.h / 2)) }
    var control = there?.copy(confirmed = true, confidence = 1.0, mergedOrUncertain = false)
        ?: seen.copy(id = id, box = box, confirmed = true, confidence = 1.0, mergedOrUncertain = false)
    // The person's words for it become its meaning when the look said something else, and are
    // always one of its everyday names, so the goal finds it next time.
    val fw = contentWords(fn ?: "")
    if (fn != null && fw.isNotEmpty()) {
        val have = controlWords(control)
        val aliases = LinkedHashSet((control.aliases ?: emptyList()) + fn).toList()
        control = if (fw.all { it in have }) control.copy(aliases = aliases)
        else control.copy(meaning = fn, aliases = aliases, label = control.label.ifBlank { fn.replaceFirstChar { it.uppercase() } })
    }
    val controls = if (there != null) map.controls.map { if (it.id == there.id) control else it } else map.controls + control
    return map.copy(controls = controls) to control
}
