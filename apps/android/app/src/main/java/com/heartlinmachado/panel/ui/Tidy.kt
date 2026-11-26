package com.heartlinmachado.panel.ui

import com.heartlinmachado.panel.core.Control

/**
 * Display only (the Scan reveal and the Quick check), as on web: controls in one group are drawn
 * the same size, centred on their own spot, and shrunk together until no two outlines overlap.
 * The saved map is never changed. Badges are the list position.
 */
fun tidyMarks(controls: List<Control>, gap: Float = 0.006f): List<BoxMark> {
    val out = HashMap<String, BoxMark>()
    for (g in controls.groupBy { it.group.ifEmpty { it.id } }.values) {
        if (g.size < 2) {
            g.forEach { out[it.id] = BoxMark(it.box.x.toFloat(), it.box.y.toFloat(), it.box.w.toFloat(), it.box.h.toFloat(), "") }
            continue
        }
        val w0 = g.map { it.box.w }.sorted()[g.size / 2].toFloat()
        val h0 = g.map { it.box.h }.sorted()[g.size / 2].toFloat()
        fun at(c: Control, f: Float): BoxMark {
            val cx = (c.box.x + c.box.w / 2).toFloat(); val cy = (c.box.y + c.box.h / 2).toFloat()
            return BoxMark(cx - w0 * f / 2, cy - h0 * f / 2, w0 * f, h0 * f, "")
        }
        fun hit(a: BoxMark, b: BoxMark) = a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap
        var f = 1f
        while (f > 0.4f && g.indices.any { i -> (i + 1 until g.size).any { j -> hit(at(g[i], f), at(g[j], f)) } }) f *= 0.95f
        g.forEach { out[it.id] = at(it, f) }
    }
    return controls.mapIndexed { i, c -> (out[c.id] ?: BoxMark(0f, 0f, 0f, 0f, "")).copy(badge = "${i + 1}") }
}
