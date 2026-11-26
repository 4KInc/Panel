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

@Composable
fun cantText(name: String, goal: String): String {
    val c = cantLine(name, goal)
    return str(c.id, "appliance" to (c.appliance ?: stringResource(R.string.cant_appliance)), "goal" to c.goal)
}

/** The couldn't-find line: no button for the function the goal names; ask for a tap on the photo. */
@Composable
fun missingText(name: String, fn: String): String {
    val appliance = cantLine(name, "x").appliance ?: stringResource(R.string.cant_appliance)
    return str(R.string.missing_line, "fn" to fn, "appliance" to appliance)
}

/** Checking a spot the person tapped: idle, looking, nothing there, or couldn't look. */
enum class SpotState { IDLE, LOOKING, NONE, OFFLINE }
