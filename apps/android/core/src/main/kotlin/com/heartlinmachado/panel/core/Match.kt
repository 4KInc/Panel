// Port of packages/panel-core/src/match.ts: match-and-fill first, compose-from-controls as the
// labelled fallback. Both validated in code.
package com.heartlinmachado.panel.core

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

const val MATCH_SYSTEM =
    "You help a person use an appliance. You pick the saved task that does exactly what they asked and fill in its numbers. Answer with JSON only."

fun matchPrompt(map: PanelMap, goal: String): String = listOf(
    "Appliance: ${map.appliance}",
    "Saved tasks (id: what it does [parameters]):",
    *map.recipes.map { r ->
        "${r.id}: ${r.goal}${if (r.params.isNotEmpty()) " [${r.params.joinToString(", ")}]" else ""}" +
            if (r.options.isNotEmpty()) " options: ${r.options.joinToString(" / ") { it.label }}" else ""
    }.toTypedArray(),
    "",
    "Goal: \"$goal\"",
    "Pick the task that does exactly this goal, or \"none\" if no task does it (a task for a different program, setting or button is \"none\").",
    "Fill only the parameters the goal states: minutes, seconds, power (1–10), temperature, count, option (one of that task's option labels, copied exactly).",
).joinToString("\n")

fun matchSchema(map: PanelMap): JsonObject = jo(
    "type" to "object",
    "properties" to jo(
        "recipeId" to jo("type" to "string", "enum" to map.recipes.map { it.id } + "none"),
        "minutes" to jo("type" to "integer"),
        "seconds" to jo("type" to "integer"),
        "power" to jo("type" to "integer"),
        "temperature" to jo("type" to "integer"),
        "count" to jo("type" to "integer"),
        "option" to jo("type" to "string"),
    ),
    "required" to listOf("recipeId"),
)

/**
 * The model's pick and filled parameters (TS `Fill`), kept as the JSON object the model gave so
 * absent and null fields stay apart exactly as in TS: recipeId, minutes?, seconds?, power?,
 * temperature?, count?, option?.
 */
data class Fill(val json: JsonObject) {
    val recipeId: String? get() = json.str("recipeId")
    val minutes: Double? get() = json.num("minutes")
    val seconds: Double? get() = json.num("seconds")
    val power: Double? get() = json.num("power")
    val temperature: Double? get() = json.num("temperature")
    val count: Double? get() = json.num("count")
    val option: String? get() = json.str("option")
    fun toJson(): JsonObject = json

    companion object {
        fun of(
            recipeId: String,
            minutes: Number? = null,
            seconds: Number? = null,
            power: Number? = null,
            temperature: Number? = null,
            count: Number? = null,
            option: String? = null,
        ): Fill = Fill(
            jo(
                "recipeId" to recipeId, "minutes" to opt(minutes), "seconds" to opt(seconds), "power" to opt(power),
                "temperature" to opt(temperature), "count" to opt(count), "option" to opt(option),
            ),
        )
    }
}

private fun JsonObject.filterKeys(keep: (String, JsonElement) -> Boolean): JsonObject =
    JsonObject(LinkedHashMap(filter { (k, v) -> keep(k, v) }))

/** JS strict equality of a JSON value with a number or null. */
private fun strictEq(e: JsonElement, v: Double?): Boolean =
    if (e is JsonNull) v == null else Js.number(e)?.let { v != null && it == v } ?: false

private fun isNumberZero(e: JsonElement?): Boolean = Js.number(e) == 0.0

/** `Set.has` of a JSON value in a set of numbers (SameValueZero). */
private fun hasNum(nums: Set<Double>, e: JsonElement?): Boolean = Js.number(e)?.let { (it + 0.0) in nums } ?: false

/**
 * Schema validation in code. Returns an error string (→ re-ask once) or null.
 * With the goal: every number filled must come from the goal's words.
 */
fun validateFill(map: PanelMap, f: JsonElement?, goal: String? = null): String? {
    val shape = validateFillShape(map, f)
    if (shape != null || goal == null) return shape
    val bad = inventedNumbers(usedFill(map, dropZeros(knownFill(f as JsonObject), goal)), goal)
    return if (bad.isNotEmpty()) "${bad.joinToString(", ")} not in the goal; leave them out" else null
}

/** The parameters a recipe's steps read. */
fun paramsUsed(r: Recipe): Set<String> {
    val used = linkedSetOf("option")
    for (s in r.steps) {
        if (s.action == "enter_time") {
            used.add("minutes")
            used.add("seconds")
        }
        if (!s.param.isNullOrEmpty()) used.add(s.param)
    }
    return used
}

/** Drop numbers for parameters the chosen recipe never reads. */
fun usedFill(map: PanelMap, f: JsonObject): JsonObject {
    val id = f["recipeId"]
    val r = map.recipes.find { id is JsonPrimitive && id.isString && it.id == id.content } ?: return f
    val used = paramsUsed(r)
    return f.filterKeys { k, _ -> k == "recipeId" || k in used }
}

fun usedFill(map: PanelMap, f: Fill): Fill = Fill(usedFill(map, f.json))

/** The filled numbers the goal doesn't give ("minutes 1", "power 5"). */
fun inventedNumbers(f: JsonObject, goal: String): List<String> {
    val rid = f["recipeId"]
    if (rid is JsonPrimitive && rid.isString && rid.content == "none") return emptyList()
    val out = ArrayList<String>()
    val nums = goalNumbers(goal).map { it + 0.0 }.toSet()
    val mins = f["minutes"]
    val secs = f["seconds"]
    if (mins != null || secs != null) {
        fun orZero(e: JsonElement?) = if (e == null || e is JsonNull) 0.0 else Js.toNumber(e)
        val total = orZero(mins) * 60 + orZero(secs)
        val gs = goalSeconds(goal)
        val each = listOf(mins, secs).all { it == null || isNumberZero(it) || hasNum(nums, it) }
        if (gs == null || (total != gs && !each)) {
            if (mins != null) out.add("minutes ${Js.str(mins)}")
            if (secs != null) out.add("seconds ${Js.str(secs)}")
        }
    }
    val power = f["power"]
    if (power != null && !strictEq(power, powerFromGoal(goal)?.toDouble())) out.add("power ${Js.str(power)}")
    val t = f["temperature"]
    if (t != null && !hasNum(nums, t) && !strictEq(t, numberTarget(goal))) out.add("temperature ${Js.str(t)}")
    val c = f["count"]
    if (c != null && !hasNum(nums, c) && !strictEq(c, countFromGoal(goal))) out.add("count ${Js.str(c)}")
    return out
}

/** A 0 the goal doesn't write is a blank, not a number: dropped quietly, no re-ask. */
fun dropZeros(f: JsonObject, goal: String): JsonObject {
    if (goalNumbers(goal).any { it == 0.0 }) return f
    val out = LinkedHashMap(f.filter { (k, v) -> !(k != "recipeId" && k != "option" && isNumberZero(v)) })
    // Keep "1 minute 0 seconds" whole: a 0 next to a real minute count is part of the time.
    if (isNumberZero(f["seconds"]) && out["minutes"] != null) out["seconds"] = JsonPrimitive(0)
    return JsonObject(out)
}

/** Drop the filled numbers the goal doesn't give: zeros quietly, and made-up ones after a re-ask. */
fun sanitizeFill(f: JsonObject, goal: String): JsonObject {
    val g = dropZeros(knownFill(f), goal)
    val bad = inventedNumbers(g, goal).map { it.split(" ")[0] }.toSet()
    return g.filterKeys { k, _ -> k !in bad }
}

fun sanitizeFill(f: Fill, goal: String): Fill = Fill(sanitizeFill(f.json, goal))

private val FILL_FIELDS = setOf("recipeId") + PARAMS

/** Stray text fields are dropped, not rejected; a stray NUMBER is still rejected. */
fun knownFill(f: JsonObject): JsonObject =
    f.filterKeys { k, v -> k in FILL_FIELDS || !(v is JsonPrimitive && v !is JsonNull && v.isString) }

private fun validateFillShape(map: PanelMap, f: JsonElement?): String? {
    if (!Js.truthy(f) || !(f is JsonObject || f is JsonArray)) return "not an object"
    if (f !is JsonObject) return "recipeId missing"
    val o = knownFill(f)
    val rid = o["recipeId"]
    if (!(rid is JsonPrimitive && rid !is JsonNull && rid.isString)) return "recipeId missing"
    val unknown = o.keys.filter { it !in FILL_FIELDS }
    if (unknown.isNotEmpty()) return "unknown field ${unknown.joinToString(", ")}"
    if (rid.content != "none" && map.recipes.none { it.id == rid.content }) return "unknown recipeId ${rid.content}"
    for (k in listOf("minutes", "seconds", "power", "temperature", "count")) {
        val v = o[k]
        if (v != null && v !is JsonNull) {
            val n = Js.number(v)
            if (n == null || n.isNaN() || n.isInfinite()) return "$k is not a number"
        }
    }
    val op = o["option"]
    if (op != null && op !is JsonNull && !(op is JsonPrimitive && op.isString)) return "option is not a string"
    return null
}

val COMPOSE_ACTIONS = listOf("press", "hold", "turn_to", "slide")
const val MAX_STEPS = 8

const val COMPOSE_SYSTEM =
    "You help a person use an appliance. You list the exact controls to press, in order. Answer with JSON only."

fun composePrompt(map: PanelMap, goal: String): String = listOf(
    "Appliance: ${map.appliance}",
    "Display now shows: ${map.display.currentValue?.let { Js.num(it) } ?: "no number"}" +
        if (!map.display.unit.isNullOrEmpty()) " ${map.display.unit}" else "",
    "Controls (id | label | kind | function | hold function):",
    *map.controls.map { c ->
        "${c.id} | ${nameForModel(c)} | ${c.kind} | ${c.function} | " +
            if (!c.holdFunction.isNullOrEmpty()) "hold ${c.holdSeconds?.let { Js.num(it) } ?: ""}s: ${c.holdFunction}" else "-"
    }.toTypedArray(),
    "",
    "Goal: \"$goal\"",
    "List the steps, at most 8. controlId is one of the ids above. action is press, hold, turn_to (dials only) or slide (sliders only). times is how many presses (default 1).",
    "Press a toggle once. Use hold only for a hold function or a control that must be held.",
    "Press number keys only for a number the goal gives; never make up a number.",
    "possible: false if this appliance can't do the goal at all (a job for a different appliance, e.g. making ice on a toaster), with an empty steps list; otherwise true.",
).joinToString("\n")

fun composeSchema(map: PanelMap): JsonObject = jo(
    "type" to "object",
    "properties" to jo(
        "possible" to jo("type" to "boolean"),
        "steps" to jo(
            "type" to "array",
            "maxItems" to MAX_STEPS,
            "items" to jo(
                "type" to "object",
                "properties" to jo(
                    "controlId" to jo("type" to "string", "enum" to map.controls.map { it.id }),
                    "action" to jo("type" to "string", "enum" to COMPOSE_ACTIONS),
                    "times" to jo("type" to "integer"),
                ),
                "required" to listOf("controlId", "action"),
            ),
        ),
    ),
    "required" to listOf("possible", "steps"),
)

/** Schema validation in code (catches field mix-ups such as action = "digit_2"). */
fun validateCompose(map: PanelMap, out: JsonElement?): String? {
    if (!Js.truthy(out) || out !is JsonObject || out["steps"] !is JsonArray) return "steps missing"
    val ids = map.controls.map { it.id }.toSet()
    val possible = out["possible"]
    if (possible != null && !(possible is JsonPrimitive && !possible.isString && possible.booleanOrNull != null)) {
        return "possible is not true/false"
    }
    val all = out["steps"] as JsonArray
    if (all.size > MAX_STEPS) return "more than $MAX_STEPS steps"
    for (e in all) {
        // TS reads properties of a null element and throws.
        if (e is JsonNull) throw IllegalStateException("Cannot read properties of null (reading 'controlId')")
        val s = e as? JsonObject ?: JsonObject(emptyMap())
        val id = s["controlId"]
        if (!(id is JsonPrimitive && id !is JsonNull && id.isString && id.content in ids)) {
            return "unknown controlId ${Js.str(id)}"
        }
        if (Js.str(s["action"]) !in COMPOSE_ACTIONS) return "bad action ${Js.str(s["action"])}"
        val t = s["times"]
        if (t != null) {
            val n = Js.number(t)
            if (!(n != null && Js.isInteger(n) && n >= 1 && n <= 50)) return "bad times ${Js.str(t)}"
        }
    }
    return null
}

// ---------- numbers in composed steps ----------

private fun isDigit(c: Control?) = c?.kind == "keypad_digit"

private val WEIGHT = Js.re("\\bweight\\b")
private val TIME_W = Js.re("\\b(time|timer|duration)\\b")
private val POWER_W = Js.re("\\bpower\\b")
private val TEMP_W = Js.re("\\btemp(erature)?\\b")

/** What a value typed after this control is, by its words (maps without roles). */
private fun enterWhatByWords(t: String): String {
    val weight = WEIGHT.containsMatchIn(t)
    val time = TIME_W.containsMatchIn(t)
    if (weight && time) return "the weight or time"
    if (weight) return "the weight"
    if (POWER_W.containsMatchIn(t)) return ENTER_WHAT["power"] ?: "the power level"
    if (time) return ENTER_WHAT["time"] ?: "the time"
    if (TEMP_W.containsMatchIn(t)) return ENTER_WHAT["temperature"] ?: "the temperature"
    return "the amount"
}

/** What a value typed after this control is, in plain words (sets an amount and a time → either). */
fun enterWhat(c: Control?): String {
    if (c == null) return "the amount"
    val r = c.roles ?: return enterWhatByWords("${c.label} ${c.function}".lowercase())
    if ("setsAmount" in r && "setsTime" in r) return "the amount or time"
    if ("setsPower" in r) return ENTER_WHAT["power"] ?: "the power level"
    if ("setsTime" in r) return ENTER_WHAT["time"] ?: "the time"
    if ("setsAmount" in r) return "the amount"
    return enterWhatByWords("${c.label} ${c.function}".lowercase())
}

private val TIME_LABEL = Js.re("\\btime\\b", ignoreCase = true)
private val ADD_LABEL = Js.re("\\badd\\b", ignoreCase = true)
private val POWER_LABEL = Js.re("\\bpower\\b", ignoreCase = true)

private fun setsTime(c: Control) =
    c.kind == "button" && hasRole(c, "setsTime") { x ->
        x.group == "time" && TIME_LABEL.containsMatchIn(x.label) && !ADD_LABEL.containsMatchIn(x.label)
    }

private fun setsPower(c: Control) =
    c.kind != "keypad_digit" && hasRole(c, "setsPower") { x -> POWER_LABEL.containsMatchIn(x.label) && x.group != "power" }

data class FixedSteps(val steps: List<Step>, val fired: List<String>)

fun FixedSteps.toJson(): JsonObject = jo("steps" to steps.map { it.toJson() }, "fired" to fired)

/**
 * Composed steps (fallback), checked in code: digits never invented (→ one "Enter …" step), and
 * the goal's time or power typed after its button.
 */
fun fixComposedNumbers(map: PanelMap, goal: String, input: List<Step>): FixedSteps {
    val fired = ArrayList<String>()
    val allowed = goalDigitStrings(goal)
    val pad = keypadId(map)
    fun digitOf(d: String) = map.controls.find { it.kind == "keypad_digit" && Js.trim(it.label) == d }?.id
    fun type(digits: String): List<Step>? {
        val ids = ArrayList<String?>()
        var i = 0
        while (i < digits.length) {
            val cp = digits.codePointAt(i)
            ids.add(digitOf(String(Character.toChars(cp))))
            i += Character.charCount(cp)
        }
        return if (ids.all { !it.isNullOrEmpty() }) ids.map { Step(controlId = it!!, action = "press") } else null
    }
    // 1. Invented digit runs → "Enter …".
    val out = ArrayList<Step>()
    var i = 0
    while (i < input.size) {
        val s = input[i]
        if (!isDigit(byId(map, s.controlId)) || s.action != "press") {
            out.add(s)
            i++
            continue
        }
        var j = i
        val digits = StringBuilder()
        while (j < input.size) {
            val t = input[j]
            val c = byId(map, t.controlId)
            if (!isDigit(c) || t.action != "press") break
            digits.append(Js.trim(c?.label ?: "").repeat(t.times ?: 1))
            j++
        }
        val d = digits.toString()
        if (d in allowed || Js.num(Js.toNumber(d)) in allowed) out.addAll(input.subList(i, j))
        else {
            val prev = if (out.isNotEmpty()) byId(map, out.last().controlId) else null
            out.add(Step(controlId = s.controlId, action = "enter", until = enterWhat(prev)))
            fired.add("made-up number $d → enter step")
        }
        i = j
    }
    // 1b. The goal's one number, typed in place of an "Enter …" step on the number pad.
    if (allowed.size == 1) {
        val only = allowed.first()
        var k = 0
        while (k < out.size) {
            val s = out[k]
            val before = if (k > 0) byId(map, out[k - 1].controlId) else null
            val typed = if (s.action == "enter" && isDigit(byId(map, s.controlId)) &&
                !(before != null && (setsTime(before) || setsPower(before)))
            ) type(only) else null
            if (typed == null) {
                k++
                continue
            }
            out.removeAt(k)
            out.addAll(k, typed)
            fired.add("goal number $only typed for an enter step")
            k += typed.size
        }
    }
    // 2. Carry the goal's time and power into digits after their buttons.
    val time = timeDigitsOf(goal)
    val power = powerFromGoal(goal)
    val steps = ArrayList<Step>()
    for (k in out.indices) {
        val s = out[k]
        steps.add(s)
        val c = byId(map, s.controlId)
        val next = out.getOrNull(k + 1)
        val nextIsNumber = next != null && (isDigit(byId(map, next.controlId)) || next.action == "enter")
        if (c == null || nextIsNumber || pad == null) continue
        val value = if (setsTime(c)) time else if (setsPower(c) && power != null) power.toString() else null
        if (value.isNullOrEmpty()) continue
        val typed = type(value)
        if (typed != null) {
            steps.addAll(typed)
            fired.add("goal ${if (setsTime(c)) "time" else "power"} typed after ${c.label}")
        }
    }
    return FixedSteps(steps, fired)
}

/** Does this saved task take a time (minutes / seconds)? */
private fun takesTime(r: Recipe): Boolean = paramsUsed(r).let { "minutes" in it || "seconds" in it }

/**
 * A pick that ignores the goal's stated time, re-asked once with the reason (as match.ts): "none"
 * when saved tasks take a time, or a fixed-time task whose own time differs. Null when fine.
 */
fun timePickProblem(map: PanelMap, goal: String, f: JsonElement?): String? {
    val gs = goalSeconds(goal) ?: return null
    if (f !is JsonObject) return null
    val id = (f["recipeId"] as? JsonPrimitive)?.takeIf { it.isString }?.content
    if (id == "none") {
        val timed = map.recipes.filter(::takesTime).map { it.id }
        return if (timed.isEmpty()) null
        else "the goal gives a time; these saved tasks take a time: ${timed.joinToString(", ")}. Pick the one that does what the goal asks (heating or cooking is the same task), or none only if none of them does"
    }
    val r = map.recipes.find { it.id == id } ?: return null
    if (takesTime(r)) return null
    val own = goalSeconds(r.goal) ?: return null
    return if (own != gs) "${r.id} always runs ${Js.num(own)} s but the goal asks for ${Js.num(gs)} s; pick a task that takes a time" else null
}

/**
 * A goal that states a time answered from the buttons with no number or time step at all is not an
 * answer: one re-ask, with this reason (as match.ts). Null when fine.
 */
fun timelessCompose(map: PanelMap, goal: String, out: JsonElement?): String? {
    if (goalSeconds(goal) == null || out !is JsonObject) return null
    if ((out["possible"] as? JsonPrimitive)?.booleanOrNull == false) return null
    val steps = (out["steps"] as? JsonArray)?.mapNotNull { it as? JsonObject } ?: return null
    if (steps.isEmpty()) return null
    fun timed(c: Control?) = c != null &&
        (c.kind == "keypad_digit" || c.group == "time" || c.addsSeconds != null ||
            (c.kind == "dial" && c.options.any { o -> o.any(Char::isDigit) }))
    if (map.controls.none(::timed)) return null
    if (steps.any { timed(byId(map, (it["controlId"] as? JsonPrimitive)?.content)) }) return null
    return "the goal gives a time but no step sets it; include the steps that set the time"
}
