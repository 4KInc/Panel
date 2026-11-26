package com.heartlinmachado.panel.ui

import android.provider.Settings
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.ui.graphics.lerp
import androidx.compose.runtime.remember
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** One outlined control on the photo: its box (0–1 of the photo) and its badge (step numbers). */
data class BoxMark(val x: Float, val y: Float, val w: Float, val h: Float, val badge: String)

/** Guided step: how far to zoom and where the photo sits (fractions of the frame), always filling it. */
data class Frame(val scale: Float, val left: Float, val top: Float)

fun focusFrame(m: BoxMark): Frame {
    val s = (0.3f / m.w.coerceAtLeast(0.01f)).coerceIn(1.5f, 3.2f)
    fun clamp(v: Float) = v.coerceIn(1f - s, 0f)
    return Frame(s, clamp(0.5f - (m.x + m.w / 2) * s), clamp(0.5f - (m.y + m.h / 2) * s))
}

/** True when the person turned animations off: zoom-pans become cuts, the pulse goes. */
@Composable
fun reducedMotion(): Boolean {
    val ctx = LocalContext.current
    return remember { Settings.Global.getFloat(ctx.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
}

/**
 * The saved photo with the controls to press ringed in amber (7 dp outside each control's own box,
 * on a dark halo) and a numbered badge. [focus] zooms and pans to one mark (a guided step). [found]
 * draws the Scan reveal instead: white outlines, no amber.
 */
@Composable
fun PhotoBoxes(
    photo: ImageBitmap,
    marks: List<BoxMark>,
    description: String,
    modifier: Modifier = Modifier,
    focus: BoxMark? = null,
    found: Boolean = false,
) {
    val c = panelColors
    val reduced = reducedMotion()
    val target = focus?.let(::focusFrame) ?: Frame(1f, 0f, 0f)
    val spec = if (reduced) snap<Float>() else tween<Float>(600, easing = FastOutSlowInEasing)
    val s by animateFloatAsState(target.scale, spec, label = "zoom")
    val tx by animateFloatAsState(target.left, spec, label = "panX")
    val ty by animateFloatAsState(target.top, spec, label = "panY")
    val pulse = rememberInfiniteTransition(label = "pulse")
    val p by pulse.animateFloat(0f, 1f, infiniteRepeatable(tween<Float>(1600, easing = LinearEasing), RepeatMode.Restart), label = "p")
    val ratio = photo.width.toFloat() / photo.height.coerceAtLeast(1)
    // Scan reveal: each control lights amber in turn (45 ms apart, ≤ 1.4 s in all), then settles.
    val reveal = remember(marks, found) { androidx.compose.animation.core.Animatable(if (found && !reduced) 0f else 1f) }
    androidx.compose.runtime.LaunchedEffect(marks, found) {
        if (!found || reduced || marks.isEmpty()) return@LaunchedEffect
        val total = minOf(Tokens.Motion.revealStagger * marks.size + Tokens.Motion.revealEach, Tokens.Motion.revealMax)
        reveal.animateTo(1f, tween(total, easing = LinearEasing))
    }
    BoxWithConstraints(
        modifier.fillMaxWidth().aspectRatio(ratio).clip(RoundedCornerShape(Tokens.Radius.photo)).background(Color(0xFF0D1013))
            .semantics { contentDescription = description },
    ) {
        val wPx = constraints.maxWidth.toFloat()
        val hPx = constraints.maxHeight.toFloat()
        Image(
            photo, contentDescription = null, contentScale = ContentScale.FillBounds,
            modifier = Modifier.fillMaxSize().graphicsLayer {
                transformOrigin = TransformOrigin(0f, 0f)
                scaleX = s; scaleY = s
                translationX = tx * wPx; translationY = ty * hPx
            },
        )
        // Marks are drawn in screen space (not scaled), so rings stay crisp at any zoom.
        fun at(m: BoxMark) = Pair(Offset((m.x * s + tx) * wPx, (m.y * s + ty) * hPx), Size(m.w * s * wPx, m.h * s * hPx))
        Canvas(Modifier.fillMaxSize()) {
            if (marks.isNotEmpty() && !found) drawRect(Color.Black.copy(alpha = 0.38f))
            val pad = 7.dp.toPx()
            for ((k, m) in marks.withIndex()) {
                val (tl, sz) = at(m)
                if (found) {
                    // This mark's own 0→1 within the reveal: lands, glows amber, settles to its outline.
                    val n = marks.size.toFloat()
                    val start = if (n <= 1f) 0f else k / n * 0.7f
                    val own = ((reveal.value - start) / 0.3f).coerceIn(0f, 1f)
                    if (own <= 0f) continue
                    val glow = if (reveal.value >= 1f) 0f else (1f - own)
                    drawRoundRect(c.halo, tl, sz, CornerRadius(8.dp.toPx()), style = Stroke(6.dp.toPx()), alpha = own)
                    if (glow > 0f) drawRoundRect(c.press.copy(alpha = 0.45f * glow), tl, sz, CornerRadius(8.dp.toPx()))
                    drawRoundRect(lerp(c.found, c.press, glow), tl, sz, CornerRadius(8.dp.toPx()), style = Stroke(3.dp.toPx()), alpha = own)
                    continue
                }
                val ring = tl - Offset(pad, pad)
                val ringSz = Size(sz.width + 2 * pad, sz.height + 2 * pad)
                val r = CornerRadius(12.dp.toPx())
                drawRoundRect(c.halo, ring, ringSz, r, style = Stroke(9.dp.toPx()))
                drawRoundRect(c.press, ring, ringSz, r, style = Stroke(5.dp.toPx()))
                if (focus != null && !reduced) {
                    val grow = 1f + 0.22f * p
                    val gw = ringSz.width * grow; val gh = ringSz.height * grow
                    drawRoundRect(
                        c.press.copy(alpha = (1f - p / 0.7f).coerceIn(0f, 0.9f)),
                        Offset(ring.x - (gw - ringSz.width) / 2, ring.y - (gh - ringSz.height) / 2), Size(gw, gh), r, style = Stroke(4.dp.toPx()),
                    )
                }
            }
        }
        val density = LocalDensity.current
        for (m in marks) {
            if (m.badge.isEmpty()) continue
            val (tl, sz) = at(m)
            val badge = 40.dp
            val badgePx = with(density) { badge.toPx() }
            val gap = with(density) { (if (found) 4.dp else 14.dp).toPx() }
            val cx = tl.x + sz.width / 2 - badgePx / 2
            val above = tl.y - badgePx - gap
            val y = if (above >= 0) above else tl.y + sz.height + gap
            Box(
                Modifier.offset(
                    x = with(density) { cx.coerceIn(0f, (wPx - badgePx).coerceAtLeast(0f)).toDp() },
                    y = with(density) { y.coerceIn(0f, (hPx - badgePx).coerceAtLeast(0f)).toDp() },
                )
                    .height(badge)
                    .widthIn(min = badge)
                    .border(3.dp, c.halo, CircleShape)
                    .background(if (found) c.found else c.press, CircleShape)
                    .padding(horizontal = 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(m.badge, color = if (found) Color(0xFF1E2328) else c.onPress, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1)
            }
        }
    }
}
