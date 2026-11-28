// Port of packages/panel-core/src/map.ts: the map prompt and schema, parsing, stable ids, the
// confirm step, corrections (apply, save by label, match on a new read) and hold answers.
package com.heartlinmachado.panel.core

import java.text.Normalizer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

val MAP_PROMPT: String = listOf(
    "This photo shows the control panel of a home appliance or device. Build a control map for an accessibility app that will highlight which controls to press.",
    "appliance: what it is, generic words only (no brand), e.g. bread maker.",
    "cutOff: true if some of the panel's controls are cut off at the edge of the photo (part of the panel is outside it); otherwise false.",
    "textTop: which edge of the photo the tops of the printed letters on the panel point to: top if the text reads normally; right or left if the photo is sideways; bottom if it is upside down. Boxes are always for the photo exactly as sent.",
    "display: if a screen shows a number (a set temperature, a time), currentValue is that number and unit its unit (e.g. 180, °C); otherwise null for both. If no number is shown but a temperature unit is printed for it (e.g. Set 350°F), unit is that unit. Use the SET value if a set value is shown separately from a measured one. text: everything the display shows, exactly as printed in any script (e.g. 22℃, 0:00, 解凍), or null if it is blank or there is no display.",
    "The panel may be printed in any language or script. Copy printed text exactly as printed; give meanings and options in English.",
    "controls: EVERY physical control a person can press, turn or slide. One entry per physical control: never one entry for two buttons. Do not include controls you cannot see. Status lights that only show a state (e.g. Ready, Done) are not controls: leave them out.",
    "- id: short unique snake_case id.",
    "- printedText: the text printed on or next to it, exactly as printed, in its own script (e.g. Start, 加热, スタート). Empty string if it has only an icon.",
    "- language: the language of printedText in English words (English, Chinese, Japanese, …). Empty string if it has no words (icons only: no language).",
    "- meaning: what printedText means, in short English (1–3 words, e.g. Bake, Knead, Start). If printedText is English, copy it. For arrows or +/− buttons with no words of their own, name what they adjust from the nearest printed label and the heading over them (e.g. Left zone heat up, Right zone heat down).",
    "- icon: if it has only an icon, describe the icon in a few words (e.g. speaker icon, sun icon, bell icon); otherwise null.",
    "- kind: button | toggle (each press switches between two states, e.g. °C/°F, sound on/off) | arrow_up | arrow_down | dial (a knob) | dial_position (a printed position around a knob; set dial to the knob's id) | keypad_digit | slider.",
    "- group: power | cycle (picks a program) | option (adds to a program) | temperature | time | keypad | start | cancel | navigation | volume | channel | mode | other.",
    "- function: what pressing it does, plain words, at most 10 words.",
    "- printedText: never include printed hold text (\"Hold 3 Sec\") or a second printed name; those go in holdSeconds and holdFunction.",
    "- pressMode: hold if the control must be held to do its main job (e.g. \"Hold to Start\"), or if \"Hold N Sec\" is printed on or under it and no second name is printed for the hold; otherwise press.",
    "- holdSeconds: seconds printed on, under or next to it (\"Hold 3 Sec\" → 3); otherwise null. Printed \"Hold N Sec\" text always sets this.",
    "- holdFunction: what holding it does, if a second name or icon is printed for the hold (e.g. \"Lock\" printed under \"Timer\" → \"lock the buttons\"; quick preheat); otherwise null. Use the printed words, so a person can ask for either name.",
    "- holdWith: if the hold needs two buttons held together (a bracket, line or key symbol printed across both, e.g. a key icon with \"3 sec.\" spanning two buttons), the id of the other button, and set holdSeconds and holdFunction on both; otherwise null.",
    "- options: for a button, the printed options it steps through or selects (lights or words next to it), in order; for a mode button, the modes it steps through (e.g. Bake, Dough, Jam); for a dial (knob) or slider, its printed positions in order (words or numbers, e.g. Low, Medium, High or 10, 20, 40); otherwise []. In English: translate options printed in another language.",
    "- printedOptions: the same options exactly as printed, same order (e.g. 高, 中, 低); [] if there are none.",
    "- roles: every one that applies, else []: start (starts or resumes the main job), cancel (stops, pauses or clears), off (switches the appliance off), setsTime (sets a time or timer, then digits or arrows), setsPower (sets a power or heat level), setsAmount (sets an amount, weight or size), addsTime (each press adds a fixed time), hasHold (holding it does something), dial (turned, not pressed), programSelector (picks the main program or mode), optionSelector (adds or changes an option of a program).",
    "- target: what it acts on, 1–4 words (e.g. crust colour, left zone temperature, timer). For arrows or +/− under a shared heading: the nearest label plus the heading.",
    "- isIconOnly: true if no printed word on or next to it says what it is.",
    "- confidence: 0–1, how sure you are of its label and function.",
    "- mergedOrUncertain: true if your box may cover two or more physical buttons, or you are unsure it is one control.",
    "- box_2d: [ymin, xmin, ymax, xmax] normalized to 0–1000.",
).joinToString("\n")

private val BOX2D = jo("type" to "array", "items" to jo("type" to "integer"), "minItems" to 4, "maxItems" to 4)

val MAP_SCHEMA: JsonObject = jo(
    "type" to "object",
    "properties" to jo(
        "appliance" to jo("type" to "string"),
        "textTop" to jo("type" to "string", "enum" to listOf("top", "right", "bottom", "left")),
        "cutOff" to jo("type" to "boolean"),
        "display" to jo(
            "type" to "object",
            "properties" to jo(
                "currentValue" to jo("type" to listOf("number", "null")),
                "unit" to jo("type" to listOf("string", "null")),
                "text" to jo("type" to listOf("string", "null")),
            ),
            "required" to listOf("currentValue", "unit", "text"),
        ),
        "controls" to jo(
            "type" to "array",
            "items" to jo(
                "type" to "object",
                "properties" to jo(
                    "id" to jo("type" to "string"),
                    "printedText" to jo("type" to "string"),
                    "language" to jo("type" to "string"),
                    "meaning" to jo("type" to "string"),
                    "icon" to jo("type" to listOf("string", "null")),
                    "kind" to jo("type" to "string", "enum" to KINDS),
                    "group" to jo("type" to "string", "enum" to GROUPS),
                    "function" to jo("type" to "string"),
                    "pressMode" to jo("type" to "string", "enum" to listOf("press", "hold")),
                    "holdSeconds" to jo("type" to listOf("integer", "null")),
                    "holdFunction" to jo("type" to listOf("string", "null")),
                    "holdWith" to jo("type" to listOf("string", "null")),
                    "options" to jo("type" to "array", "items" to jo("type" to "string")),
                    "printedOptions" to jo("type" to "array", "items" to jo("type" to "string")),
                    "isIconOnly" to jo("type" to "boolean"),
                    "confidence" to jo("type" to "number"),
                    "mergedOrUncertain" to jo("type" to "boolean"),
                    "dial" to jo("type" to "string"),
                    "roles" to jo("type" to "array", "items" to jo("type" to "string", "enum" to ROLES)),
                    "target" to jo("type" to "string"),
                    "box_2d" to BOX2D,
                ),
                "required" to listOf(
                    "id", "printedText", "language", "meaning", "icon", "kind", "group", "function", "pressMode",
                    "holdSeconds", "holdFunction", "holdWith", "options", "printedOptions", "isIconOnly", "confidence",
                    "mergedOrUncertain", "roles", "target", "box_2d",
                ),
            ),
        ),
    ),
    "required" to listOf("appliance", "textTop", "display", "controls"),
)

private val HOLD_SECS = Js.re("\\bhold\\s*(\\d+)\\s*s(?:ec(?:ond)?s?)?\\b", ignoreCase = true)

/** "Hold 3 sec" / "hold 5 seconds" in a label → 3 / 5. */
fun holdSecondsFromLabel(label: String): Double? = HOLD_SECS.find(label)?.let { Js.toNumber(it.groupValues[1]) }

private val HOLD_TO_LABEL = Js.re("^\\s*hold to\\b", ignoreCase = true)

/** Parse the cloud's raw map (JSON): box_2d → 0–1 boxes, hold seconds re-read from labels, unique ids. */
fun fromRawMap(raw: JsonObject): PanelMap {
    val seen = HashSet<String>()
    val controls = (raw.arr("controls") ?: JsonArray(emptyList())).map { e ->
        val o = e.obj() ?: JsonObject(emptyMap())
        val box2d = o.arr("box_2d")?.map { Js.number(it) } ?: emptyList()
        val rest = JsonObject(LinkedHashMap(o.filterKeys { it != "box_2d" && it !in PRINTED_KEYS }))
        // Roles and target from the Scan: known roles only; absent on maps read before they existed.
        val c0 = printedFields(controlFromJson(rest).copy(label = workingLabel(o)), o).copy(
            roles = if (o.containsKey("roles")) cleanRoles(o["roles"]) else null,
            target = cleanTarget(o["target"]),
        )
        val rawId = o["id"]
        var id = if (Js.truthy(rawId)) Js.str(rawId) else "control"
        var n = 2
        while (id in seen) id = "${Js.str(rawId)}_${n++}"
        seen.add(id)
        val y0 = box2d.getOrNull(0) ?: 0.0
        val x0 = box2d.getOrNull(1) ?: 0.0
        val y1 = box2d.getOrNull(2) ?: 0.0
        val x1 = box2d.getOrNull(3) ?: 0.0
        val fromLabel = holdSecondsFromLabel(c0.label)
        val holdSeconds = c0.holdSeconds ?: fromLabel
        // (Never for one half of a two-button hold: holding it alone does nothing.)
        val printedHoldOnly = holdSeconds != null && c0.holdWith == null && holdOnly(c0.copy(holdSeconds = holdSeconds))
        val adds = addsTime(c0.copy(holdSeconds = holdSeconds))
        c0.copy(
            id = id,
            holdSeconds = holdSeconds,
            // A separate printed hold job ("Hold 3 Sec To Cancel" on Start): the main job is a press.
            pressMode = if (HOLD_TO_LABEL.containsMatchIn(c0.label) || printedHoldOnly) "hold"
                else if (ownHoldJob(c0.copy(holdSeconds = holdSeconds))) "press" else c0.pressMode,
            box = Box(x0 / 1000, y0 / 1000, (x1 - x0) / 1000, (y1 - y0) / 1000),
            addsSeconds = if (adds) stepSeconds(c0) else c0.addsSeconds,
            hasAddsSeconds = adds || c0.hasAddsSeconds,
        )
    }
    // A dial's positions become its options when the model listed them as separate dial_position controls.
    val withPositions = controls.map { c ->
        if (c.kind != "dial" || c.options.isNotEmpty()) c
        else {
            val positions = controls.filter { it.kind == "dial_position" && it.dial == c.id }
            if (positions.isNotEmpty()) c.copy(options = positions.map { it.label }) else c
        }
    }
    val d = raw["display"].obj()
    return PanelMap(
        appliance = raw.str("appliance") ?: "",
        display = readDisplay(d),
        controls = linkHoldPairs(withPositions),
        recipes = emptyList(),
        // Which way a sideways photo turns is checked once more by the app (UPRIGHT_PICK_PROMPT).
        upright = (raw.str("textTop")?.let(::uprightFromTextTop) ?: uprightOf(raw["upright"])).takeIf { it != 0 },
        cutOff = if (raw.bool("cutOff") == true) true else null,
    )
}

private val PRINTED_KEYS = setOf("printedText", "language", "meaning", "icon", "printedOptions", "label")

/** The printed-text fields a Scan adds, kept only when the model gave them (as in TS). */
private fun printedFields(c: Control, o: JsonObject): Control {
    val po = o.strings("printedOptions") ?: emptyList()
    val opts = o.strings("options") ?: emptyList()
    val differs = po.withIndex().any { (i, p) -> Js.trim(p).lowercase() != Js.trim(opts.getOrNull(i) ?: "").lowercase() }
    return c.copy(
        printedText = if (o.containsKey("printedText")) o.str("printedText") else null,
        // Icons only: no words, so no language (never "English").
        language = o.str("language")?.ifEmpty { null }
            ?.takeIf { !o.containsKey("printedText") || Js.trim(o.str("printedText") ?: "").isNotEmpty() },
        // Icons only: the meaning always comes from the icon when the model gave none.
        meaning = o.str("meaning")?.ifEmpty { null }
            ?: o.str("icon")?.takeIf { it.isNotBlank() && (o.bool("isIconOnly") == true || (o.str("printedText") ?: "").trim().isEmpty()) }
                ?.let { iconName(it).lowercase() },
        icon = o.str("icon")?.ifEmpty { null },
        printedOptions = if (po.isNotEmpty() && differs) po else null,
    )
}

/** The display as read: a number the model gave, else one read from the printed text (any script). */
private fun readDisplay(d: JsonObject?): Display {
    if (d == null) return Display(null, null)
    val raw = d.str("text")
    val text = if (raw != null && Js.trim(raw).isNotEmpty()) raw else null
    val cur = d.num("currentValue")
    val unit = d.str("unit")
    if (cur != null || text == null) return Display(cur, unit, text)
    val read = displayFromText(text)
    return if (read.unit == "time") Display(null, unit, text) else Display(read.currentValue, unit ?: read.unit, text)
}

private fun JsonObject.filterKeys(keep: (String) -> Boolean): Map<String, JsonElement> = filter { keep(it.key) }

private val ONE_DIGIT = Js.re("^\\d$")

/** Keypad digits get stable ids digit_0…digit_9 (the expansion code relies on them). */
fun canonicalizeMap(map: PanelMap): PanelMap {
    val rename = HashMap<String, String>()
    val used = HashSet<String>()
    val controls = map.controls.map { c ->
        val d = Js.trim(c.label)
        var id = c.id
        if (c.kind == "keypad_digit" && ONE_DIGIT.containsMatchIn(d)) id = "digit_$d"
        var n = 2
        while (id in used) id = "${c.id}_${n++}"
        used.add(id)
        rename[c.id] = id
        c.copy(id = id)
    }
    fun r(id: String): String = rename[id] ?: id
    return map.copy(
        controls = controls.map { c -> if (!c.dial.isNullOrEmpty()) c.copy(dial = r(c.dial)) else c },
        recipes = map.recipes.map { rc ->
            rc.copy(
                options = rc.options.map { it.copy(controlId = r(it.controlId)) },
                steps = rc.steps.map { s ->
                    s.copy(
                        controlId = if (!s.controlId.isNullOrEmpty()) r(s.controlId) else s.controlId,
                        upId = if (!s.upId.isNullOrEmpty()) r(s.upId) else s.upId,
                        downId = if (!s.downId.isNullOrEmpty()) r(s.downId) else s.downId,
                    )
                },
            )
        },
    )
}

private val STEPPER_FN = Js.re("\\b(selects?|chooses?|steps?|modes?)\\b|\\b(cycles?|toggles?|goes) (through|between)\\b", ignoreCase = true)

/** A button that steps through settings. */
fun isStepper(c: Control): Boolean {
    if (c.group == "mode") return true
    return c.kind == "button" &&
        c.group !in listOf("power", "start", "cancel", "keypad", "navigation", "volume", "channel") &&
        STEPPER_FN.containsMatchIn(c.function)
}

private val HOLD_OR_LOCK = Js.re("\\b(hold|lock)\\b", ignoreCase = true)

private fun hasHoldText(c: Control): Boolean =
    c.holdSeconds != null || !c.holdFunction.isNullOrEmpty() ||
        (c.roles?.contains("hasHold") ?: HOLD_OR_LOCK.containsMatchIn("${c.label} ${c.function}"))

/** Ask what holding does for a button or toggle with printed hold text or a second name, or an icon-only one. */
fun asksHold(map: PanelMap, c: Control): Boolean {
    if (c.kind != "button" && c.kind != "toggle") return false
    if (c.holdUnknown == true || (c.confirmed == true && !c.holdFunction.isNullOrEmpty())) return false
    if (hasHoldText(c)) return true
    return c.isIconOnly && map.controls.any { it.holdSeconds != null }
}

/** Choices from printed words only: this control's printed hold name, then other printed ones. */
fun holdChoices(map: PanelMap, c: Control): List<String> {
    val all = (listOf(c.holdFunction) + map.controls.map { it.holdFunction })
        .filter { it != null && Js.trim(it).isNotEmpty() }
        .map { Js.trim(it!!) }
    return LinkedHashSet(all).toList()
}

data class ConfirmQuestion(val id: String, val question: String, val choices: List<String>? = null)

fun ConfirmQuestion.toJson(): JsonObject = jo("id" to id, "question" to question, "choices" to opt(choices))

fun confirmQuestions(map: PanelMap): List<ConfirmQuestion> {
    val list = ConfirmQuestion(
        "_all",
        "I found ${map.controls.size} controls: ${map.controls.joinToString(", ") { it.label }}. Did I miss any, or count two buttons as one?",
    )
    val stepsThrough = map.controls
        .filter { it.kind == "button" && it.options.isEmpty() && isStepper(it) }
        .map { ConfirmQuestion("${it.id}:options", "What does ${it.label} step through? (for example: Heat, Cool, Off)") }
    val adds = map.controls.filter { addsTime(it) }.map { c ->
        val per = stepSeconds(c)
        val guess = if (per != null && per != 0.0 && !per.isNaN()) {
            " (my guess: ${if (per < 60) "${Js.num(per)} seconds" else "${Js.num(per / 60)} minute${if (per == 60.0) "" else "s"}"})"
        } else ""
        ConfirmQuestion("${c.id}:adds", "Each press of ${c.label} adds how much?$guess")
    }
    val holds = map.controls.filter { asksHold(map, it) }
        .map { ConfirmQuestion("${it.id}:hold", "What does holding ${it.label} do?", holdChoices(map, it)) }
    val unsure = map.controls.filter { it.isIconOnly || it.mergedOrUncertain || it.confidence < 0.6 }.map { c ->
        ConfirmQuestion(
            c.id,
            if (c.mergedOrUncertain) "Is \"${c.label}\" one button, or several? (my guess: ${c.function})"
            else "What does the ${c.label} button do? (my guess: ${c.function}${if (!c.holdFunction.isNullOrEmpty()) "; holding it: ${c.holdFunction}" else ""})",
        )
    }
    return listOf(list) + stepsThrough + adds + holds + unsure
}

private val SLUG_RUN = Js.re("[^a-z0-9]+")
private val SLUG_EDGE = Js.re("^_+|_+$")
internal fun slug(s: String): String = Js.replaceAll(Js.replaceAll(s.lowercase(), SLUG_RUN, "_"), SLUG_EDGE, "")

private fun JsonObject.jsStr(k: String): String? = (this[k] as? JsonPrimitive)?.takeIf { it.isString }?.content

fun applyCorrections(map: PanelMap, corr: Corrections?): PanelMap {
    if (corr == null) return map
    val out = ArrayList<Control>()
    val removed = (corr.remove ?: emptyList()).toSet()
    for (c in map.controls) {
        if (c.id in removed) continue
        val parts = corr.split?.get(c.id)
        if (!parts.isNullOrEmpty()) {
            val horizontal = c.box.w >= c.box.h
            parts.forEachIndexed { i, p ->
                val n = parts.size
                // Ids from the names the person gave ("heat_dry"), unique on the map; else "<id>_<n>".
                val named = if (Js.truthy(p["label"])) slug(Js.str(p["label"])) else ""
                val pid = p["id"]
                var id = if (pid != null && pid !is JsonNull) Js.str(pid) else named.ifEmpty { "${c.id}_${i + 1}" }
                fun taken(x: String) = out.any { it.id == x } || map.controls.any { it.id == x && it.id != c.id }
                var k = 2
                while (!Js.truthy(pid) && taken(id)) id = "${named.ifEmpty { c.id }}_${k++}"
                val box = if (horizontal) Box(c.box.x + (c.box.w * i) / n, c.box.y, c.box.w / n, c.box.h)
                else Box(c.box.x, c.box.y + (c.box.h * i) / n, c.box.w, c.box.h / n)
                out.add(
                    c.patched(
                        p,
                        jo("id" to id, "box" to box.toJson(), "mergedOrUncertain" to false, "confirmed" to true),
                    ),
                )
            }
            continue
        }
        val ren = corr.rename?.get(c.id)
        out.add(if (ren != null) c.patched(ren, jo("isIconOnly" to c.isIconOnly, "confirmed" to true)) else c)
    }
    for (a in corr.add ?: emptyList()) {
        val aid = a["id"]
        val base = if (aid != null && aid !is JsonNull) Js.str(aid) else slug(a.jsStr("label") ?: "").ifEmpty { "button" }
        var id = base
        var n = 2
        while (out.any { it.id == id }) id = "${base}_${n++}"
        val m = LinkedHashMap<String, JsonElement>(
            jo(
                "kind" to "button", "group" to "other", "function" to (a["label"] ?: JsonNull),
                "pressMode" to "press", "holdSeconds" to null, "holdFunction" to null, "options" to emptyList<String>(),
                "isIconOnly" to false, "confidence" to 1, "mergedOrUncertain" to false,
            ),
        )
        m.putAll(a)
        m["id"] = JsonPrimitive(id)
        m["confirmed"] = JsonPrimitive(true)
        out.add(controlFromJson(JsonObject(m)))
    }
    return map.copy(controls = out)
}

private val NOT_KEY = Js.re("[^a-z0-9]+")

/** A control's printed label, normalized for matching across reads: "START Resume" → "startresume". */
fun labelKey(label: String): String = Js.replaceAll(Normalizer.normalize(label, Normalizer.Form.NFKD).lowercase(), NOT_KEY, "")

private fun boxOrder(a: Box, b: Box): Int {
    val dx = a.x - b.x
    if (dx != 0.0 && !dx.isNaN()) return if (dx < 0) -1 else 1
    val dy = a.y - b.y
    return if (dy.isNaN() || dy == 0.0) 0 else if (dy < 0) -1 else 1
}

/** Each control's key: its label key, with "#2", "#3"… for later controls that print the same label. */
fun controlKeys(map: PanelMap): LinkedHashMap<String, String> {
    val byKey = LinkedHashMap<String, MutableList<Control>>()
    for (c in map.controls) {
        val k = labelKey(c.label).ifEmpty { c.id }
        byKey.getOrPut(k) { ArrayList() }.add(c)
    }
    val out = LinkedHashMap<String, String>()
    for ((k, cs) in byKey) {
        cs.sortedWith { a, b -> boxOrder(a.box, b.box) }
            .forEachIndexed { i, c -> out[c.id] = if (i == 0) k else "$k#${i + 1}" }
    }
    return out
}

/** Corrections keyed by control id → keyed by printed label, so they survive a re-Teach whose ids differ. */
fun keyCorrections(raw: PanelMap, corr: Corrections): SavedCorrections {
    val keys = controlKeys(raw)
    val fixed = applyCorrections(raw, corr)
    val fixedKeys = controlKeys(fixed)
    val labels = LinkedHashMap<String, String>()
    val boxes = LinkedHashMap<String, Box>()
    fun key(id: String): String {
        val k = keys[id] ?: fixedKeys[id] ?: id
        val shown = fixed.controls.find { it.id == id } ?: raw.controls.find { it.id == id }
        labels[k] = shown?.label ?: id
        val at = raw.controls.find { it.id == id }?.box ?: shown?.box
        if (at != null) boxes[k] = at
        return k
    }
    var rename: LinkedHashMap<String, ControlPatch>? = null
    var split: LinkedHashMap<String, List<ControlPatch>>? = null
    var remove: List<String>? = null
    var add: List<ControlPatch>? = null
    if (!corr.rename.isNullOrEmpty()) {
        rename = LinkedHashMap()
        for (id in Js.keys(corr.rename)) rename[key(id)] = corr.rename.getValue(id)
    }
    if (!corr.split.isNullOrEmpty()) {
        split = LinkedHashMap()
        for (id in Js.keys(corr.split)) split[key(id)] = corr.split.getValue(id)
    }
    if (!corr.remove.isNullOrEmpty()) remove = corr.remove.map(::key)
    if (!corr.add.isNullOrEmpty()) add = corr.add.toList()
    return Corrections(
        rename = rename,
        split = split,
        add = add,
        remove = remove,
        labels = labels.ifEmpty { null },
        boxes = boxes.ifEmpty { null },
    )
}

/** A saved part or added button as a rename patch: everything but its id and box. */
private fun patchOf(p: JsonObject): ControlPatch = JsonObject(LinkedHashMap(p.filterKeys { it != "id" && it != "box" }))

data class MissingCorrection(
    /** The saved key ("sound", "options#2"). */
    val key: String,
    /** What to call it. */
    val label: String,
    /** "rename" | "split". */
    val kind: String,
)

fun MissingCorrection.toJson(): JsonObject = jo("key" to key, "label" to label, "kind" to kind)

data class MatchedCorrections(val corr: Corrections, val missing: List<MissingCorrection>, val leftover: SavedCorrections)

fun MatchedCorrections.toJson(): JsonObject =
    jo("corr" to corr.toJson(), "missing" to missing.map { it.toJson() }, "leftover" to leftover.toJson())

private val KEY_SUFFIX = Js.re("#\\d+$")

/**
 * Saved corrections → corrections for a new read of the same photo (id-keyed). Each saved button is
 * found by its printed label (or the name the person gave it), else by where it was on the photo.
 */
fun matchCorrections(raw: PanelMap, saved: SavedCorrections?): MatchedCorrections {
    var cRename: LinkedHashMap<String, ControlPatch>? = null
    var cSplit: LinkedHashMap<String, List<ControlPatch>>? = null
    var cRemove: MutableList<String>? = null
    var cAdd: MutableList<ControlPatch>? = null
    val missing = ArrayList<MissingCorrection>()
    var lRename: LinkedHashMap<String, ControlPatch>? = null
    var lSplit: LinkedHashMap<String, List<ControlPatch>>? = null
    var lLabels: Map<String, String>? = null
    var lBoxes: Map<String, Box>? = null
    fun result() = MatchedCorrections(
        Corrections(rename = cRename, split = cSplit, add = cAdd, remove = cRemove),
        missing,
        Corrections(rename = lRename, split = lSplit, labels = lLabels, boxes = lBoxes),
    )
    if (saved == null) return result()
    val keys = controlKeys(raw)
    val idOf = LinkedHashMap<String, String>()
    for ((id, k) in keys) idOf[k] = id
    val used = HashSet<String>()
    fun free(id: String?) = if (!id.isNullOrEmpty() && id !in used) id else null
    fun byLabel(vararg ks: String?): String? =
        ks.map { k -> free(if (!k.isNullOrEmpty()) idOf[k] else null) }.find { !it.isNullOrEmpty() }
    fun boxOf(k: String) = saved.boxes?.get(k)
    fun byBox(k: String): String? {
        val b = boxOf(k) ?: return null
        var best: String? = null
        var score = 0.4
        for (c in raw.controls) {
            if (c.id in used) continue
            val o = iou(b, c.box)
            if (o >= score) {
                best = c.id
                score = o
            }
        }
        return best
    }
    fun within(k: String): List<String> {
        val b = boxOf(k) ?: return emptyList()
        return raw.controls.filter { it.id !in used && contains(b, centre(it.box)) }
            .sortedWith { x, y -> boxOrder(x.box, y.box) }
            .map { it.id }
    }
    fun base(k: String) = Js.replaceFirst(k, KEY_SUFFIX, "")
    fun order(k: String): Double = k.split("#").getOrNull(1)?.let { Js.toNumber(it) } ?: 1.0
    fun sameLabel(b: String): List<String> =
        idOf.keys.filter { base(it) == b }
            .sortedWith { x, y -> cmpNum(order(x) - order(y)) }
            .map { idOf.getValue(it) }
            .filter { it !in used }
    fun shown(k: String) = saved.labels?.get(k) ?: k
    fun rename(id: String, p: ControlPatch) {
        used.add(id)
        val m = LinkedHashMap(cRename ?: emptyMap())
        m[id] = JsonObject(LinkedHashMap((m[id] ?: JsonObject(emptyMap()))).apply { putAll(p) })
        cRename = m
    }
    fun split(id: String, parts: List<ControlPatch>) {
        used.add(id)
        val m = LinkedHashMap(cSplit ?: emptyMap())
        m[id] = parts
        cSplit = m
    }
    val savedRename = saved.rename ?: emptyMap()
    val pending = Js.keys(savedRename).toMutableList()
    // 1. Renames saved for several buttons the new read merged into one box: split that box.
    fun asPart(k: String): ControlPatch {
        val r = savedRename[k]
        val m = LinkedHashMap<String, JsonElement>(r ?: JsonObject(emptyMap()))
        val lbl = r?.get("label")
        m["label"] = if (lbl != null && lbl !is JsonNull) lbl else JsonPrimitive(shown(k))
        return JsonObject(m)
    }
    for (c in raw.controls) {
        if (c.id in used) continue
        val inBox = pending.filter { k -> boxOf(k)?.let { contains(c.box, centre(it)) } ?: false }
        val sameName = if (sameLabel(keys[c.id] ?: "").size == 1) pending.filter { base(it) == keys[c.id] } else emptyList()
        val group = if (inBox.size >= 2) inBox else if (sameName.size >= 2) sameName else emptyList()
        if (group.isEmpty()) continue
        val sorted = group.sortedWith { x, y ->
            val d = (boxOf(x)?.x ?: 0.0) - (boxOf(y)?.x ?: 0.0)
            if (d != 0.0 && !d.isNaN()) cmpNum(d) else cmpNum(order(x) - order(y))
        }
        split(c.id, sorted.map(::asPart))
        for (k in sorted) pending.removeAt(pending.indexOf(k))
    }
    // 2. Renames, by label, then by the name the person gave, then by position.
    for (k in pending.toList()) {
        val p = savedRename[k] ?: JsonObject(emptyMap())
        val lbl = p.jsStr("label")
        val id = byLabel(k, if (!lbl.isNullOrEmpty()) labelKey(lbl) else null) ?: byBox(k)
        if (id != null) {
            rename(id, p)
            pending.removeAt(pending.indexOf(k))
        }
    }
    for (k in pending) {
        val p = savedRename[k] ?: JsonObject(emptyMap())
        missing.add(MissingCorrection(k, shown(k), "rename"))
        lRename = LinkedHashMap(lRename ?: emptyMap()).apply { put(k, p) }
    }
    // 3. Splits: already apart on the new read → renames in order; else split the box found.
    val savedSplit = saved.split ?: emptyMap()
    for (k in Js.keys(savedSplit)) {
        val parts = savedSplit.getValue(k)
        val apartHere = within(k)
        val apart = if (apartHere.size >= parts.size) apartHere else sameLabel(base(k))
        if (parts.size > 1 && apart.size >= parts.size) {
            parts.forEachIndexed { i, p -> rename(apart[i], patchOf(p)) }
            continue
        }
        val byParts = parts.map { p -> p.jsStr("label")?.takeIf { it.isNotEmpty() }?.let { free(idOf[labelKey(it)]) } }
        if (parts.size > 1 && byParts.all { !it.isNullOrEmpty() } && byParts.toSet().size == parts.size) {
            parts.forEachIndexed { i, p -> rename(byParts[i]!!, patchOf(p)) }
            continue
        }
        val id = byLabel(k) ?: byBox(k)
        if (id != null) {
            split(id, parts)
            continue
        }
        missing.add(MissingCorrection(k, shown(k), "split"))
        lSplit = LinkedHashMap(lSplit ?: emptyMap()).apply { put(k, parts) }
    }
    for (k in saved.remove ?: emptyList()) {
        val id = byLabel(k) ?: byBox(k)
        if (id != null) {
            used.add(id)
            cRemove = (cRemove ?: ArrayList()).apply { add(id) }
        }
    }
    for (a in saved.add ?: emptyList()) {
        val id = byLabel(labelKey(a.jsStr("label") ?: ""))
        if (id != null) rename(id, patchOf(a)) else cAdd = (cAdd ?: ArrayList()).apply { add(a) }
    }
    if (missing.isNotEmpty()) {
        if (saved.labels != null) lLabels = LinkedHashMap(missing.associate { it.key to shown(it.key) })
        val boxes = LinkedHashMap<String, Box>()
        for (m in missing) boxOf(m.key)?.let { boxes[m.key] = it }
        if (boxes.isNotEmpty()) lBoxes = boxes
    }
    return result()
}

private fun cmpNum(d: Double): Int = if (d.isNaN() || d == 0.0) 0 else if (d < 0) -1 else 1

private data class Pt(val x: Double, val y: Double)
private fun centre(b: Box) = Pt(b.x + b.w / 2, b.y + b.h / 2)
private fun contains(b: Box, p: Pt) = p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h
private fun iou(a: Box, b: Box): Double {
    val w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
    val h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
    if (w <= 0 || h <= 0) return 0.0
    val i = w * h
    return i / (a.w * a.h + b.w * b.h - i)
}

/**
 * The confirm-step answer to "What does holding X do?" as a correction. A named job becomes the
 * hold function and pressing stays the main job; "Nothing / not sure" (null) marks the hold unknown.
 */
fun holdPatch(answer: String?): ControlPatch {
    val job = answer?.let { Js.trim(it) }
    return if (!job.isNullOrEmpty()) jo("holdFunction" to job, "holdUnknown" to false, "pressMode" to "press")
    else jo("holdFunction" to null, "holdUnknown" to true)
}

/** Iconish: nothing printed that says what it is (an icon, or a bracketed icon name). */
private fun iconOnly(c: Control): Boolean =
    c.isIconOnly || (Js.trim(c.printedText ?: "").isEmpty() && !c.icon.isNullOrEmpty()) ||
        (c.label.startsWith("[") && c.label.endsWith("]"))

/**
 * Scan completeness: a dense panel (10 or more controls) or an icon-heavy one (at least half its
 * controls icons only, 3 or more) gets a second cloud look for controls the first one missed.
 */
fun needsSecondPass(map: PanelMap): Boolean {
    val n = map.controls.size
    if (n >= 10) return true
    return n >= 3 && map.controls.count(::iconOnly) * 2 >= n
}

private fun box2d(b: Box): String =
    listOf(b.y, b.x, b.y + b.h, b.x + b.w)
        .map { Math.round(Math.min(1.0, Math.max(0.0, it)) * 1000).toInt() }
        .joinToString(",", "[", "]")

/** The second look: the same photo, the map so far, and "list only what's missing". */
fun missingPrompt(map: PanelMap): String {
    val known = map.controls.joinToString("\n") { c ->
        val what = Js.trim(c.printedText ?: "").ifEmpty { null } ?: c.icon?.ifEmpty { null } ?: c.label
        "- ${c.id}: $what (${c.kind}) box_2d ${box2d(c.box)}"
    }
    return listOf(
        MAP_PROMPT,
        "",
        "A first look already found these controls:",
        known,
        "",
        "List only physical controls in the photo that are NOT in that list: for example small icon buttons, preset or programme icons around a display, or keys at the edge. Use the same fields. Never repeat a control from the list. If none are missing, return an empty controls list.",
    ).joinToString("\n")
}

private fun overlap(a: Box, b: Box): Double {
    val ix = Math.max(0.0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
    val iy = Math.max(0.0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
    val inter = ix * iy
    val union = a.w * a.h + b.w * b.h - inter
    return if (union > 0) inter / union else 0.0
}

private fun centreIn(a: Box, b: Box): Boolean {
    val cx = a.x + a.w / 2
    val cy = a.y + a.h / 2
    return cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h
}

/**
 * Add the second look's controls that are really new: none on top of a known control (centre inside
 * it, or boxes overlapping 30% or more), ids kept unique. The first map's display and appliance stay.
 */
fun mergeMissing(map: PanelMap, extra: PanelMap): Pair<PanelMap, Int> {
    val ids = map.controls.map { it.id }.toMutableSet()
    val kept = ArrayList<Control>()
    for (c in extra.controls) {
        if (c.statusLight == true) continue
        val all = map.controls + kept
        if (all.any { k -> centreIn(c.box, k.box) || centreIn(k.box, c.box) || overlap(c.box, k.box) >= 0.3 }) continue
        var id = c.id
        var n = 2
        while (id in ids) id = "${c.id}_${n++}"
        ids.add(id)
        kept.add(c.copy(id = id))
    }
    return if (kept.isEmpty()) map to 0 else map.copy(controls = map.controls + kept) to kept.size
}
