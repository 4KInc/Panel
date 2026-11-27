package com.heartlinmachado.panel.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject

/** Rotated or sideways photos (2a), port of orient.ts. */
fun uprightOf(v: JsonElement?): Int {
    val p = v as? JsonPrimitive ?: return 0
    if (p.isString) return 0
    val d = p.doubleOrNull ?: return 0
    val n = ((Math.round(d / 90).toInt() * 90) % 360 + 360) % 360
    return if (n == 90 || n == 180 || n == 270) n else 0
}

/** The turn that makes the text upright, from the edge the tops of the letters point to. */
fun uprightFromTextTop(edge: String): Int = when (edge.trim().lowercase()) {
    "right" -> 270
    "left" -> 90
    "bottom" -> 180
    else -> 0
}

/** Sideways photos: which of two small copies, turned 90° (A) and 270° (B), reads normally. */
const val UPRIGHT_PICK_PROMPT =
    "Two copies of the same photo of an appliance control panel, turned different ways. In which one does the printed text on the panel read normally, left to right, with the letters the right way up? Answer A or B."
val UPRIGHT_PICK_SCHEMA: JsonObject = buildJsonObject {
    put("type", "object")
    putJsonObject("properties") { putJsonObject("upright") { put("type", "string"); putJsonArray("enum") { add("A"); add("B") } } }
    putJsonArray("required") { add("upright") }
}
const val UPRIGHT_PICK_SIZE = 768

/** The pick's answer (JSON text) → the turn: A = 90, B = 270; null if unreadable. */
fun pickedTurn(text: String): Int? {
    val v = runCatching {
        (Json.parseToJsonElement(text.replace(Regex("^```(?:json)?\\s*|\\s*```$"), "")) as? JsonObject)?.get("upright")
    }.getOrNull() as? JsonPrimitive
    return when (v?.takeIf { it.isString }?.content) { "A" -> 90; "B" -> 270; else -> null }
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
