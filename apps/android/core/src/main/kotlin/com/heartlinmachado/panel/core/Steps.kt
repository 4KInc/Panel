// Port of packages/panel-core/src/steps.ts: recipe + filled parameters → presses. Deterministic.
package com.heartlinmachado.panel.core

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

fun byId(map: PanelMap, id: String?): Control? = map.controls.find { it.id == id }

private fun digitId(map: PanelMap, d: String): String? =
    map.controls.find { it.kind == "keypad_digit" && Js.trim(it.label) == d }?.id
        ?: map.controls.find { it.id == "digit_$d" }?.id

/** Where an "Enter …" step points: the keypad (its first digit), or null without one. */
fun keypadId(map: PanelMap): String? = map.controls.find { it.kind == "keypad_digit" }?.id

/** What an "Enter …" step asks for, in plain words. */
/** "Press Fan until the highest setting is shown": the `until` of a superlative goal's step. */
val SUPERLATIVE_UNTIL: Map<String, String> = linkedMapOf(
    "highest" to "the highest setting",
    "lowest" to "the lowest setting",
    "lastLight" to "the last light",
)

val ENTER_WHAT: Map<String, String> = mapOf(
    "time" to "the time",
    "power" to "the power level",
    "temperature" to "the temperature",
    "count" to "the number",
    "number" to "the number",
)

private fun typeDigits(map: PanelMap, digits: String): List<Step>? {
    val out = ArrayList<Step>()
    var i = 0
    while (i < digits.length) {
        val cp = digits.codePointAt(i)
        val d = String(Character.toChars(cp))
        i += Character.charCount(cp)
        val id = digitId(map, d) ?: return null
        out.add(Step(controlId = id, action = "press"))
    }
    return out
}

/** Set a number with arrows: count from the display, or "press until" when it's unknown. */
fun setNumber(map: PanelMap, upId: String?, downId: String?, target: Double): List<Step> {
    // Read from the display's printed text too ("２２℃"), so R6 counts on any panel.
    val cur = displayValue(map)
    if (cur != null) {
        val diff = Math.round(target - cur)
        if (diff == 0L) return emptyList()
        val id = if (diff > 0) upId else downId
        return if (!id.isNullOrEmpty()) listOf(Step(controlId = id, action = "press", times = Math.abs(diff).toInt()))
        else emptyList()
    }
    val first = upId ?: downId
    if (first.isNullOrEmpty()) return emptyList()
    return listOf(
        Step(
            controlId = first,
            action = "press_until",
            until = Js.num(target),
            altId = if (!upId.isNullOrEmpty() && !downId.isNullOrEmpty()) downId else null,
        ),
    )
}

data class Expansion(
    val steps: List<Step>,
    /** Parameters that couldn't be filled and have no "Enter …" step (→ compose instead). */
    val missing: List<String>,
    /** Numbers the goal didn't give: shown as "Enter the …" steps, never as made-up digits. */
    val toEnter: List<String>,
)

fun Expansion.toJson(): JsonObject = jo("steps" to steps.map { it.toJson() }, "missing" to missing, "toEnter" to toEnter)

private val SLOT = Js.re("\\{(\\w+)\\}")

/** Recipe + filled parameters → presses. Deterministic. */
fun expandRecipe(map: PanelMap, recipe: Recipe, fill: Fill, goal: String): Expansion {
    val steps = ArrayList<Step>()
    val missing = ArrayList<String>()
    val toEnter = ArrayList<String>()
    val pad = keypadId(map)
    fun enter(name: String) {
        if (pad == null) {
            missing.add(name)
            return
        }
        toEnter.add(name)
        steps.add(Step(controlId = pad, action = "enter", until = ENTER_WHAT[name] ?: "the number"))
    }
    val f = fill.json
    // Time and power from the goal win over the model's fill (round-5 rule, kept).
    val td = timeDigitsOf(goal)
    val pw = powerFromGoal(goal)
    /** `fill.option ?? ""` as text. */
    fun optionText(): String = f["option"].let { if (it == null || it is JsonNull) "" else Js.str(it) }

    fun expandStep(s: RecipeStep, c: Control?) {
        when (s.action) {
            "press" -> if (c != null) {
                val count = f["count"]
                steps.add(
                    Step(
                        controlId = c.id,
                        action = "press",
                        times = if (Js.truthy(count) && s.param == "count") Js.toNumber(count).toInt() else null,
                    ),
                )
            }
            "hold" -> if (c != null) {
                steps.add(Step(controlId = c.id, action = "hold", seconds = s.seconds ?: c.holdSeconds, hasSeconds = true))
            }
            "enter_time" -> {
                val min = f["minutes"]
                val sec = f["seconds"]
                val digits = td ?: if (min != null || sec != null) {
                    val m0 = if (min == null || min is JsonNull) JsonPrimitive(0) else min
                    val s0 = if (sec == null || sec is JsonNull) JsonPrimitive(0) else sec
                    (if (Js.truthy(m0)) Js.str(min) else "") + Js.padStart(Js.str(s0), if (Js.truthy(min)) 2 else 1)
                } else null
                if (digits.isNullOrEmpty()) {
                    enter("time")
                    return
                }
                val typed = typeDigits(map, digits)
                if (typed != null) steps.addAll(typed) else missing.add("time")
            }
            "enter_number" -> {
                val v: JsonElement? = (if (s.param == "power" && pw != null) JsonPrimitive(pw) else null)
                    ?: if (!s.param.isNullOrEmpty()) f[s.param] else null
                if (v == null || v is JsonNull) {
                    enter(s.param ?: "number")
                    return
                }
                val typed = typeDigits(map, Js.str(v))
                if (typed != null) steps.addAll(typed) else missing.add(s.param ?: "number")
            }
            "set_number" -> {
                val v = if (!s.param.isNullOrEmpty()) f[s.param] else null
                val target = if (v == null || v is JsonNull) numberTarget(goal) else Js.toNumber(v)
                if (target == null) missing.add(s.param ?: "number")
                else steps.addAll(setNumber(map, s.upId, s.downId, target))
            }
            "press_until" -> {
                if (c == null) return
                val until = if (s.until == "{option}" || (s.until.isNullOrEmpty() && s.param == "option")) {
                    val want = optionText().lowercase()
                    c.options.find { it.lowercase() == want } ?: c.options.find { goalMentions(goal, it) }
                } else s.until
                if (until.isNullOrEmpty()) {
                    missing.add("option")
                    return
                }
                // Any other {slot} is filled from the goal's numbers; never show a raw placeholder.
                val open = ArrayList<String>()
                val text = SLOT.replace(until) { m ->
                    val name = m.groupValues[1]
                    val v = f[name]
                    if (v is JsonPrimitive && v !is JsonNull &&
                        ((!v.isString && Js.number(v) != null) || (v.isString && Js.trim(v.content).isNotEmpty()))
                    ) {
                        Js.str(v)
                    } else {
                        open.add(name)
                        ""
                    }
                }
                if (open.isNotEmpty()) missing.addAll(open)
                else steps.add(Step(controlId = c.id, action = "press_until", until = text))
            }
            "choose" -> {
                // A dial with printed positions: turn it to the chosen position.
                if (c != null && c.kind == "dial" && c.options.isNotEmpty()) {
                    val want = Js.trim(optionText().lowercase())
                    val pos = c.options.find { it.lowercase() == want } ?: c.options.find { goalNamesOption(goal, it) }
                    // No position: the rules ask which one (never a guess, never a fallback to compose).
                    steps.add(Step(controlId = c.id, action = "turn_to", until = pos))
                    return
                }
                val want = Js.trim(optionText().lowercase())
                val opt = recipe.options.find { Js.trim(it.label.lowercase()) == want }
                    ?: recipe.options.find { goalMentions(goal, it.label) }
                val oc = byId(map, opt?.controlId)
                if (oc != null) {
                    steps.add(Step(controlId = oc.id, action = if (oc.kind == "dial_position") "turn_to" else "press"))
                } else missing.add("option")
            }
        }
    }

    for (s in recipe.steps) {
        val c = byId(map, s.controlId)
        val from = steps.size
        expandStep(s, c)
        // A step the recipe marks required stays even when the goal doesn't mention its control.
        if (s.required == true) for (i in from until steps.size) steps[i] = steps[i].copy(required = true)
    }
    return Expansion(steps, missing, toEnter)
}

/** The buttons a step rings on the photo: its own, a two-button hold's other, a "▲ or ▼" other. */
fun stepIds(s: Step): List<String> = listOfNotNull(s.controlId, s.withId, s.altId)
