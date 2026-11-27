// Port of packages/panel-core/src/rules.ts: deterministic answer rules R0–R8 over every answer.
// General: no appliance-specific logic.
package com.heartlinmachado.panel.core

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** Remote Config `code_checks`: each rule can be switched off. R0 (unknown ids) is always on. */
val RULE_IDS = listOf("R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8")

/** Rule id → false when switched off (missing = on). */
typealias RuleToggles = Map<String, Boolean>

/** Read the Remote Config JSON ({"R1_powerFirst": true, …}); unknown or bad values keep a rule on. */
fun parseRuleToggles(json: String): RuleToggles {
    val out = LinkedHashMap<String, Boolean>()
    try {
        val o = parseJson(json) as? JsonObject ?: return out
        for ((k, v) in o) {
            val id = RULE_IDS.find { k == it || k.startsWith("${it}_") }
            if (id != null && v is JsonPrimitive && !v.isString && v.content == "false") out[id] = false
        }
    } catch (e: Exception) {
        // keep every rule on
    }
    return out
}

data class RulesResult(
    val steps: List<Step>,
    val fired: List<String>,
    /** One short question per step the rules dropped instead of guessing. Null when none. */
    val questions: List<AskQuestion>? = null,
)

fun RulesResult.toJson(): JsonObject =
    jo("steps" to steps.map { it.toJson() }, "fired" to fired, "questions" to opt(questions?.map { it.toJson() }))

private val TOGGLES_FN = Js.re("^toggles?\\b", ignoreCase = true)

/** A setting button: steps through printed choices or picks a mode. Not a cycle. */
private fun isSetting(x: Control): Boolean =
    x.group !in listOf("cycle", "start", "cancel", "power", "keypad") &&
        ((x.kind == "button" && x.options.isNotEmpty()) ||
            isStepper(x) ||
            x.group == "mode" ||
            (x.kind == "button" && TOGGLES_FN.containsMatchIn(x.function)) ||
            (x.kind == "button" && x.group in listOf("option", "mode", "temperature")))

private fun plainSetting(x: Control) = x.kind == "button" && x.options.isEmpty()

/** Plain fabric words → the dial position made for them, when exactly one position fits. */
private val FABRIC: List<Pair<Regex, Regex>> = listOf(
    Js.re("\\b(towels?|sheets?|bedding|jeans|denim|cottons?|heavy)\\b", true) to Js.re("cotton|heavy|towel|bulky", true),
    Js.re("\\b(delicates?|lingerie|silks?|wool(?:ens|lens)?|gentle)\\b", true) to Js.re("delicate|gentle|hand ?wash|wool", true),
    Js.re("\\b(everyday|mixed|normal)\\b", true) to Js.re("normal|mixed", true),
)

private fun fabricOption(x: Control, goal: String): String? {
    for ((said, fits) in FABRIC) {
        if (!said.containsMatchIn(goal)) continue
        val hits = x.options.filter { fits.containsMatchIn(it) }
        if (hits.size == 1) return hits[0]
    }
    return null
}

/** The question for a dial left without a position, with its printed positions as tap choices. */
private val GOAL_MINUTES = Js.re("(\\d+)\\s*(?:-\\s*)?(?:minutes?|mins?|'|′)", true)
private val TIMED = Js.re("'|′|\\bmin", true)

/**
 * A time the goal states picks the one position printed with that time ("the 15 minute wash" →
 * "Super 15/30 min", printed "Extra snel 15'/30'"). Matched on the English or the printed position.
 */
private fun timeOption(x: Control, goal: String): String? {
    val n = GOAL_MINUTES.find(goal)?.groupValues?.get(1) ?: return null
    val num = Js.re("(^|[^\\d])$n(?!\\d)")
    val hits = x.options.filterIndexed { i, o ->
        listOf(o, x.printedOptions?.getOrNull(i) ?: "").any { num.containsMatchIn(it) && TIMED.containsMatchIn(it) }
    }
    return if (hits.size == 1) hits[0] else null
}

private fun dialQuestion(x: Control): AskQuestion = AskQuestion(
    text = if (x.group == "cycle") "Which cycle should the dial be on?" else "Which setting should ${printedName(x.label)} be turned to?",
    controlId = x.id,
    choices = if (x.options.isNotEmpty()) x.options.toList() else null,
)

/** Where a cycle dial step goes: right after Power, or first when Power isn't pressed. */
fun dialSpot(map: PanelMap, steps: List<Step>): Int = steps.indexOfFirst { byId(map, it.controlId)?.group == "power" } + 1

private val ADD_PHRASE = Js.re("\\b(?:add|plus|\\+)\\s*\\d+\\s*(?:s|sec|secs|seconds?|m|min|mins|minutes?)\\b", true)

/** One dial position picked out by its first word, when no other position starts with it. */
private fun partialOption(map: PanelMap, x: Control, text: String): String? {
    val t = contentWords(text)
    val verb = contentWords(map.appliance).toList()
    fun head(o: String) = contentWords(o).firstOrNull()
    val hits = x.options.filter { o ->
        val h = head(o)
        h != null && h in t && x.options.count { head(it) == h } == 1 && !verb.any { it != h && it.startsWith(h) }
    }
    return if (hits.size == 1) hits[0] else null
}

/** The appliance's own verb in the goal: "dry …" on a dryer, "wash …" on a washer. */
private fun usesApplianceVerb(map: PanelMap, goal: String): Boolean {
    val verb = contentWords(map.appliance).toList()
    // "dry" on a dryer; "wash" inside "dishwasher" (4 letters or more inside a word).
    return contentWords(goal).any { w ->
        w.length >= 3 && verb.any { it != w && (it.startsWith(w) || (w.length >= 4 && it.contains(w))) }
    }
}

/**
 * Programme before options: between Power and Start, the steps that pick the programme (a cycle
 * button or dial) come first, then the options and settings in the answer's order.
 */
private fun programmeFirst(steps: List<Step>, c: (Step) -> Control): List<Step> {
    // A number pad's digits belong to the key before them ("Power Level, 5"): leave those as they are.
    if (steps.any { it.action == "enter" || c(it).kind == "keypad_digit" }) return steps
    fun fixed(s: Step) = c(s).group in listOf("power", "start")
    val lead = steps.indexOfFirst { !fixed(it) }
    if (lead == -1) return steps
    val end = steps.withIndex().indexOfFirst { (i, s) -> i >= lead && c(s).group == "start" }
    val stop = if (end == -1) steps.size else end
    val mid = steps.subList(lead, stop)
    val sorted = mid.filter { c(it).group == "cycle" } + mid.filter { c(it).group != "cycle" }
    return steps.subList(0, lead) + sorted + steps.subList(stop, steps.size)
}

// A clock-style time ("1:30", "0:45") is a time too: "heat for 1:30" keeps Cook Time.
private val TIME_WORDS = Js.re("\\b(\\d+\\s*(mins?|secs?|hours?|hrs?)|\\d{1,2}:\\d{2}|minutes?|seconds?|hours?|timer|delay|time)\\b", true)
private val TEMP_WORDS = Js.re("\\b(degrees?|temp(?:erature)?)\\b|°", true)
private val DEG_C = Js.re("°\\s*C\\b|℃", true)
private val DEG_ANY = Js.re("°|℃|℉")
private val DEG_F = Js.re("°\\s*F\\b|℉", true)

/** The panel's temperature unit: the display's, else printed on the display or control, else "°". */
fun unitFor(map: PanelMap, c: Control): String {
    val u = map.display?.unit?.let(Js::trim)
    if (!u.isNullOrEmpty() && (u.contains("°") || u.contains("℃") || u.contains("℉")))
        return u.replace("℃", "°C").replace("℉", "°F")
    val printed = "${map.display?.text ?: ""} ${c.printedText ?: ""} ${c.label}"
    if (DEG_C.containsMatchIn(printed)) return "°C"
    if (DEG_F.containsMatchIn(printed)) return "°F"
    return "°"
}

/** A value the goal states, and how the panel's display would show it. */
private class Stated(val kind: String, val num: String, val text: (PanelMap, Control) -> String)

private val AMOUNT =
    Js.re("(\\d+(?:[.,]\\d+)?)\\s*(kg|kilos?|kilograms?|g|grams?|ml|millilit(?:re|er)s?|l|lit(?:re|er)s?)\\b", true)
private val AMOUNT_UNIT = listOf("^k" to "kg", "^g" to "g", "^m" to "ml", "^l" to "l")
private fun isArrow(x: Control) = x.kind == "arrow_up" || x.kind == "arrow_down"
private fun pad2(n: Int) = n.toString().padStart(2, '0')

/** Temperatures, times and amounts the goal states, each as the display would show it. */
private fun statedValues(goal: String): List<Stated> {
    val out = ArrayList<Stated>()
    val g = goal.lowercase()
    val temp = numberTarget(goal)
    if (temp != null && TEMP_WORDS.containsMatchIn(goal))
        out.add(Stated("temperature", Js.num(temp)) { m, c -> "${Js.num(temp)}${unitFor(m, c)}" })
    AMOUNT.find(g)?.let { a ->
        val n = a.groupValues[1]
        val u = a.groupValues[2]
        val unit = AMOUNT_UNIT.firstOrNull { Js.re(it.first, true).containsMatchIn(u) }?.second ?: u
        out.add(Stated("amount", n.replace(Regex("[.,].*"), "")) { _, _ -> "$n $unit" })
    }
    val colon = Js.re("\\b(\\d{1,2}):(\\d{2})\\b").find(g)
    val h = Js.re("(\\d+)\\s*(?:hours?|hrs?)\\b").find(g)
    val m = Js.re("(\\d+)\\s*(?:-\\s*)?(?:minutes?|mins?)\\b").find(g)
    val s = Js.re("(\\d+)\\s*(?:-\\s*)?(?:seconds?|secs?)\\b").find(g)
    val mi = m?.groupValues?.get(1)?.toInt()
    val se = s?.groupValues?.get(1)?.toInt()
    val time: Pair<String, String>? = when {
        colon != null -> "${colon.groupValues[1].toInt()}:${colon.groupValues[2]}" to colon.groupValues[1].toInt().toString()
        h != null -> "${h.groupValues[1].toInt()}:${pad2(mi ?: 0)} h" to h.groupValues[1].toInt().toString()
        mi != null || se != null -> "${mi ?: 0}:${pad2(se ?: 0)}" to (mi ?: se).toString()
        else -> null
    }
    if (time != null) out.add(Stated("time", time.second) { _, _ -> time.first })
    return out
}

private val AMOUNT_WORDS = Js.re("\\b(weight|amount|quantity)\\b", true)

/** The controls made for a kind of value: its group, or (amounts) a weight or amount control. */
private fun forKind(x: Control, kind: String): Boolean {
    if (x.statusLight == true || x.kind == "keypad_digit" || x.kind == "dial_position") return false
    if (kind == "amount") return AMOUNT_WORDS.containsMatchIn("${x.label} ${x.meaning ?: ""}")
    return x.group == kind
}

private class Plan(val fn: String?, val set: Step, val ids: List<String>)

/** Which control sets the value, and how. Null when no single control is clearly made for it. */
private fun valuePlan(map: PanelMap, goal: String, v: Stated, steps: List<Step>, c: (Step) -> Control): Plan? {
    // A number pad enters times and amounts itself (the keypad rules); arrows set temperatures.
    if (v.kind != "temperature" && map.controls.any { it.kind == "keypad_digit" }) return null
    val mine = map.controls.filter { forKind(it, v.kind) }
    val rings = map.controls.filter {
        it.kind == "dial" && it.options.isEmpty() && it.statusLight != true &&
            it.group in listOf("navigation", "other", "mode")
    }
    fun until(x: Control) = Step(x.id, "press_until", until = v.text(map, x))
    // 1. A dial for this value with no printed settings: turn it.
    val dials = mine.filter { it.kind == "dial" && it.options.isEmpty() }
    if (dials.size == 1) return Plan(null, until(dials[0]), listOf(dials[0].id))
    // Nothing on the panel is made for a temperature, but its display shows one (°C/°F) and it has one
    // plain dial (a thermostat whose dial the Scan called a selection dial): that dial sets it.
    if (v.kind == "temperature" && mine.isEmpty() && DEG_ANY.containsMatchIn(map.display?.unit ?: "") && rings.size == 1)
        return Plan(null, until(rings[0]), listOf(rings[0].id))
    // 2. Up/down arrows for it (a stepper), when the display rule didn't already set them.
    val up = mine.firstOrNull { it.kind == "arrow_up" }
    if (up != null) {
        if (v.kind == "temperature") return null
        if (steps.any { c(it).group == up.group && isArrow(c(it)) && it.action == "press_until" }) return null
        return Plan(null, until(up), mine.filter(::isArrow).map { it.id })
    }
    // 3. A button for it: the only one, else the one the goal names.
    val buttons = mine.filter {
        it.kind == "button" && it.options.isEmpty() && !blankButton(it) && it.pressMode != "hold"
    }
    val named = buttons.filter { goalMentions(goal, it.meaning ?: "") || goalMentions(goal, printedName(it.label)) }
    val fn = if (buttons.size == 1) buttons[0] else if (named.size == 1) named[0] else return null
    // With one plain ring or dial on the panel (no printed settings), the button picks the job and the
    // ring sets the value; otherwise the button itself steps until the display shows it.
    if (rings.size == 1) return Plan(fn.id, until(rings[0]), listOf(fn.id, rings[0].id))
    // A time or amount on a button alone is R7's ("press until the time shows", in the goal's words).
    if (v.kind != "temperature") return null
    return Plan(null, until(fn), listOf(fn.id))
}

/** Put the plan into the steps: replace the control's step, else go before Start. */
private fun applyPlan(steps: List<Step>, plan: Plan, c: (Step) -> Control): List<Step> {
    val setId = plan.set.controlId
    fun startAt(xs: List<Step>): Int {
        val i = xs.indexOfFirst { c(it).group == "start" }
        return if (i >= 0) i else xs.size
    }
    fun sameGroup(s: Step): Boolean {
        val a = c(s)
        val b = c(plan.set)
        return isArrow(a) && isArrow(b) && a.group == b.group
    }
    var out = steps.filter { it.controlId != setId && !sameGroup(it) }
    if (plan.fn != null) {
        var fi = out.indexOfFirst { it.controlId == plan.fn }
        if (fi < 0) {
            val k = startAt(out)
            out = out.subList(0, k) + Step(plan.fn, "press") + out.subList(k, out.size)
            fi = k
        } else if (out[fi].action != "press") {
            out = out.mapIndexed { i, s -> if (i == fi) Step(plan.fn, "press") else s }
        }
        return out.subList(0, fi + 1) + plan.set + out.subList(fi + 1, out.size)
    }
    val at = steps.indexOfFirst { it.controlId == setId || sameGroup(it) }
    if (at >= 0) {
        val k = steps.subList(0, at).count { it.controlId != setId && !sameGroup(it) }
        return out.subList(0, k) + plan.set + out.subList(k, out.size)
    }
    val k = startAt(out)
    return out.subList(0, k) + plan.set + out.subList(k, out.size)
}

private val RUN_WORDS = Js.re("\\b(run|start|begin|go)\\b", true)
private val CANCEL_WORDS = Js.re("\\b(reset|cancel|clear|stop|off|turn off)\\b", true)
private val ARROWS = listOf("arrow_up", "arrow_down")

/**
 * Deterministic checks, in order: R0 unknown ids / status lights / kinds; R1 power first; R2 no
 * unasked timed/cancel/setting controls; R3 unasked cycle choices; R4 options → "press until",
 * dial positions; R5 hold vs press; R6 numeric targets; R7 toggles once, repeats, counts; R8 Start
 * last and the cycle dial.
 */
fun applyRules(map: PanelMap, goal: String, input: List<Step>, toggles: RuleToggles = emptyMap()): RulesResult {
    fun on(r: String) = toggles[r] != false
    val fired = ArrayList<String>()
    fun fire(r: String) {
        if (r !in fired) fired.add(r)
    }
    fun c(s: Step): Control = byId(map, s.controlId)!!
    var steps: List<Step> = input.filter { byId(map, it.controlId) != null }
    fun usedIds(): Set<String> = steps.map { it.controlId }.toSet()
    if (steps.size < input.size) fire("R0 unknown ids dropped")
    // R0 status lights are never pressed.
    val lit = steps.size
    steps = steps.filter { c(it).statusLight != true }
    if (steps.size < lit) fire("R0 status light dropped")

    // R0 kinds: "turn" only on dials; a slider slides; anything else is pressed.
    steps = steps.map { s ->
        val x = c(s)
        val isDial = x.kind == "dial" || x.kind == "dial_position"
        if (s.action == "turn_to" && !isDial) {
            fire("R0 turn only on dials")
            return@map if (x.kind == "slider") Step(s.controlId, "slide", until = s.until?.ifEmpty { null })
            else Step(s.controlId, "press")
        }
        if (s.action == "slide" && x.kind != "slider") {
            fire("R0 slide only on sliders")
            return@map if (isDial) Step(s.controlId, "turn_to", until = s.until?.ifEmpty { null })
            else Step(s.controlId, "press")
        }
        s
    }

    // R1 power first: when most multi-step recipes start with the power control.
    val power = map.controls.find { it.group == "power" && it.kind != "dial_position" }
    if (on("R1") && power != null && steps.size > 1) {
        val multi = map.recipes.filter { it.steps.size > 1 }
        val startsWith = multi.count { it.steps.firstOrNull()?.controlId == power.id }
        if (multi.isNotEmpty() && startsWith.toDouble() / multi.size >= 0.8 && steps.firstOrNull()?.controlId != power.id) {
            steps = listOf(Step(power.id, "press")) + steps.filter { it.controlId != power.id }
            fire("R1 power first")
        }
    }

    // R2 unasked timed / cancel controls.
    val before2 = steps.size
    var droppedSetting = false
    steps = steps.filter { s ->
        if (!on("R2")) return@filter true
        val x = c(s)
        val after = droppedSetting
        droppedSetting = false
        if (after && s.action == "enter") return@filter false
        if (!x.holdFunction.isNullOrEmpty() && !holdOnly(x) && goalWantsHold(goal, x)) return@filter true
        // A button the person couldn't explain, or a blank one (a guess): only when the goal names it.
        if (x.holdUnknown == true || blankButton(x)) {
            return@filter goalMentions(goal, printedName(x.label)) || goalMentions(goal, x.function)
        }
        if (x.group == "time" && !TIME_WORDS.containsMatchIn(goal) &&
            !goalMentions(goal, printedName(x.label)) && !goalMentions(goal, x.function)
        ) return@filter false
        if (x.group == "cancel" && !CANCEL_WORDS.containsMatchIn(goal)) return@filter false
        if (isSetting(x) &&
            !(s.required == true && x.confirmed == true) &&
            !goalMentions(goal, printedName(x.label)) &&
            !(plainSetting(x) && goalOverlaps(goal, printedName(x.label))) &&
            !x.options.any { optionNamed(map, goal, x, it, usedIds()) }
        ) {
            droppedSetting = true
            return@filter false
        }
        true
    }
    if (steps.size < before2) fire("R2 unasked timed/cancel/setting/unknown dropped")

    // R3 cycle choices the goal didn't name (keep the named ones; if none named, keep the first).
    fun isCycle(x: Control) = x.group == "cycle" && (x.kind == "button" || x.kind == "dial_position") && x.options.isEmpty()
    val cycleSteps = steps.filter { isCycle(c(it)) }
    if (on("R3") && cycleSteps.isNotEmpty()) {
        val named = cycleSteps.filter { goalMentions(goal, c(it).label) }
        val keep = (named.ifEmpty { cycleSteps.take(1) }).map { it.controlId }.toSet()
        val before3 = steps.size
        steps = steps.filter { !isCycle(c(it)) || it.controlId in keep }
        if (steps.size < before3) fire("R3 unasked cycle choices dropped")
    }

    // R4 options buttons → "press until <option> is lit"; dials with printed positions → "turn to".
    val questions = ArrayList<AskQuestion>()
    fun mostSpecific(x: Control): String? =
        x.options.filter { optionNamed(map, goal, x, it, usedIds()) }.sortedWith { a, b -> b.length - a.length }.firstOrNull()
    steps = steps.flatMap { s ->
        val x = c(s)
        if (on("R4") && x.kind == "dial" && s.action == "turn_to") {
            val valid = x.options.find { it.lowercase() == (s.until ?: "").lowercase() }
                ?: if (!s.until.isNullOrEmpty()) partialOption(map, x, s.until) else null
            if (valid != null) return@flatMap listOf(s.copy(until = valid))
            // The most specific named option wins ("More Dry" over "Dry").
            val picked = mostSpecific(x) ?: partialOption(map, x, goal) ?: fabricOption(x, goal) ?: timeOption(x, goal)
            if (!picked.isNullOrEmpty()) {
                fire("R4 dial position from the goal")
                return@flatMap listOf(s.copy(until = picked))
            }
            fire("R4 dial with no position: ask")
            if (questions.none { it.controlId == x.id }) questions.add(dialQuestion(x))
            return@flatMap emptyList()
        }
        listOf(s)
    }
    steps = steps.map { s ->
        val x = c(s)
        // A hold the goal doesn't ask for becomes a press (R5), so it gets the option too.
        if (!on("R4") || x.options.isEmpty()) return@map s
        if (s.action == "hold" && goalWantsHold(goal, x)) return@map s
        if (x.kind != "button" && x.kind != "dial" && x.kind != "slider") return@map s
        val opt = mostSpecific(x)
        if (opt.isNullOrEmpty()) {
            if (x.kind == "button" && s.action == "press" && (s.times ?: 1) > 1) {
                fire("R4 press count → press until lit")
                return@map Step(s.controlId, "press_until", until = "the one you want")
            }
            return@map s
        }
        val action = if (x.kind == "dial") "turn_to" else if (x.kind == "slider") "slide" else "press_until"
        if (s.action == action && s.until == opt) return@map s
        fire(
            when {
                x.kind == "dial" -> "R4 turn dial to position"
                x.kind == "slider" -> "R4 slide to position"
                x.group == "mode" -> "R4 press until mode shows"
                else -> "R4 press until option is lit"
            },
        )
        Step(s.controlId, action, until = opt)
    }

    // R5 hold vs press.
    steps = steps.map { s ->
        val x = c(s)
        if (!on("R5")) return@map s
        if (goalWantsHold(goal, x)) {
            if (s.action != "hold" || !s.hasSeconds || s.seconds != x.holdSeconds) {
                fire("R5 hold N seconds")
                return@map Step(s.controlId, "hold", seconds = x.holdSeconds, hasSeconds = true)
            }
            return@map s
        }
        if (s.action == "hold") {
            fire("R5 hold → press (hold is a different function)")
            return@map Step(s.controlId, "press")
        }
        s
    }

    // R6 numeric target from the display (arrows only).
    val target = numberTarget(goal)
    val arrowIdx = steps.indexOfFirst { c(it).kind in ARROWS }
    if (on("R6") && target != null && arrowIdx != -1) {
        val ref = c(steps[arrowIdx])
        // The pair the answer used: same group and, with several pairs, the same target.
        val tk = { x: Control -> (stepperTarget(x) ?: "").lowercase() }
        val pair = map.controls.filter { (it.kind == "arrow_up" || it.kind == "arrow_down") && it.group == ref.group && tk(it) == tk(ref) }
        val up = pair.find { it.kind == "arrow_up" }?.id
        val down = pair.find { it.kind == "arrow_down" }?.id
        val computed = setNumber(map, up, down, target)
        val others = steps.filter { c(it).kind !in ARROWS || c(it).group != ref.group }
        val cut = Math.min(arrowIdx, others.size)
        val next = others.subList(0, cut) + computed + others.subList(cut, others.size)
        if (next != steps) fire("R6 direction and count from the display")
        steps = next
    }

    // R6 a value the goal states (a temperature, a time, an amount): set it on the control made for it,
    //    "until the display shows …", in the panel's own units, before Start (never converted).
    if (on("R6")) {
        for (v in statedValues(goal)) {
            // The number names a programme the answer already picked ("the 15 minute wash"): not a setting.
            val numRe = Js.re("(^|[^\\d])${v.num}([^\\d]|\$)")
            val inChoice = steps.any { s ->
                val u = s.until
                u != null && !(u.firstOrNull()?.isDigit() ?: false) && numRe.containsMatchIn("$u ${printedOption(c(s), u) ?: ""}")
            }
            if (inChoice) continue
            val plan = valuePlan(map, goal, v, steps, ::c) ?: continue
            // Still asking about another control (which cycle?): answer that first.
            if (questions.any { (it.controlId ?: "") !in plan.ids }) continue
            // The answer already sets it to this number in its own words ("until 40 minutes"): keep it.
            val own = steps.firstOrNull { it.controlId == plan.set.controlId }
            if (own?.action == "press_until" && own.until != null && numRe.containsMatchIn(own.until)) continue
            val before = steps
            steps = applyPlan(steps, plan, ::c)
            questions.removeAll { it.controlId in plan.ids }
            if (steps != before) fire("R6 ${v.kind} from the goal")
        }
    }

    fun r7(input7: List<Step>): List<Step> {
        val merged = ArrayList<Step>()
        for (s in input7) {
            val x = c(s)
            val prevIdx = merged.indexOfFirst { it.controlId == s.controlId }
            val isDigit = x.kind == "keypad_digit"
            if (prevIdx != -1 && !isDigit) {
                val prev = merged[prevIdx]
                if (x.kind == "arrow_up" || x.kind == "arrow_down") {
                    if (prev.action == "press" && s.action == "press" && prevIdx == merged.size - 1) {
                        merged[prevIdx] = prev.copy(times = (prev.times ?: 1) + (s.times ?: 1))
                        continue
                    }
                }
                fire(if (x.kind == "toggle") "R7 toggle pressed once" else "R7 repeated control removed")
                continue
            }
            merged.add(s.copy())
        }
        var out: MutableList<Step> = merged
        for (i in out.indices) {
            val s = out[i]
            val x = c(s)
            if (x.kind == "toggle" && (s.times ?: 1) != 1) {
                out[i] = s.copy(times = 1)
                fire("R7 toggle pressed once")
            }
            val s2 = out[i]
            if (x.kind != "toggle" && x.kind != "keypad_digit" && s2.action == "press" && (s2.times ?: 1) > 1 && x.kind !in ARROWS) {
                if (countFromGoal(goal) == null) {
                    out[i] = s2.copy(times = 1)
                    fire("R7 repeated presses removed")
                }
            }
        }
        // A button that adds a fixed time per press: presses from the goal's time and the step size.
        val namesAdd = ADD_PHRASE.containsMatchIn(goal)
        val want = goalSeconds(Js.replaceFirst(goal, ADD_PHRASE, " "))
        val n = countFromGoal(goal)
        fun isAdd(s: Step) = s.action == "press" && addsTime(c(s))
        if (out.any(::isAdd)) {
            out = out.map { s ->
                val x = c(s)
                if (!isAdd(s)) return@map s
                if (n != null) {
                    if ((s.times ?: 1).toDouble() != n) fire("R7 count from the goal")
                    return@map if (n > 1) s.copy(times = n.toInt()) else Step(s.controlId, "press")
                }
                if (want == null || want <= 0) return@map s
                val per = stepSeconds(x)
                if (per != null && per != 0.0 && !per.isNaN() && want % per == 0.0) {
                    val times = want / per
                    if ((s.times ?: 1).toDouble() != times) fire("R7 presses from the time per press")
                    return@map if (times > 1) s.copy(times = times.toInt()) else Step(s.controlId, "press")
                }
                fire("R7 press until the time shows")
                Step(s.controlId, "press_until", until = clockText(want))
            }.toMutableList()
            if (namesAdd) {
                val before = out.size
                out = out.filter { addsTime(c(it)) || (c(it).group != "time" && c(it).kind != "keypad_digit") }.toMutableList()
                if (out.size < before) fire("R7 other time entry dropped (add-time button named)")
            }
        }
        val count = countFromGoal(goal)
        if (count != null && target == null) {
            val arrows = out.withIndex().filter { (_, s) -> c(s).kind in ARROWS && s.action == "press" }
            if (arrows.size == 1 && arrows[0].value.times?.toDouble() != count) {
                out[arrows[0].index] = arrows[0].value.copy(times = count.toInt())
                fire("R7 count from the goal")
            }
        }
        return out
    }

    /** R8 Start goes last: a step after it the goal named moves before it; an unnamed one is dropped. */
    fun r8(input8: List<Step>): List<Step> {
        fun isStart(x: Control) = x.group == "start"
        val first = input8.indexOfFirst { isStart(c(it)) }
        if (first == -1) {
            val start = map.controls.filter { isStart(it) && it.statusLight != true }
            val setsUp = input8.any { c(it).group in listOf("cycle", "time", "temperature", "option") }
            if (start.size == 1 && setsUp && (RUN_WORDS.containsMatchIn(goal) || usesApplianceVerb(map, goal))) {
                fire("R8 Start added for a run goal")
                val st = start[0]
                return input8 + if (st.pressMode == "hold") Step(st.id, "hold", seconds = st.holdSeconds, hasSeconds = true)
                else Step(st.id, "press")
            }
            return input8
        }
        val starts = input8.filter { isStart(c(it)) }
        val before = input8.subList(0, first).filter { !isStart(c(it)) }
        val after = input8.subList(first + 1, input8.size).filter { !isStart(c(it)) }
        fun named(s: Step): Boolean =
            goalMentions(goal, c(s).label) || (if (!s.until.isNullOrEmpty()) goalNamesOption(goal, s.until) else false)
        val keep = after.filter(::named)
        if (keep.isNotEmpty()) fire("R8 named step moved before Start")
        if (keep.size < after.size) fire("R8 unasked step after Start dropped")
        return before + keep + starts
    }

    /** R8 the cycle dial is set right after Power, and a run with a cycle dial always sets it. */
    fun cycleDial(input: List<Step>): List<Step> {
        val dials = map.controls.filter { it.kind == "dial" && it.group == "cycle" && it.options.isNotEmpty() && it.statusLight != true }
        if (dials.size != 1) return input
        val d = dials[0]
        val at = input.indexOfFirst { it.controlId == d.id }
        if (at != -1) {
            val rest = input.filterIndexed { i, _ -> i != at }
            val spot = dialSpot(map, rest)
            if (spot == at) return input
            fire("R8 cycle dial set right after Power")
            return rest.subList(0, spot) + input[at] + rest.subList(spot, rest.size)
        }
        val runs = input.any { c(it).group == "start" }
        val otherCycle = input.any { c(it).group == "cycle" }
        if (!runs || otherCycle || questions.any { it.controlId == d.id }) return input
        val pos = mostSpecific(d) ?: partialOption(map, d, goal) ?: fabricOption(d, goal) ?: timeOption(d, goal)
        if (pos.isNullOrEmpty()) {
            fire("R8 cycle dial not set: ask")
            questions.add(dialQuestion(d))
            return input
        }
        fire("R8 cycle dial set from the goal")
        val spot = dialSpot(map, input)
        return input.subList(0, spot) + Step(d.id, "turn_to", until = pos) + input.subList(spot, input.size)
    }

    // R7 toggles once; merge repeats; counts from the goal for arrows.
    if (on("R7")) steps = r7(steps)
    if (on("R8")) {
        steps = cycleDial(r8(steps))
        val ordered = programmeFirst(steps, ::c)
        if (ordered != steps) {
            fire("R8 programme before options")
            steps = ordered
        }
    }
    return RulesResult(steps, fired, questions.ifEmpty { null }?.toList())
}
