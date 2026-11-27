package com.heartlinmachado.panel.core

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull

/** Rotated or sideways photos (2a), port of orient.ts. */
fun uprightOf(v: JsonElement?): Int {
    val p = v as? JsonPrimitive ?: return 0
    if (p.isString) return 0
    val d = p.doubleOrNull ?: return 0
    val n = ((Math.round(d / 90).toInt() * 90) % 360 + 360) % 360
    return if (n == 90 || n == 180 || n == 270) n else 0
}

private fun r4(n: Double): Double = Math.round(n * 1e4) / 1e4

/** A box (0–1 of the photo) after the photo turns [deg] clockwise. */
fun rotateBox(b: Box, deg: Int): Box {
    val o = when (deg) {
        90 -> Box(1 - (b.y + b.h), b.x, b.h, b.w)
        180 -> Box(1 - (b.x + b.w), 1 - (b.y + b.h), b.w, b.h)
        270 -> Box(b.y, 1 - (b.x + b.w), b.h, b.w)
        else -> b
    }
    return Box(r4(o.x), r4(o.y), r4(o.w), r4(o.h))
}

/** The map after the photo turns [deg] clockwise: every box moved, nothing else changed. */
fun rotateMap(map: PanelMap, deg: Int): PanelMap {
    val rest = map.copy(upright = null)
    if (deg != 90 && deg != 180 && deg != 270) return rest
    return rest.copy(controls = map.controls.map { it.copy(box = rotateBox(it.box, deg)) })
}
