package com.heartlinmachado.panel.core

import kotlin.math.hypot

/*
 * Never substitute a control (port of missing.ts). A goal that names one of this appliance's usual
 * jobs (written by the Scan per appliance) is answered with that job's own button or not at all:
 * when no control's names, job or options cover it, there is no answer, never Power or Start as a
 * stand-in. The person can then tap the button on the photo.
 *
 * Hybrid: the appliance's own usual jobs decide first. When none of them is named, a small built-in
 * backstop of functions many appliances give their own button (keep warm, defrost, child lock…)
 * still applies, so a Scan that leaves one out (or wrote no semantics) never lets Start stand in.
 */

private class Backstop(val name: String, val goal: Regex, val on: Regex)

/** The backstop: functions many appliances give their own button. Used only after the usual jobs. */
private val BACKSTOP = listOf(
    Backstop("keep warm", Regex("""\bkeep(?:\s+\w+)?\s+warm\b|\bkeep-warm\b|\bwarming\b"""), Regex("warm")),
    Backstop("defrost", Regex("""\b(defrost|thaw)"""), Regex("defrost|thaw")),
    Backstop(
        "child lock",
        Regex("""\b(child|kid)[\s-]?lock|\block\s+the\s+(buttons|keys|controls|panel)\b"""),
        Regex("lock"),
    ),
    Backstop("popcorn", Regex("""\bpopcorn\b"""), Regex("popcorn")),
    Backstop("reheat", Regex("""\breheat"""), Regex("reheat")),
    Backstop("steam", Regex("""\bsteam"""), Regex("steam")),
    Backstop("grill", Regex("""\b(grill|broil)"""), Regex("grill|broil")),
    Backstop("dehydrate", Regex("""\bdehydrat"""), Regex("dehydrat")),
    Backstop("turbo", Regex("""\bturbo\b"""), Regex("turbo|boost")),
)

private fun texts(c: Control): List<String> =
    (listOf(c.label, c.meaning ?: "", c.printedText ?: "", c.icon ?: "", c.function, c.holdFunction ?: "") + c.options)
        .map { it.lowercase() }

data class NamedJob(val name: String, val controls: List<Control>, val backstop: Boolean)

/**
 * The function the goal names and the controls that are it: the appliance's own usual job first;
 * else the backstop, where a control is it by the backstop's words or by the job's words.
 */
fun namedJob(map: PanelMap, goal: String): NamedJob? {
    val job = usualJob(map, goal)
    if (job != null) return NamedJob(job, jobControls(map, job), false)
    val g = goal.lowercase()
    val f = BACKSTOP.firstOrNull { it.goal.containsMatchIn(g) } ?: return null
    val byWords = jobControls(map, f.name).map { it.id }.toSet()
    val controls = map.controls.filter { c ->
        c.statusLight != true && (c.id in byWords || texts(c).any { f.on.containsMatchIn(it) })
    }
    return NamedJob(f.name, controls, true)
}

/** The function the goal names when nothing on this appliance is it ("keep warm"); else null. */
fun missingFunction(map: PanelMap, goal: String): String? {
    val job = namedJob(map, goal) ?: return null
    return if (job.controls.isEmpty()) job.name else null
}

data class NoSubstitute(val steps: List<Step>, val missing: String?, val fired: List<String>)

/**
 * After the rules: the steps never stand in for a named usual job. Missing → no steps. Present but
 * not pressed → press that one button, when there is exactly one; with two or more, steps are kept.
 */
fun noSubstitute(map: PanelMap, goal: String, steps: List<Step>): NoSubstitute {
    val job = namedJob(map, goal) ?: return NoSubstitute(steps, null, emptyList())
    val own = job.controls
    val via = if (job.backstop) " (backstop)" else ""
    if (own.isEmpty()) return NoSubstitute(emptyList(), job.name, listOf("no control for the named function$via"))
    if (steps.any { s -> own.any { it.id == s.controlId } }) return NoSubstitute(steps, null, emptyList())
    if (own.size == 1) {
        val only = own[0]
        return NoSubstitute(
            listOf(Step(only.id, if (only.pressMode == "hold") "hold" else "press")),
            null,
            listOf("named function: its own button, no substitute$via"),
        )
    }
    return NoSubstitute(steps, null, listOf("named function: two buttons, steps kept$via"))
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
