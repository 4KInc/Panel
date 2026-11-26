// Port of packages/panel-core/src/recipes.ts: parameterised recipes written from the corrected
// map (Teach 3), in 3 parts; validation; and the code-written cycle + option combo recipes.
package com.heartlinmachado.panel.core

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject

/** 5f: recipes are written in 3 parallel parts of about 5 each. `id`: programs | settings | extras. */
data class RecipePart(val id: String, val focus: String)

val RECIPE_PARTS: List<RecipePart> = listOf(
    RecipePart(
        "programs",
        "the main programs, cycles or modes, and how to start, pause and stop them (the most common everyday uses)",
    ),
    RecipePart(
        "settings",
        "setting a time, temperature, power level, number or printed option, and changing a setting",
    ),
    RecipePart(
        "extras",
        "the extra functions: hold functions, locks, display, sound, clock, reset and any printed function the other two kinds don't cover",
    ),
)

/** The owner's tasks dealt round-robin across the parts, so each one is asked for exactly once. */
fun tasksForPart(userTasks: List<String>, part: RecipePart): List<String> {
    val i = RECIPE_PARTS.indexOfFirst { it.id == part.id }
    return userTasks.filterIndexed { n, _ -> n % RECIPE_PARTS.size == i }
}

private val SPACES = Js.re("\\s+")

/** Merge the parts' recipes: first one wins on a repeated id or goal, then the combo recipes are added once. */
fun mergeRecipeParts(map: PanelMap, parts: List<List<Recipe>>): PanelMap {
    val ids = HashSet<String>()
    val goals = HashSet<String>()
    val recipes = ArrayList<Recipe>()
    for (list in parts) for (r in list) {
        val goal = Js.trim(Js.replaceAll(r.goal.lowercase(), SPACES, " "))
        if (r.id in ids || goal in goals) continue
        ids.add(r.id)
        goals.add(goal)
        recipes.add(r)
    }
    return withComboRecipes(map.copy(recipes = recipes))
}

fun recipesPrompt(map: PanelMap, userTasks: List<String> = emptyList(), part: RecipePart? = null): String {
    val lines = ArrayList<String>()
    lines.add("Appliance: ${map.appliance}")
    lines.add(
        "Display now shows: ${map.display.currentValue?.let { Js.num(it) } ?: "no number"}" +
            if (!map.display.unit.isNullOrEmpty()) " ${map.display.unit}" else "",
    )
    lines.add("Controls (id | label | kind | group | function | press/hold | hold function | options):")
    for (c in map.controls) {
        val hs = c.holdSeconds
        lines.add(
            "${c.id} | ${nameForModel(c)} | ${c.kind} | ${c.group} | ${c.function} | ${c.pressMode}" +
                (if (hs != null && hs != 0.0 && !hs.isNaN()) " ${Js.num(hs)}s" else "") +
                " | ${c.holdFunction ?: "-"} | ${c.options.joinToString(", ").ifEmpty { "-" }}",
        )
    }
    lines.add("")
    lines.add(
        if (part != null) "Write about 5 common tasks people do with this appliance as PARAMETERISED recipes, the way its owner's manual would. This part covers ${part.focus}; other parts cover the rest, so stay on this kind of task (fewer is fine if the panel has fewer)."
        else "Write 10–15 common tasks people do with this appliance as PARAMETERISED recipes, the way its owner's manual would.",
    )
    if (userTasks.isNotEmpty()) {
        lines.add("Include a recipe for each of these tasks the owner said they do: ${userTasks.joinToString("; ")}.")
    }
    lines.addAll(
        listOf(
            "- id: short snake_case. goal: plain words with {placeholders} for parameters, e.g. \"cook for {minutes} min {seconds} s\".",
            "- params: which of minutes, seconds, power, temperature, count, option the recipe needs.",
            "- options: when a recipe takes {option}, list each option label and the control that selects it.",
            "- steps, each with an action:",
            "  - press controlId (a single press); hold controlId with seconds (only for a hold function or a control that must be held);",
            "  - enter_time: type {minutes} and {seconds} on the keypad; enter_number with param: type a number on the keypad;",
            "  - set_number with param, upId and downId: use the arrows until the display shows the number;",
            "  - choose with param option: press or turn the control for the chosen option;",
            "  - press_until with controlId and until: for a button that steps through printed options (it has options), press it until that option's light is lit (until = the option, or \"{option}\"). Never a fixed number of presses for such a button: the starting light varies.",
            "- Include Power first only if the appliance needs it to wake up. End with start if needed.",
            "- A task that switches a toggle presses it ONCE. Never press a cycle button for a cycle the task doesn't name.",
            "- required: true on a step the appliance needs even when the person doesn't mention that control (e.g. a Level step the cycle can't run without); otherwise leave it out. Steps for settings the task doesn't name are dropped.",
            "- Use only control ids from the list.",
            "- Combinations of a cycle button and an option button (cycle + option) are added by the app: don't write them.",
        ),
    )
    return lines.joinToString("\n")
}

fun recipesSchema(map: PanelMap): JsonObject {
    val ids = map.controls.map { it.id }
    return jo(
        "type" to "object",
        "properties" to jo(
            "recipes" to jo(
                "type" to "array",
                "items" to jo(
                    "type" to "object",
                    "properties" to jo(
                        "id" to jo("type" to "string"),
                        "goal" to jo("type" to "string"),
                        "params" to jo("type" to "array", "items" to jo("type" to "string", "enum" to PARAMS)),
                        "options" to jo(
                            "type" to "array",
                            "items" to jo(
                                "type" to "object",
                                "properties" to jo(
                                    "label" to jo("type" to "string"),
                                    "controlId" to jo("type" to "string", "enum" to ids),
                                ),
                                "required" to listOf("label", "controlId"),
                            ),
                        ),
                        "steps" to jo(
                            "type" to "array",
                            "items" to jo(
                                "type" to "object",
                                "properties" to jo(
                                    "action" to jo("type" to "string", "enum" to RECIPE_ACTIONS),
                                    "controlId" to jo("type" to "string", "enum" to ids),
                                    "upId" to jo("type" to "string", "enum" to ids),
                                    "downId" to jo("type" to "string", "enum" to ids),
                                    "param" to jo("type" to "string", "enum" to PARAMS),
                                    "seconds" to jo("type" to "integer"),
                                    "until" to jo("type" to "string"),
                                    "required" to jo("type" to "boolean"),
                                ),
                                "required" to listOf("action"),
                            ),
                        ),
                    ),
                    "required" to listOf("id", "goal", "params", "options", "steps"),
                ),
            ),
        ),
        "required" to listOf("recipes"),
    )
}

/** Drop recipe steps that reference unknown ids; de-duplicate recipe ids. */
fun cleanRecipes(map: PanelMap, recipes: List<Recipe>): List<Recipe> = cleanRecipesWithIds(map, recipes.map { it to it.id })

/** The model's raw recipes (JSON) → cleaned recipes; ids as TS writes them ("undefined_2" for a missing id). */
internal fun cleanRecipesJson(map: PanelMap, raw: List<JsonElement>): List<Recipe> = cleanRecipesWithIds(
    map,
    raw.map { e ->
        if (e is JsonNull) throw IllegalStateException("Cannot read properties of null (reading 'id')")
        val id = (e as? JsonObject)?.get("id")
        recipeFromJson(e) to Js.str(id)
    },
)

private fun cleanRecipesWithIds(map: PanelMap, recipes: List<Pair<Recipe, String>>): List<Recipe> {
    val ids = map.controls.map { it.id }.toSet()
    val seen = HashSet<String>()
    return recipes.map { (r, rawId) ->
        var id = r.id.ifEmpty { "task" }
        var n = 2
        while (id in seen) id = "${rawId}_${n++}"
        seen.add(id)
        r.copy(
            id = id,
            options = r.options.filter { it.controlId in ids },
            steps = r.steps.filter { s ->
                (s.controlId.isNullOrEmpty() || s.controlId in ids) &&
                    (s.upId.isNullOrEmpty() || s.upId in ids) &&
                    (s.downId.isNullOrEmpty() || s.downId in ids)
            },
        )
    }.filter { it.steps.isNotEmpty() }
}

/** Why a recipe can't be expanded on the device, or null. */
fun recipeProblem(map: PanelMap, r: Recipe): String? {
    fun kind(id: String?) = map.controls.find { it.id == id }?.kind
    for (s in r.steps) {
        if (s.action == "set_number") {
            if (s.param.isNullOrEmpty()) return "${r.id}: set_number has no param"
            if (kind(s.upId) != "arrow_up" && kind(s.downId) != "arrow_down") {
                return "${r.id}: set_number needs upId (an arrow_up control) and downId (an arrow_down control)"
            }
        }
        if ((s.action == "press" || s.action == "hold" || s.action == "press_until") && kind(s.controlId) == null) {
            return "${r.id}: ${s.action} needs a controlId from the list"
        }
        if (s.action == "press_until" && s.until.isNullOrEmpty() && s.param != "option") return "${r.id}: press_until needs until"
    }
    return null
}

/** Validation for the recipes call (null = good). */
fun validateRecipes(map: PanelMap, out: JsonElement?): String? {
    val recipes = (out as? JsonObject)?.get("recipes") as? JsonArray ?: return "recipes missing"
    if (recipes.isEmpty()) return "no recipes"
    val problems = recipes.mapNotNull {
        // TS reads `steps` of a null entry and throws.
        if (it is JsonNull) throw IllegalStateException("Cannot read properties of null (reading 'steps')")
        recipeProblem(map, recipeFromJson(it))
    }
    return if (problems.isNotEmpty()) problems.joinToString("; ") else null
}

data class DroppedRecipes(val kept: List<Recipe>, val dropped: List<String>)

/** After the one re-ask: keep the recipes that can be expanded, drop the rest. */
fun dropInvalidRecipes(map: PanelMap, recipes: List<Recipe>): DroppedRecipes {
    val kept = ArrayList<Recipe>()
    val dropped = ArrayList<String>()
    for (r in recipes) if (recipeProblem(map, r) == null) kept.add(r) else dropped.add(r.id)
    return DroppedRecipes(kept, dropped)
}

private fun isSelector(c: Control) = c.kind == "button" && c.options.size > 1 && c.statusLight != true && c.holdUnknown != true

private val SLUG_RUN = Js.re("[^a-z0-9]+")
private val SLUG_EDGE = Js.re("^_+|_+$")
private fun slugOf(s: String) = Js.replaceAll(Js.replaceAll(s.lowercase(), SLUG_RUN, "_"), SLUG_EDGE, "")

/** Parameterised combo recipes, one per cycle selector × option selector: "run {option} with <option>". */
fun comboRecipes(map: PanelMap): List<Recipe> {
    val cycles = map.controls.filter { isSelector(it) && it.group == "cycle" }
    val extras = map.controls.filter { isSelector(it) && it.group == "option" }
    val starts = map.controls.filter { it.group == "start" && it.statusLight != true }
    val start = if (starts.size == 1) starts[0] else null
    val out = ArrayList<Recipe>()
    for (cy in cycles) for (ex in extras) {
        out.add(
            Recipe(
                id = "run_${slugOf(cy.id)}_with_${slugOf(ex.id)}",
                goal = "run a {option} cycle with ${ex.options.joinToString(" or ")}",
                params = listOf("option"),
                options = cy.options.map { RecipeOption(it, cy.id) } + ex.options.map { RecipeOption(it, ex.id) },
                steps = listOfNotNull(
                    RecipeStep(action = "press_until", controlId = cy.id, until = "{option}"),
                    RecipeStep(action = "press_until", controlId = ex.id, until = "{option}"),
                    start?.let {
                        if (it.pressMode == "hold") RecipeStep(action = "hold", controlId = it.id, seconds = it.holdSeconds ?: 3.0)
                        else RecipeStep(action = "press", controlId = it.id)
                    },
                ),
            ),
        )
    }
    return out
}

/** The map's recipes plus any combo recipes it lacks (by id). Safe to run on a saved map. */
fun withComboRecipes(map: PanelMap): PanelMap {
    val have = map.recipes.map { it.id }.toSet()
    val add = comboRecipes(map).filter { it.id !in have }
    return if (add.isNotEmpty()) map.copy(recipes = map.recipes + add) else map
}
