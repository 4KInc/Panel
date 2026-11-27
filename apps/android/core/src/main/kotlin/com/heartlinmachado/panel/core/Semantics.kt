// Port of packages/panel-core/src/semantics.ts: per-appliance semantics learned from the Scan
// (aliases, target, roles, the appliance's own words), never fixed lists. The rules read these.
package com.heartlinmachado.panel.core

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** Bumped when the semantics fields change, so older maps get them written again. */
const val SEMANTICS_VERSION = 2

/** Does this map still need its semantics written (one text-only call)? */
fun needsSemantics(map: PanelMap): Boolean = (map.semantics ?: 0) < SEMANTICS_VERSION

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
        "- usualJobs: 5–15 functions this kind of appliance commonly has its own button for (e.g. keep warm, delay start, child lock), 1–3 words each, including ones that are not in the list above; functions only, never foods, items or ingredients.",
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
        "usualJobs" to STRS,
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
        usualJobs = strs(o["usualJobs"], 15),
        genericGoals = strs(o["genericGoals"], 8),
        semantics = SEMANTICS_VERSION,
    )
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
