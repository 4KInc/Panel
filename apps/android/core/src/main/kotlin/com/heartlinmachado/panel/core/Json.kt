// JSON conversion for the types of packages/panel-core/src/types.ts (and the outputs of
// rules.ts, steps.ts, match.ts, map.ts, answer.ts). Output drops absent fields the way
// JSON.stringify drops `undefined`, and keeps fields the TS sets to an explicit `null`.
package com.heartlinmachado.panel.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

// ---------- building ----------

/** A JSON number the way JS writes it: 3, not 3.0. */
fun jsonNumber(d: Double): JsonPrimitive =
    if (Js.isInteger(d) && Math.abs(d) < 9.0e15) JsonPrimitive(d.toLong()) else JsonPrimitive(d)

/** Any Kotlin value as JSON: String, Number, Boolean, List, Map, JsonElement; null → JSON null. */
fun toJsonValue(v: Any?): JsonElement = when (v) {
    null -> JsonNull
    is JsonElement -> v
    is String -> JsonPrimitive(v)
    is Boolean -> JsonPrimitive(v)
    is Int -> JsonPrimitive(v)
    is Long -> JsonPrimitive(v)
    is Double -> jsonNumber(v)
    is Number -> jsonNumber(v.toDouble())
    is List<*> -> JsonArray(v.map(::toJsonValue))
    is Map<*, *> -> JsonObject(v.entries.associate { (k, x) -> k as String to toJsonValue(x) })
    else -> error("not JSON: $v")
}

/** A JSON object from pairs; pairs whose value is [Omit] are left out (TS `undefined`). */
fun jo(vararg pairs: Pair<String, Any?>): JsonObject {
    val m = LinkedHashMap<String, JsonElement>()
    for ((k, v) in pairs) if (v !== Omit) m[k] = toJsonValue(v)
    return JsonObject(m)
}

/** Marker for an absent field in [jo]. */
internal object Omit

/** `v ?: Omit`: null means the field is absent. */
internal fun opt(v: Any?): Any = v ?: Omit

// ---------- reading ----------

internal fun JsonElement?.obj(): JsonObject? = this as? JsonObject
internal fun JsonObject.str(k: String): String? = (this[k] as? JsonPrimitive)?.takeIf { it.isString }?.content
internal fun JsonObject.num(k: String): Double? = Js.number(this[k])
internal fun JsonObject.bool(k: String): Boolean? = (this[k] as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull
internal fun JsonObject.arr(k: String): JsonArray? = this[k] as? JsonArray
internal fun JsonObject.strings(k: String): List<String>? =
    arr(k)?.mapNotNull { (it as? JsonPrimitive)?.takeIf { p -> p.isString }?.content }

private val PARSER = Json { }

/** Parse JSON text (throws on bad JSON, like JSON.parse). */
fun parseJson(text: String): JsonElement = PARSER.parseToJsonElement(text)

// ---------- Box / Control ----------

fun Box.toJson(): JsonObject = jo("x" to x, "y" to y, "w" to w, "h" to h)

fun boxFromJson(e: JsonElement?): Box {
    val o = e.obj() ?: return Box(0.0, 0.0, 0.0, 0.0)
    return Box(o.num("x") ?: 0.0, o.num("y") ?: 0.0, o.num("w") ?: 0.0, o.num("h") ?: 0.0)
}

fun Control.toJson(): JsonObject = jo(
    "id" to id,
    "label" to label,
    "kind" to kind,
    "group" to group,
    "function" to function,
    "box" to box.toJson(),
    "pressMode" to pressMode,
    "holdSeconds" to holdSeconds,
    "holdFunction" to holdFunction,
    "options" to options,
    "isIconOnly" to isIconOnly,
    "confidence" to confidence,
    "mergedOrUncertain" to mergedOrUncertain,
    "dial" to opt(dial),
    "confirmed" to opt(confirmed),
    "holdUnknown" to opt(holdUnknown),
    "statusLight" to opt(statusLight),
    "holdWith" to opt(holdWith),
    "addsSeconds" to (if (hasAddsSeconds) addsSeconds else Omit),
    "printedText" to opt(printedText),
    "language" to opt(language),
    "meaning" to opt(meaning),
    "icon" to opt(icon),
    "printedOptions" to opt(printedOptions),
    "roles" to opt(roles),
    "target" to opt(target),
    "aliases" to opt(aliases),
    "offOptions" to opt(offOptions),
    "optionAliases" to opt(optionAliases?.map { jo("option" to it.option, "aliases" to it.aliases) }),
    "noun" to opt(noun),
)

fun controlFromJson(e: JsonElement): Control {
    val o = e.obj() ?: JsonObject(emptyMap())
    return Control(
        id = o.str("id") ?: "",
        label = o.str("label") ?: "",
        kind = o.str("kind") ?: "button",
        group = o.str("group") ?: "other",
        function = o.str("function") ?: "",
        box = boxFromJson(o["box"]),
        pressMode = o.str("pressMode") ?: "press",
        holdSeconds = o.num("holdSeconds"),
        holdFunction = o.str("holdFunction"),
        options = o.strings("options") ?: emptyList(),
        isIconOnly = o.bool("isIconOnly") ?: false,
        confidence = o.num("confidence") ?: 1.0,
        mergedOrUncertain = o.bool("mergedOrUncertain") ?: false,
        dial = o.str("dial"),
        confirmed = o.bool("confirmed"),
        holdUnknown = o.bool("holdUnknown"),
        statusLight = o.bool("statusLight"),
        holdWith = o.str("holdWith"),
        addsSeconds = o.num("addsSeconds"),
        hasAddsSeconds = o.containsKey("addsSeconds"),
        printedText = o.str("printedText"),
        language = o.str("language"),
        meaning = o.str("meaning"),
        icon = o.str("icon"),
        printedOptions = o.strings("printedOptions"),
        roles = o.strings("roles"),
        target = o.str("target"),
        aliases = o.strings("aliases"),
        offOptions = o.strings("offOptions"),
        optionAliases = o.arr("optionAliases")?.mapNotNull { it.obj() }
            ?.map { OptionAliases(it.str("option") ?: "", it.strings("aliases") ?: emptyList()) },
        noun = o.str("noun"),
    )
}

/** TS `{ ...c, ...patch }` for a control. */
fun Control.patched(vararg patches: JsonObject): Control {
    val m = LinkedHashMap(toJson())
    for (p in patches) m.putAll(p)
    return controlFromJson(JsonObject(m))
}

// ---------- Recipe ----------

fun RecipeStep.toJson(): JsonObject = jo(
    "action" to action,
    "controlId" to opt(controlId),
    "upId" to opt(upId),
    "downId" to opt(downId),
    "param" to opt(param),
    "seconds" to opt(seconds),
    "until" to opt(until),
    "required" to opt(required),
)

fun recipeStepFromJson(e: JsonElement): RecipeStep {
    val o = e.obj() ?: JsonObject(emptyMap())
    return RecipeStep(
        action = o.str("action") ?: "",
        controlId = o.str("controlId"),
        upId = o.str("upId"),
        downId = o.str("downId"),
        param = o.str("param"),
        seconds = o.num("seconds"),
        until = o.str("until"),
        required = o.bool("required"),
    )
}

fun Recipe.toJson(): JsonObject = jo(
    "id" to id,
    "goal" to goal,
    "params" to params,
    "options" to options.map { jo("label" to it.label, "controlId" to it.controlId) },
    "steps" to steps.map { it.toJson() },
)

fun recipeFromJson(e: JsonElement): Recipe {
    val o = e.obj() ?: JsonObject(emptyMap())
    return Recipe(
        id = o.str("id") ?: "",
        goal = o.str("goal") ?: "",
        params = o.strings("params") ?: emptyList(),
        options = (o.arr("options") ?: JsonArray(emptyList())).mapNotNull { it.obj() }
            .map { RecipeOption(it.str("label") ?: "", it.str("controlId") ?: "") },
        steps = (o.arr("steps") ?: JsonArray(emptyList())).map(::recipeStepFromJson),
    )
}

// ---------- PanelMap ----------

fun Display.toJson(): JsonObject = jo("currentValue" to currentValue, "unit" to unit, "text" to opt(text))

fun PanelMap.toJson(): JsonObject = jo(
    "appliance" to appliance,
    "display" to display.toJson(),
    "controls" to controls.map { it.toJson() },
    "recipes" to recipes.map { it.toJson() },
    "upright" to opt(upright),
    "cutOff" to opt(cutOff),
    "programWord" to opt(programWord),
    "usualJobs" to opt(usualJobs),
    "genericGoals" to opt(genericGoals),
    "semantics" to opt(semantics),
    "chipText" to opt(chipText),
)

fun panelMapFromJson(e: JsonElement): PanelMap {
    val o = e.obj() ?: error("map is not an object")
    val d = o["display"].obj()
    return PanelMap(
        appliance = o.str("appliance") ?: "",
        display = Display(d?.num("currentValue"), d?.str("unit"), d?.str("text")),
        controls = (o.arr("controls") ?: JsonArray(emptyList())).map(::controlFromJson),
        recipes = (o.arr("recipes") ?: JsonArray(emptyList())).map(::recipeFromJson),
        programWord = o.str("programWord"),
        usualJobs = o.strings("usualJobs"),
        genericGoals = o.strings("genericGoals"),
        semantics = o.num("semantics")?.toInt(),
        chipText = o["chipText"].obj()?.mapNotNull { (l, m) ->
            m.obj()?.let { inner -> l to inner.mapNotNull { (k, v) -> (v as? JsonPrimitive)?.takeIf { it.isString }?.content?.let { k to it } }.toMap() }
        }?.toMap(),
    )
}

/** Parse a saved PanelMap from JSON text. */
fun parsePanelMap(text: String): PanelMap = panelMapFromJson(parseJson(text))

/** A PanelMap as JSON text (the same shape the web app saves). */
fun PanelMap.toJsonString(): String = toJson().toString()

// ---------- Step / AskQuestion ----------

fun Step.toJson(): JsonObject = jo(
    "controlId" to controlId,
    "action" to action,
    "times" to opt(times),
    "seconds" to (if (hasSeconds) seconds else Omit),
    "until" to opt(until),
    "altId" to opt(altId),
    "required" to opt(required),
    "withId" to opt(withId),
)

fun stepFromJson(e: JsonElement): Step {
    val o = e.obj() ?: JsonObject(emptyMap())
    return Step(
        controlId = o.str("controlId") ?: "",
        action = o.str("action") ?: "",
        times = o.num("times")?.toInt(),
        seconds = o.num("seconds"),
        hasSeconds = o.containsKey("seconds"),
        until = o.str("until"),
        altId = o.str("altId"),
        required = o.bool("required"),
        withId = o.str("withId"),
    )
}

fun AskQuestion.toJson(): JsonObject = jo("text" to text, "controlId" to opt(controlId), "choices" to opt(choices), "refine" to opt(refine))

fun askQuestionFromJson(e: JsonElement): AskQuestion {
    val o = e.obj() ?: JsonObject(emptyMap())
    return AskQuestion(o.str("text") ?: "", o.str("controlId"), o.strings("choices"), o.bool("refine"))
}

// ---------- Corrections ----------

fun Corrections.toJson(): JsonObject = jo(
    "rename" to opt(rename),
    "split" to opt(split),
    "add" to opt(add),
    "remove" to opt(remove),
    "labels" to opt(labels),
    "boxes" to opt(boxes?.mapValues { it.value.toJson() }),
)

fun correctionsFromJson(e: JsonElement?): Corrections {
    val o = e.obj() ?: return Corrections()
    return Corrections(
        rename = o["rename"].obj()?.mapValues { it.value.obj() ?: JsonObject(emptyMap()) }?.let(::LinkedHashMap),
        split = o["split"].obj()?.mapValues { (_, v) -> (v as? JsonArray)?.map { it.obj() ?: JsonObject(emptyMap()) } ?: emptyList() }
            ?.let(::LinkedHashMap),
        add = o.arr("add")?.map { it.obj() ?: JsonObject(emptyMap()) },
        remove = o.strings("remove"),
        labels = o["labels"].obj()?.mapValues { (it.value as? JsonPrimitive)?.content ?: "" }?.let(::LinkedHashMap),
        boxes = o["boxes"].obj()?.mapValues { boxFromJson(it.value) }?.let(::LinkedHashMap),
    )
}
