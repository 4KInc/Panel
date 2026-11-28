// Port of packages/panel-core/src/goal.ts: reading the goal (content words, numbers, counts and
// times). No appliance-specific logic.
package com.heartlinmachado.panel.core

private val STOP: Set<String> =
    "a an the to and or on at in of for with my it its this that set make turn switch please up down then is be"
        .split(" ").toSet()
private val STEM_RE = Js.re("(ing|ed|es|s)$")
private val NON_ALNUM = Js.re("[^a-z0-9]+")
internal fun stem(w: String): String = Js.replaceFirst(w, STEM_RE, "")

fun contentWords(s: String): Set<String> = LinkedHashSet(
    Js.split(Js.replaceAll(s.lowercase(), NON_ALNUM, " "), " ")
        .filter { it.length >= 3 && it !in STOP }
        .map(::stem),
)

/** Which way a goal moves any stepper: general English direction words, not appliance words. */
val UP_WORDS = Js.re("\\b(up|more|higher|raise|increase|warmer|hotter|louder|faster|brighter|stronger|longer)\\b", ignoreCase = true)
val DOWN_WORDS = Js.re("\\b(down|less|lower|reduce|decrease|colder|cooler|quieter|softer|slower|dimmer|weaker|shorter)\\b", ignoreCase = true)
fun isDirectionWord(w: String): Boolean = UP_WORDS.containsMatchIn(w) || DOWN_WORDS.containsMatchIn(w)

private val PRINTED_HOLD = Js.re("\\s*\\bhold\\s*\\d+\\s*s(?:ec(?:ond)?s?)?\\b.*$", ignoreCase = true)

/** A label without its printed hold hint: "Display On/Off Hold 3 Sec" → "Display On/Off". */
/** Words a goal can start with when it's an instruction ("turn on auto mode", "heat for 1:30"). */
private val VERBS: Set<String> = (
    "add adjust air bake begin blend boil boost brew broil cancel change chill clean clear close " +
        "cook cool crisp defrost delay dim disable do dry drain enable fill finish freeze fry get give " +
        "grill heat hold increase decrease keep let light lock lower make melt microwave mute open " +
        "pause pick pop power program put raise reheat remove reset resume rinse roast run schedule " +
        "select set show soak spin start steam stop switch toast turn unlock unmute use warm wash"
    ).split(" ").toSet()
private val FIRST_WORD = Js.re("^\\s*([A-Za-z]+)")

/** True when the goal starts with a verb ("Turn on auto mode"), not a thing ("highest fan speed"). */
fun startsWithVerb(goal: String): Boolean {
    val first = FIRST_WORD.find(goal)?.groupValues?.get(1)?.lowercase()
    return !first.isNullOrEmpty() && first in VERBS
}

fun printedName(label: String): String {
    val l = oneLine(label)
    return Js.trim(Js.replaceFirst(l, PRINTED_HOLD, "")).ifEmpty { l }
}

/** Does the goal name this label/phrase? Every content word of the phrase must appear in the goal. */
fun goalMentions(goal: String, phrase: String): Boolean {
    val p = contentWords(phrase)
    if (p.isEmpty()) return false
    val g = contentWords(goal)
    return p.all { it in g }
}

private val DIGITS_ONLY = Js.re("^\\d+$")

/** Does the goal name this option? Numbers match as whole numbers; words as in goalMentions. */
fun goalNamesOption(goal: String, option: String): Boolean {
    val o = Js.trim(option)
    if (DIGITS_ONLY.containsMatchIn(o)) return Js.re("(^|[^\\d])$o([^\\d]|$)").containsMatchIn(goal)
    return goalMentions(goal, o)
}

/** Any content word shared. */
fun goalOverlaps(goal: String, phrase: String): Boolean {
    val g = contentWords(goal)
    return contentWords(phrase).any { it in g }
}

internal val NUMBER_WORDS: Map<String, Int> = mapOf(
    "one" to 1, "two" to 2, "three" to 3, "four" to 4, "five" to 5,
    "six" to 6, "seven" to 7, "eight" to 8, "nine" to 9, "ten" to 10,
)

private val TARGET_A = Js.re("\\b(?:to|at)\\s+(\\d{2,3})\\b(?!\\s*(?:min|sec|second|minute|hour|time|%))")
// With "degrees" or "°" any number is a temperature (a freezer at 0, a fridge at 4 °C, -18).
private val TARGET_B = Js.re("(?<![\\d.])(-?\\d{1,3})\\s*(?:degrees?|°)")

/** A target value the goal sets ("set it to 73", "72 degrees"); not times, power levels or counts. */
fun numberTarget(goal: String): Double? {
    val g = goal.lowercase()
    val m = TARGET_A.find(g) ?: TARGET_B.find(g)
    return m?.let { Js.toNumber(it.groupValues[1]) }
}

private val COUNT_RE =
    Js.re("\\b(\\d+|one|two|three|four|five|six|seven|eight|nine|ten)\\s+(?:times|channels?|steps?|notches?|levels?)\\b")

/** "two channels", "3 times" → 2/3. */
fun countFromGoal(goal: String): Double? {
    val m = COUNT_RE.find(goal.lowercase()) ?: return null
    val w = m.groupValues[1]
    if (w.isEmpty()) return null
    return NUMBER_WORDS[w]?.toDouble() ?: Js.toNumber(w)
}

private val COLON_RE = Js.re("\\b(\\d{1,2}):(\\d{2})\\b")
private val MIN_RE = Js.re("(\\d+)\\s*(?:minutes?|mins?)\\b")
private val SEC_RE = Js.re("(\\d+)\\s*(?:seconds?|secs?)\\b")

fun timeDigitsOf(goal: String): String? {
    val g = goal.lowercase()
    COLON_RE.find(g)?.let { return Js.num(Js.toNumber(it.groupValues[1])) + it.groupValues[2] }
    val min = MIN_RE.find(g)
    val sec = SEC_RE.find(g)
    if (min != null) {
        val s = if (sec != null) Js.toNumber(sec.groupValues[1]) else 0.0
        return Js.num(Js.toNumber(min.groupValues[1])) + Js.padStart(Js.num(s), 2)
    }
    if (sec != null) return Js.num(Js.toNumber(sec.groupValues[1]))
    return null
}

private val STEP_VERBS =
    ("open close go press push turn set switch start stop cook run wash dry add select choose change lock unlock " +
        "hold return pause resume heat cool raise lower increase decrease mute show").split(" ")
private val SPLIT_RE = Js.re(
    listOf(
        "\\s*,?\\s*\\band then\\b\\s*",
        "\\s*,?\\s*\\bafter that\\b,?\\s*",
        "\\s*,?\\s*\\bthen\\b\\s*",
        "\\s*;\\s*",
        "\\s*,\\s*(?=(?:${STEP_VERBS.joinToString("|")})\\b)",
    ).joinToString("|"),
    ignoreCase = true,
)
private val LEAD_AND = Js.re("^(?:and|,)\\s+", ignoreCase = true)
private val HAS_DIGIT = Js.re("\\d")

/**
 * Split a goal with several instructions into ordered sub-goals, in code (no model call).
 * At most [max] parts (the rest stays in the last part).
 */
fun splitGoal(goal: String, max: Int = 3): List<String> {
    val parts = Js.split(goal, SPLIT_RE)
        .map { Js.replaceFirst(Js.trim(it), LEAD_AND, "") }
        .filter { contentWords(it).isNotEmpty() || HAS_DIGIT.containsMatchIn(it) }
    if (parts.size <= max) return parts.ifEmpty { listOf(Js.trim(goal)) }
    return parts.subList(0, max - 1) + parts.subList(max - 1, parts.size).joinToString(", then ")
}

private val HALF_POWER = Js.re("\\bhalf\\s*(?:-\\s*)?power\\b")
private val FULL_POWER = Js.re("\\b(?:full|high|max(?:imum)?)\\s+power\\b")
private val PCT_A = Js.re("\\b(\\d{1,3})\\s*%\\s*power\\b")
private val PCT_B = Js.re("\\bpower\\s*(?:level\\s*)?(?:of\\s*)?(\\d{1,3})\\s*%")
private val LVL_A =
    Js.re("\\bpower\\s*(?:level\\s*)?(?:of\\s*|to\\s*|at\\s*)?(\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\\b")
private val LVL_B = Js.re("\\b(?:level|power)\\s+(\\d{1,2})\\b")

/** A power level the goal states, on a 1–10 scale. Null when the goal names no power. */
fun powerFromGoal(goal: String): Int? {
    val g = goal.lowercase()
    if (HALF_POWER.containsMatchIn(g)) return 5
    if (FULL_POWER.containsMatchIn(g)) return 10
    val pct = PCT_A.find(g) ?: PCT_B.find(g)
    if (pct != null && pct.groupValues[1].isNotEmpty()) {
        val v = Math.round(Js.toNumber(pct.groupValues[1]) / 10)
        return if (v >= 1 && v <= 10) v.toInt() else null
    }
    val lvl = LVL_A.find(g) ?: LVL_B.find(g)
    if (lvl != null && lvl.groupValues[1].isNotEmpty()) {
        val w = lvl.groupValues[1]
        val v = NUMBER_WORDS[w]?.toDouble() ?: Js.toNumber(w)
        return if (v >= 1 && v <= 10) v.toInt() else null
    }
    return null
}

/** Total seconds the goal asks for, from timeDigitsOf. */
fun goalSeconds(goal: String): Double? {
    val d = timeDigitsOf(goal) ?: return null
    if (d.length <= 2) return Js.toNumber(d)
    return Js.toNumber(d.substring(0, d.length - 2)) * 60 + Js.toNumber(d.substring(d.length - 2))
}

private val DIGIT_RUN = Js.re("\\d+")
private val NON_LETTERS = Js.re("[^a-z]+")

/** Every whole number written in the goal, as digits or number words. */
fun goalNumbers(goal: String): List<Double> {
    val g = goal.lowercase()
    val out = DIGIT_RUN.findAll(g).map { Js.toNumber(it.value) }.toMutableList()
    for (w in Js.split(g, NON_LETTERS)) NUMBER_WORDS[w]?.let { out.add(it.toDouble()) }
    return out
}

/** The digit strings a goal allows on a keypad: its time, its power level and any number it writes. */
fun goalDigitStrings(goal: String): Set<String> {
    val out = LinkedHashSet(goalNumbers(goal).map { Js.num(it) })
    timeDigitsOf(goal)?.let { out.add(it) }
    powerFromGoal(goal)?.let { out.add(it.toString()) }
    return out
}

/** A printed hold with no separate hold job: holding IS how this control does its main job. */
fun holdOnly(c: Control): Boolean {
    if (c.holdUnknown == true) return false
    // A separate printed hold job means the main job is a press; only "Hold to …" says otherwise.
    if (c.pressMode == "hold") return !ownHoldJob(c) || HOLD_TO_NAME.containsMatchIn(c.label)
    if (c.holdSeconds == null) return false
    if (c.holdFunction.isNullOrEmpty()) return true
    return !ownHoldJob(c)
}

private val HOLD_TO_NAME = Regex("^\\s*hold to\\b", RegexOption.IGNORE_CASE)
private val HELD_CLAUSE = Regex("\\b(?:or|and|;)\\s+[^,;]*?\\b(?:if|when|while)\\s+(?:held|pressed\\s+and\\s+held)\\b.*$", RegexOption.IGNORE_CASE)
private val HOLD_CLAUSE = Regex("\\b(?:or\\s+|and\\s+|;\\s*)?(?:press\\s+and\\s+)?hold\\b.*$", RegexOption.IGNORE_CASE)

/** What pressing does, without any hold clause the Scan wrote into the function. */
fun pressJobWords(c: Control): Set<String> =
    contentWords(c.function.replaceFirst(HELD_CLAUSE, "").replaceFirst(HOLD_CLAUSE, ""))

/** Holding does something pressing doesn't (a word of the hold job the press job lacks). */
fun ownHoldJob(c: Control): Boolean {
    val h = c.holdFunction
    if (h.isNullOrBlank()) return false
    val own = pressJobWords(c)
    return contentWords(h).any { it !in own }
}

/** Does the goal ask for what holding this control does? */
fun goalWantsHold(goal: String, c: Control): Boolean {
    if (c.holdUnknown == true) return false
    if (holdOnly(c)) return true
    if (c.holdFunction.isNullOrEmpty()) return false
    val own = pressJobWords(c)
    val g = contentWords(goal)
    return contentWords(c.holdFunction).any { it !in own && it in g }
}

private val PLUS_TIME = Js.re("\\+\\s*\\d+\\s*(s|sec|secs|seconds?|m|min|mins|minutes?)\\b")
private val ADD_WORD = Js.re("\\b(add|adds|plus|extra|more)\\b")
private val TIME_UNIT = Js.re("\\b(sec|secs|seconds?|min|mins|minutes?|time)\\b")

/** A button whose name says it adds time ("Add 30 Sec", "+30s", "Extra minute"). */
fun addsTime(c: Control): Boolean {
    if (c.addsSeconds != null) return true
    if (c.kind != "button") return false
    // The Scan's addsTime role; maps without roles read "+30 s" / "Add 30 Sec" in its words.
    c.roles?.let { return "addsTime" in it }
    val t = "${c.label} ${c.function}".lowercase()
    return PLUS_TIME.containsMatchIn(t) || (ADD_WORD.containsMatchIn(t) && TIME_UNIT.containsMatchIn(t))
}

private val STEP_SECS = Js.re("(\\d+)\\s*(s|sec|secs|seconds?|m|min|mins|minutes?)\\b", ignoreCase = true)
private val MINUTE_WORD = Js.re("\\bminute\\b", ignoreCase = true)
private val STARTS_M = Js.re("^m", ignoreCase = true)

/** Seconds one press adds, from the confirm step or the printed label ("Add 30 Sec" → 30). */
fun stepSeconds(c: Control): Double? {
    if (c.addsSeconds != null) return c.addsSeconds
    val m = STEP_SECS.find(printedName(c.label))
        ?: return if (MINUTE_WORD.containsMatchIn(c.label)) 60.0 else null
    val n = Js.toNumber(m.groupValues[1])
    return if (STARTS_M.containsMatchIn(m.groupValues[2])) n * 60 else n
}

/** "1:30" for 90 seconds, "45 seconds" under a minute, "40 minutes" for whole minutes. */
fun clockText(seconds: Double): String {
    if (seconds < 60) return "${Js.num(seconds)} seconds"
    if (seconds % 60 == 0.0) return if (seconds == 60.0) "1 minute" else "${Js.num(seconds / 60)} minutes"
    return "${Js.num(Math.floor(seconds / 60))}:${Js.padStart(Js.num(seconds % 60), 2)}"
}

private val TRAILING_E = Js.re("e$")

private fun looseWords(s: String): Set<String> = LinkedHashSet(contentWords(s).map { Js.replaceFirst(it, TRAILING_E, "") })

/**
 * Does the goal name this option of control x? Not when the words belong to another control the
 * goal names (and the answer uses).
 */
fun optionNamed(map: PanelMap, goal: String, x: Control, option: String, used: Set<String>? = null): Boolean {
    if (!goalNamesOption(goal, option)) return false
    val ow = looseWords(option).toList()
    if (ow.isEmpty()) return true
    val tokens = looseTokens(goal)
    val inGoal = ow.minOf { w -> tokens.count { it == w } }
    val g = tokens.toSet()
    val byControls = map.controls
        .filter { y -> y.id != x.id && (used == null || y.id in used) }
        .count { y ->
            val yw = looseTokens(printedName(y.label))
            ow.all { it in yw } && yw.any { it !in ow && it in g }
        }
    val one = if (ow.size == 1) ow[0] else null
    val byVerb = if (!one.isNullOrEmpty() && looseTokens(map.appliance).any { it != one && it.startsWith(one) }) 1 else 0
    return inGoal > byControls + byVerb
}

private fun looseTokens(s: String): List<String> =
    Js.split(Js.replaceAll(s.lowercase(), NON_ALNUM, " "), " ")
        .filter { it.length >= 3 && it !in STOP }
        .map { Js.replaceFirst(stem(it), TRAILING_E, "") }

private val ANSWER_NUM = Js.re("(\\d+(?:\\.\\d+)?)")
private val A_MINUTE = Js.re("\\b(a|one)\\s+minute\\b")
private val MIN_PREFIX = Js.re("\\bmin")

/** An answer in plain words: minutes and seconds are parsed. */
fun secondsFromAnswer(text: String): Long? {
    val t = text.lowercase()
    val n = ANSWER_NUM.find(t)
    val v = if (n != null) Js.toNumber(n.groupValues[1]) else if (A_MINUTE.containsMatchIn(t)) 1.0 else return null
    return Math.round(if (MIN_PREFIX.containsMatchIn(t)) v * 60 else v)
}
