package com.heartlinmachado.panel.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** One outlined control on the photo: its box (0–1 of the photo) and its badge (step numbers). */
data class BoxMark(val x: Float, val y: Float, val w: Float, val h: Float, val badge: String)

/** High-contrast outline and badge colours that read on any photo (never colour alone: numbers). */
private val OUTLINE = Color(0xFFFFD400)
private val OUTLINE_EDGE = Color.Black
private val BADGE_BG = Color.Black
private val BADGE_FG = Color(0xFFFFD400)

/**
 * The saved photo, the rest dimmed, with thick outlines around the controls to press and a numbered
 * badge above each one (below it when the box touches the top edge).
 */
@Composable
fun PhotoBoxes(photo: ImageBitmap, marks: List<BoxMark>, description: String, modifier: Modifier = Modifier) {
    val ratio = photo.width.toFloat() / photo.height.coerceAtLeast(1)
    BoxWithConstraints(modifier.fillMaxWidth().aspectRatio(ratio).semantics { contentDescription = description }) {
        val wPx = constraints.maxWidth.toFloat()
        val hPx = constraints.maxHeight.toFloat()
        Image(photo, contentDescription = null, contentScale = ContentScale.FillBounds, modifier = Modifier.fillMaxSize())
        Canvas(Modifier.fillMaxSize()) {
            if (marks.isNotEmpty()) drawRect(Color.Black.copy(alpha = 0.35f))
            for (m in marks) {
                val tl = Offset(m.x * size.width, m.y * size.height)
                val sz = Size(m.w * size.width, m.h * size.height)
                drawRect(OUTLINE_EDGE, tl, sz, style = Stroke(width = 10.dp.toPx()))
                drawRect(OUTLINE, tl, sz, style = Stroke(width = 6.dp.toPx()))
            }
        }
        val density = androidx.compose.ui.platform.LocalDensity.current
        for (m in marks) {
            val badge = 40.dp
            val badgePx = with(density) { badge.toPx() }
            val cx = (m.x + m.w / 2) * wPx - badgePx / 2
            val above = m.y * hPx - badgePx - with(density) { 4.dp.toPx() }
            val y = if (above >= 0) above else (m.y + m.h) * hPx + with(density) { 4.dp.toPx() }
            Box(
                Modifier.offset(
                    x = with(density) { cx.coerceIn(0f, (wPx - badgePx).coerceAtLeast(0f)).toDp() },
                    y = with(density) { y.coerceIn(0f, (hPx - badgePx).coerceAtLeast(0f)).toDp() },
                )
                    .size(badge)
                    .background(BADGE_BG, CircleShape)
                    .border(3.dp, BADGE_FG, CircleShape)
                    .padding(2.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(m.badge, color = BADGE_FG, fontSize = if (m.badge.length > 2) 14.sp else 20.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}
