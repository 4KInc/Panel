// Port of packages/panel-core/src/semantics.ts: per-appliance semantics learned from the Scan
// (aliases, target, roles, the appliance's own words), never fixed lists. The rules read these.
// Learned once (at Scan, or the first time an old map is opened; never on app start or by version),
// three runs merged two-of-three (consensus), checked in plain code before saving (checkSemantics).
package com.heartlinmachado.panel.core

import kotlin.math.hypot

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** The format written now. Older maps keep theirs: a version is never a reason to re-learn. */
const val SEMANTICS_VERSION = 3

/** Learned runs merged into one ([consensus]); two of them must agree. */
const val SEMANTICS_RUNS = 3

/** Does this map still need its semantics written? Only when it has none at all. */
fun needsSemantics(map: PanelMap): Boolean = (map.semantics ?: 0) == 0

const val SEMANTICS_SYSTEM =
    "You describe one appliance's controls for an accessibility app, so that a person's everyday words find the right control. Answer with JSON only."

private fun line(c: Control): String = listOf(
    c.id,
    c.kind,
    c.group,
    c.label,
    meaningOf(c),
    c.function,
    if (!c.holdFunction.isNullOrEmpty()) "hold: ${c.holdFunction}" else "",
    if (c.options.isNotEmpty()) "options: ${c.options.joinToString(", ")}" else "",
).filter { it.isNotEmpty() }.joinToString(" | ")

/** The map as text: appliance, display, one line per control. Never the photo. */
fun semanticsPrompt(map: PanelMap): String = (
    listOf(
        "Appliance: ${map.appliance}",
        "Controls (id | kind | group | name | meaning | what pressing does | hold | options):",
    ) + map.controls.filter { it.statusLight != true }.map(::line) + listOf(
        "",
        "For the appliance:",
        "- programWord: the one word a person uses for its main choices (e.g. program, mode, setting, menu), or an empty string if it has none.",
        "- usualJobs: 5–15 functions this kind of appliance commonly has its own button for (e.g. keep warm, delay start, child lock), 1–3 words each, including ones that are not in the list above. Each with a kind: \"action\" for a function or action; a food, item or ingredient would be \"food\" or \"object\", and those are never usual jobs.",
        "- genericGoals: 3–8 everyday requests that only say the kind of job, without choosing one of its main choices (for a bread maker: bake some bread, make a loaf).",
        "For each control above, once, with its id:",
        "- target: what it acts on, 1–4 words (e.g. crust colour, left zone temperature, timer). Arrows or +/− under a shared heading: the nearest label plus the heading.",
        "- aliases: 5–10 short everyday phrasings a person might say for what it does, including plain action words (e.g. darker, lighter, start it, stop, lock, louder, colder, warmer).",
        "- roles: every one that applies, else []: start (starts or resumes the main job), cancel (stops, pauses or clears), off (switches the appliance off), setsTime (sets a time or timer, then digits or arrows), setsPower (sets a power or heat level), setsAmount (sets an amount, weight or size), addsTime (each press adds a fixed time), hasHold (holding it does something), dial (turned, not pressed), programSelector (picks the main program or mode), optionSelector (adds or changes an option of a program).",
        "- offOptions: the options that mean off, in any language; else [].",
        "- optionAliases: for each option, 2–5 everyday words a person might use for it (for a crust position Dark: burnt, well done, extra crispy); [] if it has no options.",
        "- noun: what a person calls it: button, key, knob, dial, ring, wheel, slider, switch or pad.",
    )
    ).joinToString("\n")

private val STRS = jo("type" to "array", "items" to jo("type" to "string"))

val SEMANTICS_SCHEMA: JsonObject = jo(
    "type" to "object",
    "properties" to jo(
        "programWord" to jo("type" to "string"),
        "usualJobs" to jo(
            "type" to "array",
            "items" to jo(
                "type" to "object",
                "properties" to jo(
                    "job" to jo("type" to "string"),
                    "kind" to jo("type" to "string", "enum" to listOf("action", "food", "object")),
                ),
                "required" to listOf("job", "kind"),
            ),
        ),
        "genericGoals" to STRS,
        "controls" to jo(
            "type" to "array",
            "items" to jo(
                "type" to "object",
                "properties" to jo(
                    "id" to jo("type" to "string"),
                    "target" to jo("type" to "string"),
                    "aliases" to STRS,
                    "roles" to jo("type" to "array", "items" to jo("type" to "string", "enum" to ROLES)),
                    "offOptions" to STRS,
                    "optionAliases" to jo(
                        "type" to "array",
                        "items" to jo(
                            "type" to "object",
                            "properties" to jo("option" to jo("type" to "string"), "aliases" to STRS),
                            "required" to listOf("option", "aliases"),
                        ),
                    ),
                    "noun" to jo("type" to "string"),
                ),
                "required" to listOf("id", "target", "aliases", "roles", "offOptions", "optionAliases", "noun"),
            ),
        ),
    ),
    "required" to listOf("programWord", "usualJobs", "genericGoals", "controls"),
)

private val WS_RUN = Js.re("\\s+")
private fun squash(s: String) = Js.trim(Js.replaceAll(s, WS_RUN, " "))

private fun strs(v: JsonElement?, max: Int): List<String> {
    val a = v as? JsonArray ?: return emptyList()
    return LinkedHashSet(
        a.mapNotNull { (it as? JsonPrimitive)?.takeIf { p -> p.isString }?.content }
            .map(::squash).filter { it.isNotEmpty() },
    ).take(max)
}

/** The roles a model wrote, known ones only, each once. */
fun cleanRoles(v: JsonElement?): List<String> = strs(v, ROLES.size).filter { it in ROLES }

/** A model's target: one short line, or nothing. */
fun cleanTarget(v: JsonElement?): String? {
    val t = (v as? JsonPrimitive)?.takeIf { it.isString }?.content?.let(::squash) ?: ""
    return if (t.isEmpty()) null else t.take(60)
}

/** Not an object with a controls list → the reason; otherwise null (unknown ids are dropped). */
fun validateSemantics(out: JsonElement?): String? {
    val o = out as? JsonObject ?: return "not an object"
    if (o["controls"] !is JsonArray) return "controls is not a list"
    return null
}

/**
 * A model's usual jobs: the actions kept, the rest (a food or object, or no kind) rejected. Plain
 * strings (older answers) count as actions.
 */
data class UsualJobs(val kept: List<String>, val rejected: List<String>)

fun usualJobsOf(v: JsonElement?): UsualJobs {
    val kept = mutableListOf<String>()
    val rejected = mutableListOf<String>()
    for (x in (v as? JsonArray) ?: JsonArray(emptyList())) {
        val p = x as? JsonPrimitive
        val o = x as? JsonObject
        val job = if (p != null && p.isString) p.content else (o?.get("job") as? JsonPrimitive)?.takeIf { it.isString }?.content
        val kind = if (p != null && p.isString) "action" else (o?.get("kind") as? JsonPrimitive)?.takeIf { it.isString }?.content
        if (job == null) continue
        val j = squash(job)
        if (j.isEmpty()) continue
        if (kind == "action") kept.add(j) else rejected.add(j)
    }
    return UsualJobs(kept, rejected)
}

/**
 * Why one learned run should be asked again (once): not usable, a usual job that is a food or an
 * object, or fewer than three usual jobs. Null when it is fine.
 */
fun semanticsReask(out: JsonElement?): String? {
    validateSemantics(out)?.let { return it }
    val (kept, rejected) = usualJobsOf((out as JsonObject)["usualJobs"])
    if (rejected.isNotEmpty()) return "usual jobs that are not actions: ${rejected.joinToString(", ")}"
    if (kept.size < 3) return "fewer than three usual jobs"
    return null
}

// ---------- Two of three agree ----------

/** The same words, any order or form. */
private fun sameKey(s: String): String = contentWords(s).sorted().joinToString(" ")

/** The entries at least [need] lists give (each list counted once), first spelling kept. */
private fun agreed(lists: List<List<String>>, need: Int): List<String> {
    val count = LinkedHashMap<String, Pair<Int, String>>()
    for (l in lists) {
        val seen = HashSet<String>()
        for (x in l) {
            val k = sameKey(x).ifEmpty { x.lowercase() }
            if (!seen.add(k)) continue
            val e = count[k]
            count[k] = if (e == null) 1 to x else (e.first + 1) to e.second
        }
    }
    return count.values.filter { it.first >= need }.map { it.second }
}

/** The one value at least [need] runs give, or null. */
private fun agreedOne(values: List<String?>, need: Int): String? =
    agreed(values.map { if (it.isNullOrEmpty()) emptyList() else listOf(it) }, need).firstOrNull()

private fun rawControls(o: JsonElement?): List<JsonObject> =
    if (validateSemantics(o) != null) emptyList()
    else ((o as JsonObject)["controls"] as JsonArray).mapNotNull { c ->
        (c as? JsonObject)?.takeIf { (it["id"] as? JsonPrimitive)?.isString == true }
    }

private fun rawStr(o: JsonObject, k: String): String? =
    (o[k] as? JsonPrimitive)?.takeIf { it.isString }?.content?.let(Js::trim)

/**
 * Several learned runs of the same map merged into one answer in the same shape: what at least two
 * of them agree on (all of them when there are fewer than two). Unusable runs are left out.
 */
fun consensus(outs: List<JsonElement?>): JsonElement? {
    val ok = outs.filter { validateSemantics(it) == null }.map { it as JsonObject }
    if (ok.isEmpty()) return outs.firstOrNull()
    val need = minOf(2, ok.size)
    val ids = LinkedHashSet(ok.flatMap { o -> rawControls(o).map { (it["id"] as JsonPrimitive).content } }).toList()
    val controls = ids.map { id ->
        val runs = ok.mapNotNull { o -> rawControls(o).firstOrNull { (it["id"] as JsonPrimitive).content == id } }
        fun optionEntries(c: JsonObject) = ((c["optionAliases"] as? JsonArray) ?: JsonArray(emptyList()))
        val options = LinkedHashSet(runs.flatMap { c ->
            optionEntries(c).mapNotNull { x -> ((x as? JsonObject)?.get("option") as? JsonPrimitive)?.takeIf { it.isString }?.content?.let(Js::trim) }
        }).toList()
        val optionAliases = options.map { option ->
            option to agreed(runs.map { c ->
                optionEntries(c).filter { x ->
                    val opt = ((x as? JsonObject)?.get("option") as? JsonPrimitive)?.takeIf { it.isString }?.content
                    opt != null && Js.trim(opt).lowercase() == option.lowercase()
                }.flatMap { x -> strs((x as JsonObject)["aliases"], 20) }
            }, need)
        }.filter { it.second.isNotEmpty() }
        jo(
            "id" to id,
            "target" to (agreedOne(runs.map { rawStr(it, "target") }, need) ?: ""),
            "aliases" to agreed(runs.map { strs(it["aliases"], 50) }, need),
            "roles" to agreed(runs.map { cleanRoles(it["roles"]) }, need),
            "offOptions" to agreed(runs.map { strs(it["offOptions"], 50) }, need),
            "optionAliases" to JsonArray(optionAliases.map { (o, a) -> jo("option" to o, "aliases" to a) }),
            "noun" to (agreedOne(runs.map { rawStr(it, "noun")?.lowercase() }, need) ?: ""),
        )
    }
    return jo(
        "programWord" to (agreedOne(ok.map { rawStr(it, "programWord")?.lowercase() }, need) ?: ""),
        "usualJobs" to JsonArray(agreed(ok.map { usualJobsOf(it["usualJobs"]).kept }, need).map { jo("job" to it, "kind" to "action") }),
        "genericGoals" to agreed(ok.map { strs(it["genericGoals"], 50) }, need),
        "controls" to JsonArray(controls),
    )
}

private val PROGRAM_WORD = Regex("^[\\p{L}-]{2,20}$")

/**
 * The map with the model's semantics added. Roles and target the photo Scan already gave are kept
 * (roles are joined); everything else comes from [out]. Unknown ids and options are dropped.
 */
fun withSemantics(map: PanelMap, out: JsonElement?): PanelMap {
    if (validateSemantics(out) != null) return map
    val o = out as JsonObject
    val byId = LinkedHashMap<String, JsonObject>()
    for (e in o["controls"] as JsonArray) {
        val c = e as? JsonObject ?: continue
        val id = (c["id"] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: continue
        byId[id] = c
    }
    val controls = map.controls.map { c ->
        val s = byId[c.id] ?: return@map c
        val roles = LinkedHashSet((c.roles ?: emptyList()) + cleanRoles(s["roles"])).toList()
        val target = c.target ?: cleanTarget(s["target"])
        val aliases = strs(s["aliases"], 10)
        val opts = c.options.map { it.lowercase() }.toSet()
        val off = strs(s["offOptions"], c.options.size).filter { it.lowercase() in opts }
        val oa = ((s["optionAliases"] as? JsonArray) ?: JsonArray(emptyList())).mapNotNull { x ->
            val xo = x as? JsonObject ?: return@mapNotNull null
            val opt = (xo["option"] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: return@mapNotNull null
            if (Js.trim(opt).lowercase() !in opts) return@mapNotNull null
            OptionAliases(Js.trim(opt), strs(xo["aliases"], 5))
        }.filter { it.aliases.isNotEmpty() }
        val noun = cleanTarget(s["noun"])?.lowercase()?.takeIf { !WS_RUN.containsMatchIn(it) }
        c.copy(
            roles = roles,
            target = target ?: c.target,
            aliases = aliases.ifEmpty { c.aliases },
            offOptions = off.ifEmpty { c.offOptions },
            optionAliases = oa.ifEmpty { c.optionAliases },
            noun = noun ?: c.noun,
        )
    }
    val pw = (o["programWord"] as? JsonPrimitive)?.takeIf { it.isString }?.content?.let { Js.trim(it).lowercase() } ?: ""
    return map.copy(
        controls = controls,
        programWord = if (PROGRAM_WORD.matches(pw)) pw else "",
        usualJobs = usualJobsOf(o["usualJobs"]).kept.distinct().take(15),
        genericGoals = strs(o["genericGoals"], 8),
        semantics = SEMANTICS_VERSION,
    )
}

// ---------- Checked in plain code before saving ----------

private val BRACKETS = Regex("[\\[\\]]")

private fun centre(c: Control) = (c.box.x + c.box.w / 2) to (c.box.y + c.box.h / 2)

/** A control's own printed or plain words (label, printed text, meaning, icon). */
private fun ownWords(c: Control): Set<String> = LinkedHashSet(
    listOf(c.label, c.printedText ?: "", c.meaning ?: "", c.icon ?: "")
        .flatMap { contentWords(Js.replaceAll(it, BRACKETS, " ")) },
)

/** The nearest other control with words of its own (status lights included: they are labels). */
private fun nearestLabel(map: PanelMap, c: Control): Control? {
    val (x, y) = centre(c)
    var best: Control? = null
    var bestD = Double.POSITIVE_INFINITY
    for (o in map.controls) {
        if (o.id == c.id || ownWords(o).isEmpty()) continue
        val (ox, oy) = centre(o)
        val d = hypot(ox - x, oy - y)
        if (d < bestD) {
            bestD = d
            best = o
        }
    }
    return best
}

data class CheckedMap(val map: PanelMap, val problems: List<String>)

/** A dial or selector: turned, or picks a program or option, or steps through printed options. */
private fun isSelector(c: Control): Boolean =
    c.kind == "dial" || c.options.isNotEmpty() ||
        (c.roles ?: emptyList()).any { it == "dial" || it == "programSelector" || it == "optionSelector" }

/** A selector's off or zero positions (as written, either language), lower case. */
private fun offPositions(c: Control): Set<String> {
    val out = linkedSetOf("off", "0", "zero")
    for (o in c.offOptions ?: emptyList()) {
        val k = Js.trim(o).lowercase()
        out.add(k)
        val i = c.options.indexOfFirst { Js.trim(it).lowercase() == k }
        val printed = if (i >= 0) c.printedOptions?.getOrNull(i) else null
        if (!printed.isNullOrEmpty()) out.add(Js.trim(printed).lowercase())
    }
    return out
}

/** The words of a selector's positions, printed and English, off positions left out. */
private fun positionWords(c: Control): Set<String> {
    val off = offPositions(c)
    return LinkedHashSet(
        (c.options + (c.printedOptions ?: emptyList()))
            .filter { Js.trim(it).lowercase() !in off }
            .flatMap { contentWords(it) },
    )
}

/**
 * Generic checks on learned semantics, before the map is saved (no appliance words): a control's
 * target shares a word with its own label, its group or its nearest label (for a dial or selector,
 * also its printed positions), else its meaning is the target; a dial's or selector's target is
 * never an off or zero position, and when neither passes it is "<appliance> program dial"; a
 * control with a printed label keeps it among its aliases.
 */
fun checkSemantics(map: PanelMap): CheckedMap {
    val problems = mutableListOf<String>()
    val controls = map.controls.map { c ->
        if (c.statusLight == true) return@map c
        var next = c
        val target = c.target
        if (!target.isNullOrEmpty()) {
            val sel = isSelector(c)
            val near = nearestLabel(map, c)
            val allowed = ownWords(c) + contentWords(c.group) + (near?.let(::ownWords) ?: emptySet()) +
                (if (sel) positionWords(c) else emptySet())
            val off = if (sel) offPositions(c) else emptySet()
            fun ok(t: String) = contentWords(t).any { it in allowed } && Js.trim(t).lowercase() !in off
            if (!ok(target)) {
                val meaning = Js.trim(Js.replaceAll(meaningOf(c), BRACKETS, ""))
                val chosen = when {
                    !sel -> meaning
                    meaning.isNotEmpty() && ok(meaning) -> meaning
                    else -> "${map.appliance} program dial"
                }
                problems.add("${c.id}: target \"$target\" not kept (not its label, group, nearest label or positions, or an off position); \"$chosen\" used")
                next = next.copy(target = chosen.ifEmpty { null })
            }
        }
        val printed = squash(c.printedText ?: "")
        val aliases = c.aliases
        if (aliases != null && printed.isNotEmpty() && contentWords(printed).isNotEmpty()) {
            if (aliases.none { it.lowercase() == printed.lowercase() }) {
                next = next.copy(aliases = listOf(printed) + aliases)
                problems.add("${c.id}: printed label \"$printed\" added to its aliases")
            }
        }
        next
    }
    return CheckedMap(map.copy(controls = controls), problems)
}

/** The map with its learned semantics: the runs merged, added to the map, then checked. */
fun learnedMap(map: PanelMap, runs: List<JsonElement?>): CheckedMap {
    val merged = if (runs.size > 1) consensus(runs) else runs.firstOrNull()
    val added = withSemantics(map, merged)
    if (added === map) return CheckedMap(map, listOf("no usable semantics"))
    return checkSemantics(added)
}

// ---------- Matching a goal to controls ----------

/** Every name a person might use for this control: label, meaning, target, hold job, aliases. */
fun namesOf(c: Control): List<String> =
    (listOf(c.label, c.meaning ?: "", c.target ?: "", c.holdFunction ?: "") + (c.aliases ?: emptyList()))
        .map(Js::trim).filter { it.isNotEmpty() }

/** Every word this control is called, does or offers (names, job, options and their words). */
fun controlWords(c: Control): Set<String> {
    val all = namesOf(c) + listOf(c.function, c.printedText ?: "", c.icon ?: "") + c.options +
        (c.optionAliases ?: emptyList()).flatMap { it.aliases }
    return LinkedHashSet(all.flatMap { contentWords(it) })
}

/**
 * Does the goal share a word with what a control is called (label, meaning, target, aliases) or
 * offers (its options and their everyday words)? "Can't do" is only ever said when it doesn't.
 */
fun panelMatches(map: PanelMap, goal: String): Boolean {
    val g = contentWords(goal)
    if (g.isEmpty()) return false
    return map.controls.any { c ->
        if (c.statusLight == true) return@any false
        val names = namesOf(c) + c.options + (c.optionAliases ?: emptyList()).flatMap { it.aliases }
        names.any { n -> contentWords(n).any { it in g } }
    }
}

/** The appliance's usual job the goal names ("keep it warm" → "keep warm"), if any. */
fun usualJob(map: PanelMap, goal: String): String? =
    (map.usualJobs ?: emptyList()).firstOrNull { contentWords(it).isNotEmpty() && goalMentions(goal, it) }

/** The controls that are this job: every word of the job is among the control's words. */
fun jobControls(map: PanelMap, job: String): List<Control> {
    val j = contentWords(job)
    return map.controls.filter { c ->
        if (c.statusLight == true || j.isEmpty()) false
        else {
            val w = controlWords(c)
            j.all { it in w }
        }
    }
}

/** The option of x whose everyday words the goal uses, when exactly one fits ("towels" → Cottons). */
fun aliasOption(x: Control, goal: String): String? {
    val hits = (x.optionAliases ?: emptyList())
        .filter { o -> o.aliases.any { goalMentions(goal, it) } }
        .mapNotNull { o -> x.options.firstOrNull { it.lowercase() == o.option.lowercase() } }
    val one = LinkedHashSet(hits).toList()
    return if (one.size == 1) one[0] else null
}

/** A control's verbs: the first word of each everyday phrasing and its meaning ("start it" → start). */
private fun verbs(c: Control): Set<String> {
    val firsts = (c.aliases ?: emptyList()).map { Js.split(it, WS_RUN).firstOrNull() ?: "" }
    return LinkedHashSet((firsts + meaningOf(c)).flatMap { contentWords(it) })
}

/** Does the goal use one of these controls' verbs? null when none of them has everyday words. */
fun goalUsesVerbOf(controls: List<Control>, goal: String): Boolean? {
    val withWords = controls.filter { !it.aliases.isNullOrEmpty() }
    if (withWords.isEmpty()) return null
    val g = contentWords(goal)
    return withWords.any { c -> verbs(c).any { it in g } }
}

// ---------- Roles ----------

/** Does control c play role r? From the Scan's roles; a control with none uses [byWords]. */
fun hasRole(c: Control, r: String, byWords: (Control) -> Boolean): Boolean =
    c.roles?.contains(r) ?: byWords(c)

/** Some control of this map has no roles, so a word fallback may be used (logged in `fired`). */
fun usesWordFallback(map: PanelMap): Boolean = map.controls.any { it.roles == null }
