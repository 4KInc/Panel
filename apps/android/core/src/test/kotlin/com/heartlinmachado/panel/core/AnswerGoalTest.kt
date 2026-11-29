// answerGoal end-to-end with a fake model call: cases mirrored from
// packages/panel-core/test/fiveg.test.ts, combo.test.ts and fixes.test.ts. Generic appliances only.
package com.heartlinmachado.panel.core

import kotlin.coroutines.Continuation
import kotlin.coroutines.EmptyCoroutineContext
import kotlin.coroutines.startCoroutine
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

/** Runs a suspend block that never really suspends (the fake model answers at once). */
private fun <T> block(f: suspend () -> T): T {
    var r: Result<T>? = null
    f.startCoroutine(Continuation(EmptyCoroutineContext) { r = it })
    return r!!.getOrThrow()
}

/** The model's answers in order, as JSON text; throws when it runs out. */
private fun fakeAsk(vararg answers: Any): AskJson {
    val queue = ArrayDeque(answers.map { toJsonValue(it).toString() })
    return { _, _, _ -> queue.removeFirstOrNull() ?: throw IllegalStateException("no more fake answers") }
}

private fun ctl(
    id: String,
    label: String,
    kind: String = "button",
    group: String = "other",
    function: String = label.lowercase(),
    options: List<String> = emptyList(),
    pressMode: String = "press",
    holdSeconds: Double? = null,
    statusLight: Boolean? = null,
) = Control(
    id = id, label = label, kind = kind, group = group, function = function, box = Box(0.0, 0.0, 0.1, 0.1),
    pressMode = pressMode, holdSeconds = holdSeconds, options = options, confidence = 0.9, statusLight = statusLight,
)

private fun map(controls: List<Control>, appliance: String = "test appliance", recipes: List<Recipe> = emptyList()) =
    PanelMap(appliance, Display(null, null), controls, recipes)

private fun labels(m: PanelMap, a: Answer) = a.steps.map { s -> "${s.action} ${m.controls.find { it.id == s.controlId }?.label}" }

class AnswerGoalTest {
    /** steppers.test.ts: the model says impossible, but the goal names the fridge's own arrows. */
    @Test
    fun neverCantWhenTheGoalNamesAStepperTarget() {
        // The Scan's target and everyday words for each arrow ("fridge" is the model's word, not a list).
        val arrow = { id: String, kind: String, t: String ->
            val words = if (t == "Refrigerator") listOf("fridge", "fresh food section") else listOf("freezer")
            ctl(id, "$t temperature ${if (kind == "arrow_up") "up" else "down"}", kind = kind, group = "temperature").copy(
                roles = emptyList(),
                target = "${t.lowercase()} temperature",
                aliases = words.map { if (kind == "arrow_up") "$it warmer" else "$it colder" },
            )
        }
        val fridge = map(
            listOf(
                arrow("fz_up", "arrow_up", "Freezer"), arrow("fz_down", "arrow_down", "Freezer"),
                arrow("rf_up", "arrow_up", "Refrigerator"), arrow("rf_down", "arrow_down", "Refrigerator"),
                ctl("light", "Light", group = "option"),
            ),
            appliance = "refrigerator",
        )
        val cant: AskJson = { _, p, _ -> if (p.contains("possible")) """{"possible":false,"steps":[]}""" else """{"recipeId":"none"}""" }
        assertEquals("unclear", block { answerGoal(fridge, "fix the refrigerator", cant) }.noAnswer)
        assertEquals("cant", block { answerGoal(fridge, "make toast", cant) }.noAnswer)
        val set = block { answerGoal(fridge, "set the fridge to 36 degrees", cant) }
        assertEquals("Press Refrigerator ▲ or Refrigerator ▼ until the display shows 36°", set.words.first())
        assertEquals("Press Freezer ▼", block { answerGoal(fridge, "make the freezer colder", cant) }.words.first())
    }

    /** missing.test.ts: no matching control → no substitute, never Start/Pause, no model call. */
    @Test
    fun noMatchingControlNoSubstitute() {
        // The usual jobs the Scan writes for this appliance (never a fixed list).
        val fryer = map(listOf(ctl("t_up", "Up", kind = "arrow_up", group = "temperature"), ctl("go", "Start Pause", group = "start")), appliance = "air fryer")
            .copy(usualJobs = listOf("keep warm", "preheat", "dehydrate"))
        var calls = 0
        val ask: AskJson = { _, _, _ -> calls++; """{"possible":true,"steps":[{"controlId":"go","action":"press"}]}""" }
        val a = block { answerGoal(fryer, "keep warm", ask) }
        assertEquals(emptyList(), a.steps)
        assertEquals("missing", a.noAnswer)
        assertEquals("keep warm", a.missingFunction)
        assertEquals("I couldn't find a keep warm button.", a.words.first())
        assertEquals(0, calls)
        // Once the person pointed at it, the named button is the answer, not Start/Pause.
        val warm = fryer.copy(controls = fryer.controls + ctl("keep_warm", "Keep Warm", group = "mode"))
        val b = block { answerGoal(warm, "keep warm", ask) }
        assertEquals(listOf("press Keep Warm"), labels(warm, b))
    }

    private val digits = "1234567890".map { ctl("digit_$it", "$it", kind = "keypad_digit", group = "keypad") }

    /** fiveg.test.ts: a fresh read, nothing confirmed. */
    private val freshMicrowave = map(
        listOf(
            ctl("cook_time", "Cook Time", group = "time", function = "set cooking duration manually"),
            ctl("power_level", "Power Level", group = "option", function = "adjust microwave cooking power level"),
            ctl("add_30", "Add 30 Sec", group = "time", function = "add 30 seconds of cooking time"),
        ) + digits + ctl("start", "Start Pause", group = "start"),
        appliance = "microwave",
        recipes = listOf(
            Recipe(
                id = "timed_cook",
                goal = "cook for {minutes} min {seconds} s at power {power}",
                params = listOf("minutes", "seconds", "power"),
                options = emptyList(),
                steps = listOf(
                    RecipeStep("press", controlId = "cook_time"),
                    RecipeStep("enter_time"),
                    RecipeStep("press", controlId = "power_level"),
                    RecipeStep("enter_number", param = "power"),
                    RecipeStep("press", controlId = "start", required = true),
                ),
            ),
        ),
    )

    private val five = listOf("press Cook Time", "press 1", "press 3", "press 0", "press Start Pause")

    /** timepick.test.ts: "none" for a timed goal is asked again; a Start-only compose is never shown. */
    @Test
    fun statedTimeIsNeverDropped() {
        val start = mapOf("possible" to true, "steps" to listOf(mapOf("controlId" to "start", "action" to "press")))
        val fixed = block { answerGoal(freshMicrowave, "heat for 1:30", fakeAsk(mapOf("recipeId" to "none"), mapOf("recipeId" to "timed_cook", "minutes" to 1, "seconds" to 30))) }
        assertEquals("recipe", fixed.mode)
        assertEquals(listOf("press Cook Time", "press 1", "press 3", "press 0", "press Power Level", "press Start Pause").filter { it in labels(freshMicrowave, fixed) }, labels(freshMicrowave, fixed))
        assertTrue(labels(freshMicrowave, fixed).containsAll(listOf("press 1", "press 3", "press 0")))
        val twice = block { answerGoal(freshMicrowave, "heat for 1:30", fakeAsk(mapOf("recipeId" to "none"), mapOf("recipeId" to "none"), start, start)) }
        assertEquals(emptyList(), twice.steps)
        assertEquals("unclear", twice.noAnswer)
    }

    @Test
    fun freshReadCookIsTheFiveStepAnswer() {
        val a = block {
            answerGoal(freshMicrowave, "cook for 1 minute 30 seconds", fakeAsk(mapOf("recipeId" to "timed_cook", "minutes" to 1, "seconds" to 30)))
        }
        assertEquals(five, labels(freshMicrowave, a))
        assertTrue(a.words.none { it.lowercase().contains("power level") })
        assertEquals(SAFETY_LINE, a.words.last())
        assertEquals(listOf("cook for 1 minute 30 seconds"), a.parts)
    }

    @Test
    fun aGoalThatAsksForPowerKeepsPowerLevel() {
        val a = block {
            answerGoal(
                freshMicrowave,
                "heat at half power for 2 minutes",
                fakeAsk(mapOf("recipeId" to "timed_cook", "minutes" to 2, "seconds" to 0, "power" to 5)),
            )
        }
        val l = labels(freshMicrowave, a)
        assertTrue("press Power Level" in l)
        assertTrue(l.indexOf("press Power Level") < l.indexOf("press Start Pause"))
        assertEquals("recipe", a.mode)
    }

    /** combo.test.ts */
    private val dishwasher = map(
        listOf(
            ctl("cycles", "Cycles", group = "cycle", options = listOf("Heavy", "Normal", "Quick")),
            ctl("options_left", "Options (Heat Dry / Extended Dry)", group = "option", options = listOf("Heat Dry", "Extended Dry")),
            ctl("options_right", "Options (Sani Rinse / High Temp)", group = "option", options = listOf("Sani Rinse", "High Temp")),
            ctl("start", "Start", group = "start"),
            ctl("clean", "Clean", statusLight = true, options = listOf("on", "off")),
        ),
        appliance = "dishwasher",
    )

    @Test
    fun comboGoalTakesTheRecipePath() {
        val m = withComboRecipes(dishwasher)
        val a = block {
            answerGoal(m, "run a quick wash with heat dry", fakeAsk(mapOf("recipeId" to "run_cycles_with_options_left", "option" to "Quick")))
        }
        assertEquals("recipe", a.mode)
        assertEquals(
            listOf(
                "Press Cycles until Quick is lit",
                "Press Options (Heat Dry / Extended Dry) until Heat Dry is lit",
                "Press Start",
                SAFETY_LINE,
            ),
            a.words,
        )
    }

    @Test
    fun strayTextFieldIsDroppedWithoutAReask() {
        val m = withComboRecipes(dishwasher)
        val a = block {
            answerGoal(
                m,
                "run a quick wash with heat dry",
                fakeAsk(mapOf("recipeId" to "run_cycles_with_options_left", "option" to "Quick", "option_heat_dry" to "Heat Dry")),
            )
        }
        assertEquals(0, a.reasks)
        assertEquals("recipe", a.mode)
        assertEquals(Fill.of("run_cycles_with_options_left", option = "Quick"), a.fill)
    }

    @Test
    fun comboForACycleOnlyGoalFallsBack() {
        val m = withComboRecipes(dishwasher)
        val a = block {
            answerGoal(
                m,
                "run a quick wash",
                fakeAsk(mapOf("recipeId" to "run_cycles_with_options_left", "option" to "Quick"), mapOf("steps" to emptyList<Any>())),
            )
        }
        assertTrue(a.mode != "recipe")
    }

    @Test
    fun washerHoldToStart() {
        val washer = map(
            listOf(
                ctl("cycle", "Cycle", group = "cycle", options = listOf("Cottons", "Delicates", "Rinse")),
                ctl("soil", "Soil", group = "option", options = listOf("Light", "Normal", "Heavy")),
                ctl("go", "Hold to Start", group = "start", pressMode = "hold", holdSeconds = 3.0),
            ),
            appliance = "washer",
        )
        val a = block {
            answerGoal(
                withComboRecipes(washer),
                "wash cottons on heavy soil",
                fakeAsk(mapOf("recipeId" to "run_cycle_with_soil", "option" to "Cottons")),
            )
        }
        assertEquals(
            listOf("Press Cycle until Cottons is lit", "Press Soil until Heavy is lit", "Hold Start for 3 seconds"),
            a.words.dropLast(1),
        )
    }

    /** fixes.test.ts: a failed model call propagates. */
    @Test
    fun aFailedCallPropagates() {
        val heater = map(listOf(ctl("up", "▲", kind = "arrow_up", group = "temperature")), recipes = listOf(
            Recipe("t", "t", emptyList(), emptyList(), listOf(RecipeStep("press", controlId = "up"))),
        ))
        val failing: AskJson = { _, _, _ -> throw IllegalStateException("offline") }
        assertFailsWith<IllegalStateException> { block { answerGoal(heater, "set it to 22", failing) } }
    }

    @Test
    fun nonsenseTwiceIsCantOrUnclearNeverBlank() {
        val heater = map(listOf(ctl("power", "Power", group = "power")))
        val a = block { answerGoal(heater, "make toast", fakeAsk("nonsense", emptyMap<String, Any>())) }
        assertEquals("none", a.mode)
        assertEquals(listOf(UNCLEAR_LINE, SAFETY_LINE), a.words)
    }

    @Test
    fun jsonDiffSeesDifferences() {
        assertTrue(jsonDiff(jo("a" to 1), jo("a" to 2)) != null)
        assertTrue(jsonDiff(jo("a" to 1), jo("a" to 1, "b" to null)) != null)
        assertEquals(null, jsonDiff(jo("a" to 1.0), jo("a" to 1)))
    }

    @Test
    fun cloudSaidNoneATwoChoiceGoalUsesTheComboRecipe() {
        val m = withComboRecipes(
            map(
                listOf(
                    ctl("cycles", "Cycles", group = "cycle", options = listOf("Heavy", "Normal", "Quick")),
                    ctl("options_left", "Options (Heat Dry / Extended Dry)", group = "option", options = listOf("Heat Dry", "Extended Dry")),
                    ctl("start", "Start", group = "start"),
                ),
                appliance = "dishwasher",
            ),
        )
        var calls = 0
        val ask: AskJson = { _, _, _ -> calls++; if (calls > 1) throw IllegalStateException("compose must not run"); """{"recipeId":"none"}""" }
        val a = block { answerGoal(m, "run a quick cycle with heat dry", ask) }
        assertEquals(1, calls)
        assertEquals("recipe", a.mode)
        assertTrue("comboPick" in a.fired)
        assertEquals(
            listOf("press_until Cycles", "press_until Options (Heat Dry / Extended Dry)", "press Start"),
            labels(m, a),
        )
    }
}
