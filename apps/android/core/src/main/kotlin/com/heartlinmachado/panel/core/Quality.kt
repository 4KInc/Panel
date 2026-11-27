package com.heartlinmachado.panel.core

/** Photo quality (2b), port of quality.ts: too dark, a glare, or too blurry, before a Scan. */
const val QUALITY_SIZE = 512

data class PhotoStats(val sharpness: Double, val bright: Int, val glare: Double)

fun photoStats(gray: DoubleArray, width: Int, height: Int): PhotoStats {
    val n = width * height
    val hist = IntArray(256)
    var blown = 0
    for (i in 0 until n) {
        val v = Math.round(gray.getOrElse(i) { 0.0 }).toInt().coerceIn(0, 255)
        hist[v]++
        if (v >= 245) blown++
    }
    var seen = 0
    var bright = 255
    for (v in 0 until 256) {
        seen += hist[v]
        if (seen >= 0.95 * n) { bright = v; break }
    }
    var sum = 0.0
    var sq = 0.0
    var m = 0
    for (y in 1 until height - 1) for (x in 1 until width - 1) {
        val i = y * width + x
        val lap = gray[i - 1] + gray[i + 1] + gray[i - width] + gray[i + width] - 4 * gray[i]
        sum += lap
        sq += lap * lap
        m++
    }
    val mean = if (m > 0) sum / m else 0.0
    val sharp = if (m > 0) sq / m - mean * mean else 0.0
    fun r1(x: Double) = Math.round(x * 10) / 10.0
    return PhotoStats(r1(sharp), bright, r1(if (n > 0) (100.0 * blown) / n else 0.0))
}

/** "dark" | "glare" | "blurry", darkness first, or null when the photo is fine. */
fun photoIssue(s: PhotoStats): String? = when {
    s.bright < 70 -> "dark"
    s.glare > 3 -> "glare"
    s.sharpness < 40 -> "blurry"
    else -> null
}

/** Grayscale from RGBA bytes, the usual luma weights. */
fun grayFromRgba(rgba: IntArray): DoubleArray =
    DoubleArray(rgba.size / 4) { i -> (299.0 * rgba[4 * i] + 587.0 * rgba[4 * i + 1] + 114.0 * rgba[4 * i + 2]) / 1000 }

/** Grayscale from Android ARGB pixels (Bitmap.getPixels). */
fun grayFromArgb(px: IntArray): DoubleArray =
    DoubleArray(px.size) { i ->
        val p = px[i]
        (299.0 * ((p shr 16) and 0xff) + 587.0 * ((p shr 8) and 0xff) + 114.0 * (p and 0xff)) / 1000
    }
