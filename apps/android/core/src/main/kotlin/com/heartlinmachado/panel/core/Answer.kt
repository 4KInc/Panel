// Port of packages/panel-core/src/answer.ts: the fixed pipelines as suspend functions over an
// injected model call.
//
// Teach 3: recipes (validated, one re-ask, invalid ones dropped).
// Ask: match-and-fill (validated, numbers only from the goal, one re-ask) → expand in code →
//      recipe-mismatch guard → compose fallback if needed (validated, one re-ask, labelled; made-up
//      digits → "Enter …", the goal's time and power typed in) → rules R0–R8 → no steps left →
//      "can't do that" / "couldn't work that out", never a blank list → words.
package com.heartlinmachado.panel.core

import kotlin.coroutines.cancellation.CancellationException
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

/** One model call returning JSON text (the model's raw answer). `system` may be folded into the prompt. */
typealias AskJson = suspend (system: String, prompt: String, schema: JsonObject) -> String

private val TRUNCATION = Js.re("truncat|output limit|max_tokens|maximum.*tokens", ignoreCase = true)

/** The model ran out of output room ("exceeded output limits", "truncated", MAX_TOKENS). */
fun isTruncation(e: Throwable): Boolean = TRUNCATION.containsMatchIn(e.message ?: e.toString())

const val FALLBACK_LABEL = "Suggested steps — check the display."
/** The goal is something this panel doesn't do. */
const val CANT_LINE = "This panel can't do that."

/** The goal names a function no control is: say so, never press something else. */
fun missingLine(fn: String): String = "I couldn't find a $fn button."
/** No steps survived (or the model gave no valid answer). */
const val UNCLEAR_LINE =
    "I couldn't work that out for this panel. Try saying it another way, or pick one of the suggestions."

private val FENCES = Js.re("^```(?:json)?\\s*|\\s*```$")

private fun parse(t: String): JsonElement = parseJson(Js.replaceAll(t, FENCES, ""))

/** The result of [askValid]: the validated value, or null with the last error and last parsed answer. */
data class AskResult(val value: JsonElement?, val reasks: Int, val error: String? = null, val last: JsonElement? = null)

/** Call, validate in code, re-ask once with the reason. */
suspend fun askValid(
    ask: AskJson,
    system: String,
    prompt: String,
    schema: JsonObject,
    validate: (JsonElement) -> String?,
): AskResult {
    var last = ""
    var lastParsed: JsonElement? = null
    for (attempt in 0 until 2) {
        val p = if (attempt == 0) prompt
        else "$prompt\n\nYour previous answer was rejected: $last. Answer again, following the format exactly."
        // A failed call propagates: the caller degrades calmly. A truncated answer is re-asked once.
        val text: String
        try {
            text = ask(system, p, schema)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (attempt == 0 && isTruncation(e)) {
                last = "the answer was too long. Give the steps only, at most $MAX_STEPS"
                continue
            }
            throw e
        }
        val parsed: JsonElement
        try {
            parsed = parse(text)
        } catch (e: Exception) {
            last = "not valid JSON"
            continue
        }
        val err = validate(parsed)
        if (err == null) return AskResult(parsed, attempt)
        last = err
        lastParsed = parsed
    }
    return AskResult(null, 1, last, lastParsed)
}

// ---------- Teach 3 ----------

const val RECIPES_SYSTEM =
    "You write the step-by-step tasks for an appliance's control panel, like its owner's manual. Answer with JSON only."

data class WrittenRecipes(val map: PanelMap, val reasks: Int, val dropped: List<String>, val error: String? = null)

suspend fun writeRecipes(
    map: PanelMap,
    ask: AskJson,
    userTasks: List<String> = emptyList(),
    part: RecipePart? = null,
): WrittenRecipes {
    val r = askValid(ask, RECIPES_SYSTEM, recipesPrompt(map, userTasks, part), recipesSchema(map)) { validateRecipes(map, it) }
    // After a failed re-ask, keep whatever recipes of the last answer can be expanded.
    fun recipesOf(e: JsonElement?): JsonElement? = (e as? JsonObject)?.get("recipes")
    val rawEl = recipesOf(r.value)?.takeIf { it !is JsonNull } ?: recipesOf(r.last)?.takeIf { it !is JsonNull }
    val raw: List<JsonElement> = when (rawEl) {
        null -> emptyList()
        is JsonArray -> rawEl
        // TS calls .map on it and throws.
        else -> throw IllegalStateException("recipes.map is not a function")
    }
    val (kept, dropped) = dropInvalidRecipes(map, cleanRecipesJson(map, raw))
    return WrittenRecipes(withComboRecipes(canonicalizeMap(map.copy(recipes = kept))), r.reasks, dropped, r.error)
}

// ---------- Ask ----------

private fun isCycleChoice(x: Control) =
    x.group == "cycle" && (x.kind == "button" || x.kind == "dial_position") && x.options.isEmpty()

private val ALL_DIGITS = Js.re("^\\d+$")

private val CODE_WORD = Regex("\\b(code|pin|passcode|password|combination)\\b", RegexOption.IGNORE_CASE)
private val BARE_NUMBER = Regex(
    "(?<![\\d:.,])\\d{3,}(?![\\d:.,])(?!\\s*(?:°|%|degrees?\\b|deg\\b|minutes?\\b|mins?\\b|seconds?\\b|secs?\\b|hours?\\b|hrs?\\b|grams?\\b|g\\b|kg\\b|lbs?\\b|pounds?\\b|oz\\b|ml\\b|l\\b|watts?\\b|w\\b|f\\b|c\\b))",
    RegexOption.IGNORE_CASE,
)

/**
 * A code the goal gives to type on the keypad ("enter the code 1234"): a number said to be a code
 * (PIN, password, combination), or one of 4 or more digits with no unit and no colon, when the
 * panel has a key for each of its digits. Null otherwise. (TS goalCode.)
 */
fun goalCode(map: PanelMap, goal: String): String? {
    val keys = map.controls.filter { it.kind == "keypad_digit" }.map { it.label.trim() }.toSet()
    for (m in BARE_NUMBER.findAll(goal)) {
        val n = m.value
        if ((CODE_WORD.containsMatchIn(goal) || n.length >= 4) && n.all { it.toString() in keys }) return n
    }
    return null
}

/**
 * Recipe-mismatch guard: an expanded recipe that presses a cycle the goal didn't name, or leaves
 * out a cycle the goal did name, is the wrong recipe → compose instead. Returns the reason or null.
 */
fun recipeMismatch(map: PanelMap, goal: String, steps: List<Step>): String? {
    val used = steps.map { it.controlId }.toSet()
    val usedLabels = map.controls.filter { it.id in used }.map { it.label }
    val cycles = map.controls.filter(::isCycleChoice)
    fun takesNumber(id: String) = steps.withIndex().any { (i, s) ->
        val next = steps.getOrNull(i + 1)
        s.controlId == id && next != null && (next.action == "enter" || byId(map, next.controlId)?.kind == "keypad_digit")
    }
    val extra = cycles.filter { x ->
        x.id in used && !goalMentions(goal, x.label) && !(takesNumber(x.id) && goalOverlaps(goal, x.label))
    }
    val absent = cycles.filter { x ->
        x.id !in used && goalMentions(goal, x.label) && !usedLabels.any { goalMentions(it, x.label) }
    }
    fun reached(id: String) = steps.filter { it.controlId == id && !it.until.isNullOrEmpty() }.map { (it.until ?: "").lowercase() }
    val wrongOpt = ArrayList<String>()
    val missingOpt = ArrayList<String>()
    for (x in map.controls.filter { it.options.isNotEmpty() }) {
        val all = x.options.filter { optionNamed(map, goal, x, it, used) }.map { it.lowercase() }
        // "More Dry" named also names "Dry": keep only the most specific.
        val named = all.filter { o -> !all.any { p -> p != o && p.contains(o) } }
        if (named.isEmpty()) continue
        val got = reached(x.id).filter { !ALL_DIGITS.containsMatchIn(it) }
        val wrong = got.filter { it !in named }
        if (wrong.isNotEmpty()) wrongOpt.add("${x.label} → ${wrong.joinToString(", ")}")
        for (n in named) {
            val anywhere = steps.any { (it.until ?: "").lowercase() == n }
            if (!anywhere && n !in got) missingOpt.add("$n on ${x.label}")
        }
    }
    val namedControls = map.controls.filter { x ->
        x.group !in listOf("start", "cancel", "keypad") &&
            contentWords(printedName(x.label)).isNotEmpty() &&
            goalMentions(goal, printedName(x.label)) &&
            !usedLabels.any { goalMentions(it, printedName(x.label)) }
    }
    val unnamed = if (namedControls.isNotEmpty() && !namedControls.any { it.id in used }) namedControls.filter { it !in absent }
    else emptyList()
    // A code the goal gives must be typed: a recipe that never touches the keypad is the wrong one.
    val code = goalCode(map, goal)
    val skipsCode = code != null && steps.none { it.action == "enter" || byId(map, it.controlId)?.kind == "keypad_digit" }
    if (extra.isEmpty() && absent.isEmpty() && unnamed.isEmpty() && wrongOpt.isEmpty() && missingOpt.isEmpty() && !skipsCode) return null
    return listOf(
        if (unnamed.isNotEmpty()) "leaves out ${unnamed.joinToString(", ") { printedName(it.label) }} (named)" else "",
        if (extra.isNotEmpty()) "presses ${extra.joinToString(", ") { it.label }} (not asked)" else "",
        if (absent.isNotEmpty()) "leaves out ${absent.joinToString(", ") { it.label }} (asked)" else "",
        if (wrongOpt.isNotEmpty()) "sets ${wrongOpt.joinToString("; ")} (not asked)" else "",
        if (missingOpt.isNotEmpty()) "doesn't reach ${missingOpt.joinToString(", ")} (asked)" else "",
        if (skipsCode) "doesn't enter the code $code (asked)" else "",
    ).filter { it.isNotEmpty() }.joinToString("; ")
}

/** An answer to a goal. */
data class Answer(
    /** "recipe" | "fallback" | "none". */
    val mode: String,
    val recipeId: String?,
    val fill: Fill?,
    val missing: List<String>,
    /** Why a matched recipe was rejected by the guard. */
    val mismatch: String?,
    val rawSteps: List<Step>,
    val steps: List<Step>,
    /** Why there are no steps: "cant" | "unclear" | "missing"; null with steps. */
    val noAnswer: String? = null,
    /** noAnswer "missing": the function the goal names that no control is ("keep warm"). */
    val missingFunction: String? = null,
    /** noAnswer "cant" from code: the job nothing on the appliance does ("dry"), and what to try. */
    val lacks: Lacks? = null,
    /** One short question when a step was dropped instead of guessed. Null when none. */
    val questions: List<AskQuestion>? = null,
    /** Values the goal gave in the other unit, converted to the panel's own (2e). */
    val unitNotes: List<UnitNote>? = null,
    /** Plain-word steps, then the fallback label (if any), then the safety line. */
    val words: List<String>,
    val fired: List<String>,
    val reasks: Int,
    val error: String? = null,
    /** answerGoal: the goal's parts (split in code). Null from [answerOne]. */
    val parts: List<String>? = null,
)

fun Answer.toJson(): JsonObject = jo(
    "mode" to mode,
    "parts" to opt(parts),
    "recipeId" to recipeId,
    "fill" to fill?.json,
    "missing" to missing,
    "mismatch" to mismatch,
    "rawSteps" to rawSteps.map { it.toJson() },
    "steps" to steps.map { it.toJson() },
    "noAnswer" to noAnswer,
    "missingFunction" to opt(missingFunction),
    "lacks" to opt(lacks?.toJson()),
    "questions" to opt(questions?.map { it.toJson() }),
    "unitNotes" to opt(unitNotes?.map { jo("shown" to it.shown, "asked" to it.asked) }),
    "words" to words,
    "fired" to fired,
    "reasks" to reasks,
    "error" to opt(error),
)

/** Answer one goal (no splitting). */
/** A combo recipe picked in code, and its fill (TS `comboPick`'s return value). */
data class ComboPick(val recipe: Recipe, val fill: Fill) {
    fun toJson(): JsonObject = jo("recipe" to recipe.toJson(), "fill" to fill.json)
}

/**
 * A two-choice goal ("run a quick cycle with heat dry") when the model picked no saved task: the one
 * code-written combo recipe whose cycle button and option button each have exactly one choice the
 * goal names. Decided in code, so it is the same on the device and in the cloud. Null unless exactly
 * one combo fits. Port of answer.ts `comboPick`.
 */
fun comboPick(map: PanelMap, goal: String): ComboPick? {
    val hits = ArrayList<ComboPick>()
    for (recipe in comboRecipes(map)) {
        val cy = recipe.steps.getOrNull(0)?.controlId
        val ex = recipe.steps.getOrNull(1)?.controlId
        fun named(id: String?): List<RecipeOption> {
            val x = if (id != null) byId(map, id) else null
            return if (x != null) recipe.options.filter { it.controlId == id && optionNamed(map, goal, x, it.label) } else emptyList()
        }
        val cycle = named(cy)
        val extra = named(ex)
        if (cycle.size == 1 && extra.size == 1)
            hits.add(ComboPick(recipe, Fill(jo("recipeId" to recipe.id, "option" to cycle[0].label))))
    }
    return if (hits.size == 1) hits[0] else null
}

suspend fun answerOne(map: PanelMap, asked: String, ask: AskJson, toggles: RuleToggles = emptyMap()): Answer {
    // The panel keeps its own units: a value in the other unit is converted first, and said (2e).
    val units = convertGoalUnits(map, asked)
    val goal = units.goal
    var mode = "none"
    var recipeId: String? = null
    var fill: Fill? = null
    var missing: List<String> = emptyList()
    var mismatch: String? = null
    var rawSteps: List<Step> = emptyList()
    val fired = ArrayList<String>()
    var reasks = 0
    var error: String? = null
    var composedNothing = false
    // Controls without the Scan's roles (an old map) use word checks: said in the log.
    if (usesWordFallback(map)) fired.add("word fallback: controls without roles")
    // The goal asks for a job nothing on this appliance does ("quick dry" on a washer): can't-do,
    // naming the job, never a stand-in program. Decided in code, before any model call.
    lacksFunction(map, goal)?.let { l ->
        return Answer(
            mode = "none", recipeId = null, fill = null, missing = emptyList(), mismatch = null,
            rawSteps = emptyList(), steps = emptyList(), noAnswer = "cant", lacks = l,
            words = answerWords(map, emptyList(), "none", "cant", lacks = l),
            fired = fired + "can't: no ${l.fn}", reasks = 0,
        )
    }
    // The goal names a function no control is: no answer, never Power or Start as a stand-in.
    val absent = missingFunction(map, goal)
    // Learned words and the safety floor joined: logged when the floor changed the learned answer.
    if ((absent != null) != (missingByLearned(map, goal) != null)) fired.add("safety floor: missing button")
    if (absent != null) {
        return Answer(
            mode = "none", recipeId = null, fill = null, missing = emptyList(), mismatch = null,
            rawSteps = emptyList(), steps = emptyList(), noAnswer = "missing", missingFunction = absent,
            words = answerWords(map, emptyList(), "none", "missing", missingFn = absent),
            fired = fired + "no control for the named function", reasks = 0,
        )
    }
    // A two-button hold the goal asks for ("lock the controls"): both buttons, decided in code.
    pairHold(map, goal)?.let { pair ->
        return Answer(
            mode = "recipe", recipeId = null, fill = null, missing = emptyList(), mismatch = null,
            rawSteps = listOf(pair), steps = listOf(pair), noAnswer = null,
            words = answerWords(map, listOf(pair), "recipe", null),
            fired = fired + "two-button hold", reasks = 0,
        )
    }
    // A goal on a named arrow pair ("set the fridge to 36 degrees", "make the freezer colder").
    stepperAnswer(map, goal)?.let { stepped ->
        if (stepperMatch(map, goal)?.floor == true) fired.add("safety floor: arrow pair")
        val n = noteUnits(stepped, units.notes)
        val w = answerWords(map, n.steps, "recipe", null)
        return Answer(
            mode = "recipe", recipeId = null, fill = null, missing = emptyList(), mismatch = null,
            rawSteps = stepped, steps = n.steps, noAnswer = null,
            unitNotes = units.notes.takeIf { it.isNotEmpty() },
            words = if (n.unplaced.isNotEmpty()) w.take(n.steps.size) + n.unplaced.map(::unitLine) + w.drop(n.steps.size) else w,
            fired = fired + "arrow pair the goal names", reasks = 0,
        )
    }
    // A goal that only says what kind of job ("wash my clothes"): one short question, never a guess.
    vagueQuestion(map, goal)?.let { q ->
        return Answer(
            mode = "none", recipeId = null, fill = null, missing = emptyList(), mismatch = null,
            rawSteps = emptyList(), steps = emptyList(), noAnswer = null, questions = listOf(q),
            words = answerWords(map, emptyList(), "none", null, emptyList(), listOf(q)),
            fired = fired + "vague goal: one question", reasks = 0,
        )
    }
    if (map.recipes.isNotEmpty()) {
        val m = askValid(ask, MATCH_SYSTEM, matchPrompt(map, goal), matchSchema(map)) { validateFill(map, it, goal) ?: timePickProblem(map, goal, it) }
        reasks += m.reasks
        // After a failed re-ask over made-up numbers only, keep the pick and drop those numbers.
        val picked: JsonObject? = (m.value as? JsonObject)
            ?: if (Js.truthy(m.last) && validateFill(map, m.last) == null && (isNone(m.last) || timePickProblem(map, goal, m.last) == null)) sanitizeFill(m.last as JsonObject, goal) else null
        fill = picked?.let { Fill(sanitizeFill(usedFill(map, it), goal)) }
        val rid = fill?.json?.get("recipeId")
        val recipe = if (fill != null && !(rid is JsonPrimitive && rid.isString && rid.content == "none")) {
            map.recipes.find { rid is JsonPrimitive && rid.isString && it.id == rid.content }
        } else null
        if (recipe != null && fill != null) {
            val e = expandRecipe(map, recipe, fill, goal)
            recipeId = recipe.id
            missing = e.missing
            mismatch = if (e.steps.isNotEmpty()) recipeMismatch(map, goal, e.steps) else null
            if (e.missing.isEmpty() && e.steps.isNotEmpty() && mismatch == null) {
                mode = "recipe"
                rawSteps = e.steps
            }
        }
    }
    // No saved task fit (the model said "none" or gave no valid pick): a two-choice goal still uses
    // the panel's combo recipe before composing from the buttons.
    val fillId = fill?.json?.get("recipeId")
    if (mode == "none" && (fill == null || (fillId is JsonPrimitive && fillId.isString && fillId.content == "none"))) {
        val pick = comboPick(map, goal)
        if (pick != null) {
            val e = expandRecipe(map, pick.recipe, pick.fill, goal)
            val mm = if (e.steps.isNotEmpty()) recipeMismatch(map, goal, e.steps) else null
            if (e.missing.isEmpty() && e.steps.isNotEmpty() && mm == null) {
                mode = "recipe"
                recipeId = pick.recipe.id
                fill = pick.fill
                rawSteps = e.steps
                fired.add("comboPick")
            }
        }
    }
    if (mode == "none") {
        val c = askValid(ask, COMPOSE_SYSTEM, composePrompt(map, goal), composeSchema(map)) { validateCompose(map, it) ?: timelessCompose(map, goal, it) }
        reasks += c.reasks
        val v = c.value as? JsonObject
        val composed = (v?.get("steps") as? JsonArray)?.map { it as? JsonObject ?: JsonObject(emptyMap()) }
        val possible = (v?.get("possible") as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull
        if (v != null && (possible == false || composed.isNullOrEmpty())) {
            composedNothing = true
        } else if (v != null && composed != null) {
            mode = "fallback"
            val fixed = fixComposedNumbers(
                map,
                goal,
                composed.map { s ->
                    val times = Js.number(s["times"])
                    Step(
                        controlId = s.str("controlId") ?: "",
                        action = s.str("action") ?: "",
                        times = if (times != null && times > 1) times.toInt() else null,
                    )
                },
            )
            rawSteps = fixed.steps
            fired.addAll(fixed.fired)
        } else {
            error = c.error ?: "no valid answer"
        }
    }
    val r = applyRules(map, goal, rawSteps, toggles)
    var steps = r.steps.filter { byId(map, it.controlId) != null } // never show a made-up control
    fired.addAll(r.fired)
    // A named function is pressed with its own button, never a stand-in.
    val own = noSubstitute(map, goal, steps)
    steps = withPairs(map, own.steps)
    fired.addAll(own.fired)
    val questions = r.questions?.takeIf { it.isNotEmpty() }
    // Said where the value appears ("until the display shows 20 °C (68 °F)"), else on its own line.
    val noted = noteUnits(steps, units.notes)
    steps = noted.steps
    // An answer that only types an unknown amount and presses Start or Cancel, for a goal that
    // shares no word with this panel, is not an answer: the panel can't do it.
    if (steps.isNotEmpty() && genericOnly(map, steps) && !panelSpeaks(map, goal)) {
        fired.add("only generic steps for a goal this panel doesn't mention")
        steps = emptyList()
        composedNothing = true
    }
    var noAnswer: String? = null
    if (steps.isEmpty()) {
        if (mode != "none") fired.add("no steps left after the rules")
        mode = "none"
        // Never "can't" for a goal that names what a control sets (the fridge's own arrows).
        // "Can't" only when nothing on the panel is called or offers what the goal names.
        // Both checks must agree nothing matches: the learned words and the safety floor's.
        val step = stepperMatch(map, goal)
        noAnswer = if (composedNothing && !panelMatches(map, goal) && step == null) "cant" else "unclear"
        if (composedNothing && !panelMatches(map, goal) && step?.floor == true) fired.add("safety floor: not can't-do")
    }
    return Answer(
        mode = mode,
        recipeId = recipeId,
        fill = fill,
        missing = missing,
        mismatch = mismatch,
        rawSteps = rawSteps,
        steps = steps,
        noAnswer = noAnswer,
        questions = questions,
        unitNotes = units.notes.takeIf { it.isNotEmpty() },
        words = answerWords(map, steps, mode, noAnswer, emptyList(), questions ?: emptyList()).let { w ->
            if (steps.isNotEmpty() && noted.unplaced.isNotEmpty())
                w.take(steps.size) + noted.unplaced.map(::unitLine) + w.drop(steps.size)
            else w
        },
        fired = fired,
        reasks = reasks,
        error = error,
    )
}

/** Every step is an "Enter …" or a Start / Cancel press: nothing specific to the goal. */
private fun genericOnly(map: PanelMap, steps: List<Step>): Boolean = steps.all { s ->
    if (s.action == "enter") true
    else byId(map, s.controlId)?.group.let { it == "start" || it == "cancel" }
}

private val NON_ALNUM_SPLIT = Js.re("[^a-z0-9]+")

/** Does the goal share a word with anything on this panel (labels, jobs, options, saved tasks)? */
private fun panelSpeaks(map: PanelMap, goal: String): Boolean {
    val g = contentWords(goal)
    val vocab = listOf(map.appliance) +
        map.controls.flatMap { c -> namesOf(c) + c.function + c.options } +
        map.recipes.map { it.goal }
    if (vocab.any { t -> contentWords(t).any { it in g } }) return true
    // Short labels ("A", "Hi") count when the goal uses the whole label as a word.
    val words = Js.split(goal.lowercase(), NON_ALNUM_SPLIT).toSet()
    return map.controls.any { printedName(it.label).lowercase() in words }
}

/**
 * The answer as read aloud: each step says the English name and, when the printed text is in
 * another language or script, where to look. The other lines are read as shown.
 */
fun spokenWords(map: PanelMap, steps: List<Step>, words: List<String>): List<String> =
    words.mapIndexed { i, w -> steps.getOrNull(i)?.let { stepWords(map, it, "speech") } ?: w }

/** Plain-word steps, then the fallback label or the no-answer line, then the safety line. */
private fun answerWords(
    map: PanelMap,
    steps: List<Step>,
    mode: String,
    noAnswer: String?,
    failed: List<String> = emptyList(),
    questions: List<AskQuestion> = emptyList(),
    missingFn: String? = null,
    lacks: Lacks? = null,
    lacking: Map<String, Lacks> = emptyMap(),
): List<String> {
    fun doesnt(l: Lacks) = listOf(lacksLine(map.appliance, l)) + (l.spin?.let { listOf(spinLine(it)) } ?: emptyList())
    return steps.map { stepWords(map, it) } +
        questions.map { it.text } +
        failed.flatMap { p -> lacking[p]?.let { doesnt(it) } ?: listOf("I couldn't work out \"$p\".") } +
        (if (mode == "fallback") listOf(FALLBACK_LABEL) else emptyList()) +
        when (noAnswer) {
            "cant" -> lacks?.let { doesnt(it) } ?: listOf(CANT_LINE)
            "unclear" -> listOf(UNCLEAR_LINE)
            "missing" -> listOf(missingLine(missingFn ?: ""))
            else -> emptyList()
        } +
        safetyLine(map, steps)
}

/**
 * Ask for one goal. A goal with several instructions is split in code into up to 3 ordered parts;
 * each part is matched or composed on its own and the steps are joined in order.
 */
suspend fun answerGoal(map0: PanelMap, goal: String, ask: AskJson, toggles: RuleToggles = emptyMap()): Answer {
    // Arrow pairs named after what they set ("Freezer ▲"), on maps saved before this too.
    val map = namedArrows(map0)
    val parts = splitGoal(goal)
    if (parts.size == 1) return withSuperlative(map, goal, answerOne(map, goal, ask, toggles)).copy(parts = parts)
    val answers = ArrayList<Answer>()
    for (p in parts) answers.add(withSuperlative(map, p, answerOne(map, p, ask, toggles)))
    val ok = answers.filter { it.mode != "none" }
    val mode = if (ok.isEmpty()) "none" else if (answers.all { it.mode == "recipe" }) "recipe" else "fallback"
    val steps = answers.flatMap { it.steps }
    // One question per control across the parts.
    val all = answers.flatMap { it.questions ?: emptyList() }
    val questions = all.filterIndexed { i, q -> q.controlId.isNullOrEmpty() || all.indexOfFirst { it.controlId == q.controlId } == i }
    val failed = parts.filterIndexed { i, _ -> answers.getOrNull(i)?.mode == "none" }
    val errors = answers.mapNotNull { it.error }.filter { it.isNotEmpty() }
    val absent = answers.firstOrNull { it.noAnswer == "missing" }?.missingFunction
    // A part asking for a job the appliance doesn't do is said as that ("This washer doesn't dry.").
    val lacking = LinkedHashMap<String, Lacks>()
    parts.forEachIndexed { i, p -> answers.getOrNull(i)?.lacks?.let { lacking[p] = it } }
    val lacks = answers.firstOrNull { it.lacks != null }?.lacks
    val noAnswer = when {
        mode != "none" -> null
        absent != null -> "missing"
        answers.all { it.noAnswer == "cant" } -> "cant"
        else -> "unclear"
    }
    return Answer(
        mode = mode,
        parts = parts,
        recipeId = answers.joinToString(" + ") { it.recipeId ?: "-" },
        fill = answers.find { it.fill != null }?.fill,
        missing = answers.flatMap { it.missing },
        mismatch = answers.mapNotNull { it.mismatch }.filter { it.isNotEmpty() }.joinToString(" | ").ifEmpty { null },
        rawSteps = answers.flatMap { it.rawSteps },
        steps = steps,
        noAnswer = noAnswer,
        fired = LinkedHashSet(answers.flatMap { it.fired }).toList(),
        reasks = answers.sumOf { it.reasks },
        words = answerWords(
            map, steps, mode, noAnswer, if (mode == "none") emptyList() else failed, questions, absent,
            if (noAnswer == "cant") lacks else null, lacking,
        ),
        missingFunction = if (noAnswer == "missing") absent else null,
        lacks = if (lacks != null && (noAnswer == "cant" || mode != "none")) lacks else null,
        questions = questions.ifEmpty { null },
        error = errors.ifEmpty { null }?.joinToString(" | "),
    )
}

/**
 * The person tapped a choice for a question: add that dial step where it belongs (right after
 * Power) and drop the question. A choice that isn't one of the printed positions changes nothing.
 */
fun chooseAnswer(map: PanelMap, answer: Answer, index: Int, choice: String): Answer {
    val q = answer.questions?.getOrNull(index)
    if (q == null || q.controlId.isNullOrEmpty() || q.choices?.contains(choice) != true || byId(map, q.controlId) == null) {
        return answer
    }
    val spot = dialSpot(map, answer.steps)
    val steps = answer.steps.subList(0, spot) + Step(q.controlId, "turn_to", until = choice) +
        answer.steps.subList(spot, answer.steps.size)
    val questions = answer.questions.filterIndexed { i, _ -> i != index }
    val mode = if (answer.mode == "none") "fallback" else answer.mode
    return answer.copy(
        steps = steps,
        mode = mode,
        noAnswer = null,
        questions = questions.ifEmpty { null },
        words = answerWords(map, steps, mode, null, emptyList(), questions),
    )
}

/** A fill that picked no saved task. */
private fun isNone(f: JsonElement?): Boolean =
    ((f as? JsonObject)?.get("recipeId") as? JsonPrimitive)?.let { it.isString && it.content == "none" } == true

private val SUPERLATIVE = Js.re("\\b(highest|lowest|max|maximum|min|minimum|fastest|slowest|strongest|quietest|turbo)\\b", ignoreCase = true)
private val SUPERLATIVE_LOW = Js.re("\\b(lowest|min|minimum|slowest|quietest)\\b", ignoreCase = true)
private val ON_OFF_FN = Js.re("\\b(on/off|on or off|turn on|turn off|start|pause)\\b")
private val LEVEL_WORDS = Js.re("\\b(speed|speeds|level|levels|intensity|strength)\\b")
private val FAN_WORD = Js.re("\\bfan\\b")
private val LEVEL_LIGHT = Js.re("\\b(speed|level|fan)\\b", ignoreCase = true)

/**
 * A button that steps through levels each press (fan speed, power level, intensity), not one
 * that turns something on or off.
 */
fun cyclesLevels(c: Control): Boolean {
    if (c.kind != "button") return false
    val fn = c.function.lowercase()
    if (ON_OFF_FN.containsMatchIn(fn)) return false
    val text = "${c.label} ${c.meaning ?: ""} $fn ${c.group}".lowercase()
    return LEVEL_WORDS.containsMatchIn(text) || FAN_WORD.containsMatchIn("${c.label} ${c.meaning ?: ""}".lowercase())
}

/** The lights that show a cycling button's level (two or more), e.g. four fan-speed dots. */
private fun levelLights(map: PanelMap, c: Control): Int = map.controls.count { x ->
    x.id != c.id && x.statusLight == true &&
        (x.group == c.group || LEVEL_LIGHT.containsMatchIn("${x.label} ${x.meaning ?: ""} ${x.function}"))
}

/**
 * "Highest fan speed" on a button that cycles levels: never a single press. "Press Fan until the
 * highest (lowest) setting is shown", or "until the last light is lit" when level lights show it.
 */
fun superlativeSteps(map: PanelMap, goal: String, steps: List<Step>): List<Step> {
    if (!SUPERLATIVE.containsMatchIn(goal)) return steps.toList()
    val low = SUPERLATIVE_LOW.containsMatchIn(goal)
    return steps.map { s ->
        val c = byId(map, s.controlId)
        if (s.action != "press" || c == null || !cyclesLevels(c)) return@map s
        val until = when {
            low -> SUPERLATIVE_UNTIL.getValue("lowest")
            levelLights(map, c) >= 2 -> SUPERLATIVE_UNTIL.getValue("lastLight")
            else -> SUPERLATIVE_UNTIL.getValue("highest")
        }
        Step(controlId = s.controlId, action = "press_until", until = until)
    }
}

private fun withSuperlative(map: PanelMap, goal: String, a: Answer): Answer {
    val steps = superlativeSteps(map, goal, a.steps)
    if (steps.withIndex().all { (i, s) -> s === a.steps.getOrNull(i) }) return a
    return a.copy(steps = steps, words = answerWords(map, steps, a.mode, a.noAnswer, emptyList(), a.questions ?: emptyList(), a.missingFunction))
}
