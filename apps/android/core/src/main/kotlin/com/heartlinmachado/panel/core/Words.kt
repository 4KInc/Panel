// Port of packages/panel-core/src/words.ts: steps in plain words for the screen and read-aloud.
package com.heartlinmachado.panel.core

const val SAFETY_LINE = "Check the display before pressing Start."

private val HOLD_TO = Js.re("\\bhold to\\s+", ignoreCase = true)
private val STARTS_DIGIT = Js.re("^\\d")

fun stepWords(map: PanelMap, s: Step): String {
    val x = byId(map, s.controlId)
    // Printed hints are not part of the name: "°C/°F Hold 3 sec" → "°C/°F".
    val label = x?.label ?: s.controlId
    val name = printedName(label)
    return when (s.action) {
        "hold" -> {
            // "Hold to Start" → "Hold Start …".
            val what = Js.trim(Js.replaceFirst(name, HOLD_TO, "")).ifEmpty { name }
            val secs = s.seconds
            "Hold $what" + if (secs != null && secs != 0.0 && !secs.isNaN()) " for ${Js.num(secs)} seconds" else " until it starts"
        }
        "turn_to" -> if (!s.until.isNullOrEmpty()) "Turn $name to ${s.until}" else "Turn the dial to $name"
        "press_until" -> {
            val alt = if (!s.altId.isNullOrEmpty()) byId(map, s.altId)?.label else null
            val u = s.until ?: "undefined"
            val until = when {
                STARTS_DIGIT.containsMatchIn(s.until ?: "") -> "the display shows $u"
                x?.group == "mode" -> "$u shows"
                else -> "$u is lit"
            }
            "Press $name${if (!alt.isNullOrEmpty()) " or $alt" else ""} until $until"
        }
        "enter" -> "Enter ${s.until ?: "the amount"} on the number pad"
        "slide" -> if (!s.until.isNullOrEmpty()) "Slide $name to ${s.until}" else "Slide $name"
        else -> "Press $name${if ((s.times ?: 1) > 1) " ${s.times} times" else ""}"
    }
}
