package com.heartlinmachado.panel.core

import kotlinx.serialization.json.JsonObject

/*
 * Never a stand-in program for a job the appliance doesn't do (port of coverage.ts). Each function
 * a goal names ("quick dry": dry) must be somewhere in what the Scan learned (kind, usual jobs and
 * requests, saved tasks, every control's names, meanings, options and everyday words). A function
 * found nowhere is a can't-do that names it ("This washer doesn't dry."), decided in plain code
 * before any model call. The part of the goal the appliance can do is offered, never answered
 * silently. Spin is not dry. The regex sources are the TypeScript's, run with JS semantics (Js.re).
 */

private class Fn(val name: String, val verb: String, goal: String, on: String, en: String) {
    val goalSrc = goal
    val goal = Js.re(goal)
    val on = Js.re(on)
    val en = Js.re(en)
}

private val FNS = listOf(
    Fn(
        "dry", "dry",
        """\b(dry|drying|dried|tumble)\b|\bdro(og|gen)|\bsec(ar|ado|a|her|hage|age)\b|séch|\btrockn|\btrocken|烘干|干衣|乾燥|सुखा""",
        """\bdr(y|ying|ied|yer|ier)\b|tumble|\bdro(og|gen)|\btrock|séch|\bsec(ado|her|hage)\b|烘|乾燥""",
        """\b(dry|drying|dried|tumble)\b""",
    ),
    Fn(
        "wash", "wash",
        """\b(wash|washing|washed|launder)\b|\bwassen\b|\bwasprogramma|\bafwas|\blava(r|do|ge)?\b|\blaver\b|\bwasch|\bwäsch|洗|धो|धुलाई""",
        """wash|\bwassen\b|\bwasprogramma|\bafwas|wasch|\blav(ar|ado|age|er)\b|洗""",
        """\b(wash|washing|washed|launder)\b""",
    ),
    Fn(
        "spin", "spin",
        """\bspin|centrifug|schleuder|\bessor|脱水|स्पिन""",
        """\bspin|centrifug|schleuder|\bessor|脱水""",
        """\bspin""",
    ),
    Fn(
        "rinse", "rinse",
        """\brins|\bspoel|aclar|enjuag|\brinç|漂洗|すすぎ""",
        """\brins|\bspoel|aclar|enjuag|漂洗|すすぎ""",
        """\brins""",
    ),
    Fn(
        "cook", "cook or heat food",
        """\b(cook|cooking|bake|baking|roast|roasting|reheat|heat up|warm up)\b|\bkoken\b|\bbakken\b|opwarmen|cocinar|hornear|calentar|\bkochen\b|\bbacken\b|aufwärmen|erhitzen|\bcuire\b|réchauffer|加热|烹饪|烤|温め|焼|पका|गर्म""",
        """cook|bake|roast|heat|warm|grill|broil|micro|oven|fry|fryer|toast|popcorn|defrost|reheat|steam|kook|bak|verwarm|加热|烤""",
        """\b(cook|cooking|bake|baking|roast|roasting|reheat|heat up|warm up)\b""",
    ),
    Fn(
        "cool", "cool",
        """\b(cool|cooling|chill|chilling|colder|fridge|refrigerator|freezer)\b|\bkoel|enfri|\bkühl|refroid|制冷|冷却|冷や|ठंडा""",
        """\bcool(ing)?\b|\bchill|fridge|refrigerat|\bfreez|\bice\b|\bair condition|\bac\b|\bkoel|kühl|froid|frío|冷""",
        """\b(cool|cooling|chill|chilling|colder)\b""",
    ),
    Fn(
        "freeze", "freeze",
        """\b(freeze|freezing|frozen)\b|\bvries|\bbevries|congel|gefrier|\beinfrier|冷冻|冷凍""",
        """\bfreez(e|er|ing)\b|\bvries|congel|gefrier|冻|凍""",
        """\b(freeze|freezing|frozen)\b""",
    ),
    Fn(
        "ice", "make ice",
        """\b(ice|ice cubes?)\b|\bijs(blokjes)?\b|\bhielo\b|\beis(würfel)?\b|\bglaçons?\b|冰块|製氷|氷""",
        """\bice\b|\bijs\b|\bhielo\b|\beis\b|glaçon|冰|氷""",
        """\b(ice|ice cubes?)\b""",
    ),
    Fn(
        "fan", "have a fan",
        """\bfan\b|ventilat|\bventilador\b|\blüfter\b|风扇|ファン|पंखा""",
        """\bfan\b|ventil|airflow|air flow|blow|lüfter|风|ファン|purif""",
        """\bfan\b|ventilat""",
    ),
)

/** "Spin dry" removes water; it doesn't dry. Never counted as drying (map or goal). */
private val NOT_DRY = Js.re("""\bspin[\s-]*dr(y|ying)\b|\bcentrifug\w*\b|\bdrip[\s-]*dry\b|\bdry[\s-]*clean\w*\b""")

private fun low(s: String?): String = (s ?: "").lowercase()
private fun notDry(s: String): String = Js.replaceAll(s, NOT_DRY, " ")

private fun controlTexts(c: Control): List<String> = (
    listOf(c.label, c.meaning, c.printedText, c.function, c.holdFunction, c.target, c.icon) +
        c.options + (c.printedOptions ?: emptyList()) + (c.aliases ?: emptyList()) +
        (c.optionAliases ?: emptyList()).flatMap { listOf(it.option) + it.aliases }
    ).map(::low)

/** Everything the Scan learned about what this appliance does, lower case, "spin dry" taken out. */
fun learnedText(map: PanelMap): String = notDry(
    (
        listOf(map.appliance, map.programWord) + (map.usualJobs ?: emptyList()) + (map.genericGoals ?: emptyList()) +
            map.recipes.flatMap { r -> listOf(r.goal) + r.options.map { it.label } } +
            map.controls.filter { it.statusLight != true }.flatMap(::controlTexts)
        ).map(::low).joinToString(" | "),
)

private fun goalFunctions(goal: String): List<Fn> {
    val g = notDry(low(goal))
    return FNS.filter { it.goal.containsMatchIn(g) }
}

/** What the appliance can't do ("dry"), with what it can instead. */
data class Lacks(val fn: String, val verb: String, val tryGoal: String?, val spin: String?) {
    fun toJson(): JsonObject = jo("fn" to fn, "verb" to verb, "tryGoal" to tryGoal, "spin" to spin)
}

private val JOIN = Js.re(
    """\s*(?:,|\+|&|\bwith\b|\band\b|\bthen\b|\bplus\b|\bmet\b|\ben\b|\bcon\b|\by\b|\bmit\b|\bund\b|\bavec\b|\bet\b|\bpuis\b|\bdan\b|\bdaarna\b)\s*""",
    ignoreCase = true,
)
private val AMOUNTS = Js.re(
    """\b\d+(?:[.,]\d+)?\s*(?:minutes?|mins?|min|m|hours?|hrs?|h|uur|minuten|minutos|°\s*[cf]?|degrees?|graden)?(?=\s|$|[.,!?'’])['’]?""",
    ignoreCase = true,
)
private val TRAILING = Js.re("""\b(for|in|at|voor|op|de|para|für|pour)\s*$""", ignoreCase = true)
private val SPACES = Js.re("""\s+""")
private val EDGES = Js.re("""^[,.;:\s]+|[,.;:\s]+$""")

private fun tidy(s: String): String {
    var t = Js.replaceAll(s, AMOUNTS, " ")
    t = Js.replaceFirst(t, TRAILING, "")
    t = Js.trim(Js.replaceAll(t, SPACES, " "))
    return Js.replaceAll(t, EDGES, "")
}

/** Jobs close enough that one stands in as a suggestion for the other (laundry; cold). */
private val FAMILIES = listOf(listOf("wash", "dry", "spin", "rinse"), listOf("cool", "freeze", "ice"))
private fun family(name: String): List<String> = FAMILIES.firstOrNull { name in it } ?: listOf(name)

private fun ownJob(map: PanelMap, covered: List<Fn>, missing: Fn): Fn? {
    val near = covered.filter { it !== missing && it.name in family(missing.name) }
    val kind = notDry(low(map.appliance))
    return near.firstOrNull { it.on.containsMatchIn(kind) }
}

private fun spinName(map: PanelMap): String? {
    val spin = FNS.first { it.name == "spin" }
    for (c in map.controls) {
        if (c.statusLight == true) continue
        c.options.firstOrNull { spin.on.containsMatchIn(low(it)) }?.let { return it }
        if (spin.on.containsMatchIn(low(c.meaning ?: c.label))) return c.meaning ?: c.label
    }
    return null
}

/**
 * The first function the goal asks for that nothing on this appliance does, with the closest thing
 * it can do; null when every function the goal names is covered (or it names none).
 */
fun lacksFunction(map: PanelMap, goal: String): Lacks? {
    val asked = goalFunctions(goal)
    if (asked.isEmpty()) return null
    val text = learnedText(map)
    val missing = asked.firstOrNull { !it.on.containsMatchIn(text) } ?: return null
    val covered = FNS.filter { it.on.containsMatchIn(text) }
    val absent = asked.filter { !it.on.containsMatchIn(text) }
    val parts = Js.split(goal, JOIN).filter { it.isNotEmpty() }
    val kept = parts.filter { p -> absent.none { it.goal.containsMatchIn(notDry(low(p))) } }
    val rest = tidy(kept.joinToString(" "))
    var tryGoal: String? = null
    if (kept.size < parts.size && rest.isNotEmpty() && goalFunctions(rest).isNotEmpty()) tryGoal = rest
    else {
        val own = ownJob(map, covered, missing)
        if (own != null && !absent.all { it.en.containsMatchIn(notDry(low(goal))) }) tryGoal = own.name
        else if (own != null) {
            var swapped = notDry(low(goal))
            for (f in absent) swapped = Js.replaceAll(swapped, Js.re("(?:${f.goalSrc})[^\\s,.]*"), own.name)
            val t = tidy(swapped)
            tryGoal = if (t.isNotEmpty() && t != own.name && t.contains(own.name)) t else own.name
        }
    }
    return Lacks(
        fn = missing.name,
        verb = missing.verb,
        tryGoal = tryGoal?.let { it.substring(0, 1).uppercase() + it.substring(1) },
        // A washer's spin, said as what it is; never a microwave's turntable.
        spin = if (missing.name == "dry" && ownJob(map, covered, missing) != null) spinName(map) else null,
    )
}

/** "This washer doesn't dry." */
fun lacksLine(appliance: String, l: Lacks): String = "This $appliance doesn't ${l.verb}."

/** "Spin/Drain removes water, but it doesn't dry." */
fun spinLine(spin: String): String = "$spin removes water, but it doesn't dry."
