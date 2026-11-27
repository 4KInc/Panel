package com.heartlinmachado.panel.core

/** Two-button holds (2c), port of holds.ts. */
fun holdPairs(map: PanelMap): List<Pair<Control, Control>> {
    val out = ArrayList<Pair<Control, Control>>()
    val seen = HashSet<String>()
    for (c in map.controls) {
        val o = c.holdWith?.let { byId(map, it) } ?: continue
        if (o.id == c.id || c.id in seen || o.id in seen) continue
        seen.add(c.id); seen.add(o.id)
        out.add(c to o)
    }
    return out
}

/** The one two-button hold the goal asks for, or null. */
fun pairHold(map: PanelMap, goal: String): Step? {
    val hits = holdPairs(map).filter { (a, b) -> goalWantsHold(goal, a) || goalWantsHold(goal, b) }
    if (hits.size != 1) return null
    val (a, b) = hits[0]
    val seconds = a.holdSeconds ?: b.holdSeconds
    return Step(controlId = a.id, action = "hold", withId = b.id, seconds = seconds, hasSeconds = true)
}

/** A hold step on one button of a pair holds both: never half a two-button hold. */
fun withPairs(map: PanelMap, steps: List<Step>): List<Step> {
    val out = ArrayList<Step>()
    for (s in steps) {
        val c = byId(map, s.controlId)
        val other = c?.holdWith?.let { byId(map, it) }
        if (s.action == "hold" && other != null && s.withId == null) {
            if (out.lastOrNull()?.controlId == other.id) out.removeAt(out.size - 1)
            val sec = s.seconds ?: c.holdSeconds
            out.add(s.copy(withId = other.id, seconds = sec, hasSeconds = true))
            continue
        }
        val last = out.lastOrNull()
        if (last?.withId == s.controlId && (s.action == "hold" || s.action == "press")) continue
        out.add(s)
    }
    return out
}

/** Scan output: keep only pairs that point at another control, and mark both sides. */
fun linkHoldPairs(controls: List<Control>): List<Control> {
    val ids = controls.map { it.id }.toSet()
    val out = controls.map { c -> if (c.holdWith == null || c.holdWith == c.id || c.holdWith !in ids) c.copy(holdWith = null) else c }
    return out.map { c ->
        if (c.holdWith != null) c
        else {
            val from = out.find { it.holdWith == c.id }
            if (from == null) c
            else c.copy(holdWith = from.id, holdSeconds = c.holdSeconds ?: from.holdSeconds, holdFunction = c.holdFunction ?: from.holdFunction)
        }
    }
}
