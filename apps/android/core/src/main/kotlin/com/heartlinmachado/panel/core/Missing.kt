package com.heartlinmachado.panel.core

import kotlin.math.hypot

/*
 * Never substitute a control (port of missing.ts). A goal that names one of this appliance's usual
 * jobs (written by the Scan per appliance) is answered with that job's own button or not at all:
 * when no control's names, job or options cover it, there is no answer, never Power or Start as a
 * stand-in. The person can then tap the button on the photo. No fixed list: maps without usual jobs
 * skip this.
 */

/** The usual job the goal names when nothing on this appliance is it ("keep warm"); else null. */
fun missingFunction(map: PanelMap, goal: String): String? {
    val job = usualJob(map, goal) ?: return null
    return if (jobControls(map, job).isEmpty()) job else null
}

data class NoSubstitute(val steps: List<Step>, val missing: String?, val fired: List<String>)

/**
 * After the rules: the steps never stand in for a named usual job. Missing → no steps. Present but
 * not pressed → press that one button, when there is exactly one; with two or more, steps are kept.
 */
fun noSubstitute(map: PanelMap, goal: String, steps: List<Step>): NoSubstitute {
    val job = usualJob(map, goal) ?: return NoSubstitute(steps, null, emptyList())
    val own = jobControls(map, job)
    if (own.isEmpty()) return NoSubstitute(emptyList(), job, listOf("no control for the named function"))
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
