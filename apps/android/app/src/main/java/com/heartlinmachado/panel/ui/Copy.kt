package com.heartlinmachado.panel.ui

import androidx.annotation.StringRes
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import com.heartlinmachado.panel.R

/**
 * Every word on screen comes from res/values/strings.xml, generated from docs/COPY.md. Placeholders
 * are `{name}` (as on the web), filled here; never `%s`.
 */
fun String.fill(vararg p: Pair<String, Any?>): String =
    p.fold(this) { s, (k, v) -> s.replace("{$k}", v?.toString() ?: "") }

/** A string from strings.xml with its `{placeholders}` filled. */
@Composable
fun str(@StringRes id: Int, vararg p: Pair<String, Any?>): String = stringResource(id).fill(*p)

/** The can't-do line, as in COPY.md: which string, and its {appliance} and {goal}. */
data class CantLine(@StringRes val id: Int, val appliance: String?, val goal: String)

/**
 * "This dryer can't make toast." / "This washer can't do “the 15 minute wash”." The appliance is
 * the name without anything in brackets, lower case; null (→ cant.appliance) when that is empty or
 * longer than three words. The goal is as typed, trimmed, without end punctuation.
 */
fun cantLine(name: String, goal: String): CantLine {
    val a = name.replace(Regex("\\([^)]*\\)"), " ").trim().replace(Regex("\\s+"), " ").lowercase()
    val appliance = a.takeIf { it.isNotEmpty() && it.split(' ').size <= 3 }
    val g = goal.trim().trimEnd('.', '!', '?', ',', ';', ':').trim()
    val first = g.substringBefore(' ')
    val doForm = g.isEmpty() || first.firstOrNull()?.isDigit() == true || first.lowercase() in setOf("a", "an", "the", "some", "my")
    return CantLine(if (doForm) R.string.cant_do else R.string.cant_verb, appliance, g)
}

/**
 * A job the appliance doesn't do (decided in code): "This washer doesn't dry." Other languages use
 * the can't-do template with the job in that language ("Dit apparaat kan “drogen” niet.").
 */
@Composable
fun lacksText(name: String, verb: String, lang: String = "en", tr: (String) -> String = { it }): String {
    val c = cantLine(name, verb)
    val appliance = c.appliance ?: stringResource(R.string.cant_appliance)
    if (lang == "en") return str(R.string.cant_lacks, "appliance" to appliance, "verb" to verb)
    val a = c.appliance?.let(tr) ?: tl(lang, R.string.cant_appliance)
    return tl(lang, R.string.cant_verb, "appliance" to a, "goal" to tr(verb))
}

@Composable
fun cantText(name: String, goal: String, lang: String = "en", tr: (String) -> String = { it }): String {
    val c = cantLine(name, goal)
    val appliance = c.appliance ?: stringResource(R.string.cant_appliance)
    if (lang == "en") return str(c.id, "appliance" to appliance, "goal" to c.goal)
    val a = c.appliance?.let(tr) ?: tl(lang, R.string.cant_appliance)
    return tl(lang, c.id, "appliance" to a, "goal" to c.goal)
}

/** The couldn't-find line: no button for the function the goal names; ask for a tap on the photo. */
@Composable
fun missingText(name: String, fn: String, lang: String = "en", tr: (String) -> String = { it }): String {
    val appliance = cantLine(name, "x").appliance
    if (lang == "en") return str(R.string.missing_line, "fn" to fn, "appliance" to (appliance ?: stringResource(R.string.cant_appliance)))
    return tl(lang, R.string.missing_line, "fn" to tr(fn), "appliance" to (appliance?.let(tr) ?: tl(lang, R.string.cant_appliance)))
}

/** Checking a spot the person tapped: idle, looking, nothing there, or couldn't look. */
enum class SpotState { IDLE, LOOKING, NONE, OFFLINE }
