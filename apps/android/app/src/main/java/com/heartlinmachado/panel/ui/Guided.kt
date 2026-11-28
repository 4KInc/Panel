package com.heartlinmachado.panel.ui

import android.os.Build
import android.view.HapticFeedbackConstants
import android.view.View
import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heartlinmachado.panel.R
import com.heartlinmachado.panel.core.Box as CBox
import com.heartlinmachado.panel.core.ENGLISH
import com.heartlinmachado.panel.core.Voice
import com.heartlinmachado.panel.core.Frame
import com.heartlinmachado.panel.core.FrameOpts
import com.heartlinmachado.panel.core.PanelMap
import com.heartlinmachado.panel.core.Stage
import com.heartlinmachado.panel.core.Step
import com.heartlinmachado.panel.core.StepView
import com.heartlinmachado.panel.core.frameFor
import com.heartlinmachado.panel.core.guidedSteps
import com.heartlinmachado.panel.core.keycapBox
import com.heartlinmachado.panel.core.regionFrame
import com.heartlinmachado.panel.core.safetyIndex
import com.heartlinmachado.panel.core.stepDetail
import com.heartlinmachado.panel.core.stepTitle
import com.heartlinmachado.panel.core.stepUtterance
import com.heartlinmachado.panel.core.stripBox
import com.heartlinmachado.panel.core.unionBox
import com.heartlinmachado.panel.core.wholeFrame
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.min

/** Haptics: rich, short ticks (no permission needed; platform fallbacks). */
object PanelHaptics {
    fun step(v: View) = v.performHapticFeedback(if (Build.VERSION.SDK_INT >= 34) HapticFeedbackConstants.SEGMENT_TICK else HapticFeedbackConstants.CLOCK_TICK)
    fun tick(v: View) = v.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
    fun confirm(v: View) = v.performHapticFeedback(if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY)
    fun reject(v: View) = v.performHapticFeedback(if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS)
    fun key(v: View) = v.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
}

/** Draws one region of the photo (0–1 fractions), letterboxed where it leaves the photo. */
internal fun DrawScope.photoWindow(photo: ImageBitmap, f: Frame) {
    val iw = photo.width.toDouble(); val ih = photo.height.toDouble()
    val sx0 = maxOf(0.0, f.x); val sy0 = maxOf(0.0, f.y)
    val sx1 = minOf(1.0, f.x + f.w); val sy1 = minOf(1.0, f.y + f.h)
    if (sx1 <= sx0 || sy1 <= sy0) return
    val dx0 = (sx0 - f.x) / f.w * size.width; val dy0 = (sy0 - f.y) / f.h * size.height
    val dx1 = (sx1 - f.x) / f.w * size.width; val dy1 = (sy1 - f.y) / f.h * size.height
    drawImage(
        photo,
        srcOffset = IntOffset((sx0 * iw).toInt(), (sy0 * ih).toInt()),
        srcSize = IntSize(((sx1 - sx0) * iw).toInt().coerceAtLeast(1), ((sy1 - sy0) * ih).toInt().coerceAtLeast(1)),
        dstOffset = IntOffset(dx0.toInt(), dy0.toInt()),
        dstSize = IntSize((dx1 - dx0).toInt().coerceAtLeast(1), (dy1 - dy0).toInt().coerceAtLeast(1)),
    )
}

/** The real button, cropped (its box plus 15% each side), as a keycap face (the All steps list). */
@Composable
fun KeyCrop(photo: ImageBitmap, box: CBox, modifier: Modifier = Modifier, now: Boolean = false) {
    val b = keycapBox(box)
    val ratio = ((b.w * photo.width) / (b.h * photo.height).coerceAtLeast(1.0)).toFloat().coerceIn(0.4f, 4f)
    val c = panelColors
    Canvas(
        modifier.aspectRatio(ratio).clip(RoundedCornerShape(10.dp))
            .then(if (now) Modifier.border(3.dp, c.press, RoundedCornerShape(10.dp)) else Modifier),
    ) { photoWindow(photo, Frame(b.x, b.y, b.w, b.h)) }
}

private fun boxesOf(map: PanelMap, v: StepView): List<CBox> = v.targetIds.mapNotNull { id -> map.controls.find { it.id == id }?.box }

/** Where the ring goes: a box, drawn as a rounded rectangle or (round = true) a circle. */
private data class Ring(val box: CBox, val round: Boolean)

/**
 * Ring fit for an icon-only key whose map box is much bigger than the icon (a glass touch panel):
 * the bounding box of the pixels that stand out from the box's own background. Falls back to a
 * circle centred on the box when nothing stands out. Display only; the map is unchanged.
 */
private fun ringFor(photo: ImageBitmap?, box: CBox, iconOnly: Boolean): Ring {
    if (!iconOnly || photo == null) return Ring(box, false)
    val x0 = (box.x * photo.width).toInt().coerceIn(0, photo.width - 1)
    val y0 = (box.y * photo.height).toInt().coerceIn(0, photo.height - 1)
    val w = (box.w * photo.width).toInt().coerceIn(1, photo.width - x0)
    val h = (box.h * photo.height).toInt().coerceIn(1, photo.height - y0)
    val px = IntArray(w * h)
    runCatching { photo.readPixels(px, x0, y0, w, h) }.onFailure { return circle(box, photo) }
    val lum = IntArray(px.size) { k -> val p = px[k]; ((p shr 16 and 255) * 299 + (p shr 8 and 255) * 587 + (p and 255) * 114) / 1000 }
    val median = lum.sorted()[lum.size / 2]
    var minX = w; var minY = h; var maxX = -1; var maxY = -1; var n = 0
    for (yy in 0 until h) for (xx in 0 until w) {
        if (abs(lum[yy * w + xx] - median) > 48) {
            n++; if (xx < minX) minX = xx; if (xx > maxX) maxX = xx; if (yy < minY) minY = yy; if (yy > maxY) maxY = yy
        }
    }
    if (n < 12 || maxX < minX) return circle(box, photo)
    val fit = CBox((x0 + minX).toDouble() / photo.width, (y0 + minY).toDouble() / photo.height, (maxX - minX + 1).toDouble() / photo.width, (maxY - minY + 1).toDouble() / photo.height)
    // Only when the icon really is much smaller than the box.
    return if (fit.w * fit.h < 0.6 * box.w * box.h) Ring(fit, false) else Ring(box, false)
}

private fun circle(box: CBox, photo: ImageBitmap): Ring {
    val sidePx = min(box.w * photo.width, box.h * photo.height)
    val w = sidePx / photo.width; val h = sidePx / photo.height
    return Ring(CBox(box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h), true)
}

/**
 * Guided steps ("Pilot Light"), the default answer screen, filling the screen: the goal and
 * progress on top, the photo framed on the control and its neighbours (~45% of the height) with a
 * small inset of the whole panel, one headline and one secondary line, and Back / Next pinned to
 * the bottom. The card scrolls only when the text is very large.
 */
@Composable
fun GuidedSteps(
    map: PanelMap,
    photo: ImageBitmap?,
    steps: List<Step>,
    /** The goal in the person's own words ("To set the fridge to 36 degrees", or a chip's words). */
    heading: String,
    reader: ReadAloud,
    safetyLine: String,
    onShowAll: () -> Unit,
    /** The answer's wording: its language and the meanings translated on the phone. */
    voice: Voice = ENGLISH,
    notes: @Composable () -> Unit,
) {
    val lang = voice.lang
    val views = remember(map, steps, voice) { guidedSteps(map, steps, false, voice) }
    // Read in the answer language when the phone has an offline voice for it, else in English.
    val readLang = readLangFor(lang, reader)
    val english = remember(map, steps, lang, readLang) { if (lang == "en" || readLang == lang) views else guidedSteps(map, steps, false) }
    if (views.isEmpty()) return
    // A new language (or meanings arriving) keeps the step the person is on.
    var i by rememberSaveable(map, steps) { mutableIntStateOf(0) }
    var replay by remember { mutableIntStateOf(0) }
    var reading by rememberSaveable { mutableStateOf(false) }
    var establish by remember(map, steps) { mutableStateOf<String?>(null) }
    val n = views.size
    val v = views[i.coerceIn(0, n - 1)]
    val view = LocalView.current
    val reduced = reducedMotion()
    val c = panelColors
    val density = LocalDensity.current.density
    val safeAt = remember(views) { safetyIndex(map, views) }
    fun go(to: Int) {
        if (to < 0 || to >= n || to == i) return
        i = to
        PanelHaptics.step(view)
    }
    BackHandler { onShowAll() }

    // A whole-appliance photo: whole, then the control strip, then the key (once per answer).
    LaunchedEffect(map, steps) {
        val s = stripBox(map)
        if (reduced || photo == null || s.w * s.h > 0.35) return@LaunchedEffect
        establish = "whole"; delay(650); establish = "strip"; delay(700); establish = null
    }
    LaunchedEffect(i, reading, readLang) {
        if (!reading || readLang == null) return@LaunchedEffect
        reader.say(listOf(if (readLang == lang) stepUtterance(v, i, n, lang) else stepUtterance(english[i.coerceIn(0, english.size - 1)], i, n)), readLang)
    }

    val boxes = boxesOf(map, v)
    val control = map.controls.find { it.id == v.targetIds.firstOrNull() }
    val iconOnly = control?.label?.trim()?.let { it.startsWith("[") && it.endsWith("]") } == true
    val ring: Ring? = when {
        boxes.isEmpty() -> null
        boxes.size > 1 -> Ring(unionBox(boxes), false)
        else -> remember(photo, boxes.first()) { ringFor(photo, boxes.first(), iconOnly) }
    }
    val watch = v.watchId?.let { id -> map.controls.find { it.id == id } }
    val title = stepTitle(v)
    val detail = stepDetail(map, v, voice)
    val stepOf = tl(lang, R.string.guided_stepOf, "i" to i + 1, "n" to n)
    val photoLabel = tl(lang, R.string.guided_photo, "what" to detail.substringBefore(" · ").ifEmpty { title })
    val nextLabel = tl(lang, R.string.guided_nextStep)
    val prevLabel = tl(lang, R.string.guided_prevStep)
    val replayLabel = tl(lang, R.string.guided_replay)

    BoxWithConstraints(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        // The photo takes the space the card doesn't (about 55% on a phone); the card never takes
        // more than 42% (it scrolls at large text sizes), so there is no empty band above Back / Next.
        val cardMax = maxHeight * 0.42f
        Column(Modifier.fillMaxSize()) {
            // Header: the goal and "Step 1 of 5", Read aloud and All steps, then segmented progress.
            Column(Modifier.padding(start = 16.dp, end = 4.dp, top = 4.dp, bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f).semantics(mergeDescendants = true) { heading() }) {
                        Text(heading, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(stepOf, style = MaterialTheme.typography.bodyLarge, color = c.muted)
                    }
                    if (readLang != null) {
                        val readLabel = if (readLang == lang) tl(lang, R.string.guided_read) else tlk(lang, R.string.read_english, "read.english")
                        val readState = tl(lang, if (reading) R.string.guided_on else R.string.guided_off)
                        IconButton(
                            onClick = { reading = !reading; if (!reading) reader.stop() },
                            modifier = Modifier.size(48.dp).semantics { contentDescription = readLabel; stateDescription = readState }.testTag("readStep"),
                        ) { Icon(painterResource(R.drawable.ic_speaker), contentDescription = null, tint = if (reading) c.press else MaterialTheme.colorScheme.onBackground) }
                    }
                    val showAllLabel = tl(lang, R.string.guided_showAll)
                    IconButton(onClick = onShowAll, modifier = Modifier.size(48.dp).semantics { contentDescription = showAllLabel }.testTag("showAll")) {
                        Icon(painterResource(R.drawable.ic_list), contentDescription = null)
                    }
                }
                Row(Modifier.fillMaxWidth().padding(end = 12.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    for (k in 0 until n)
                        Box(Modifier.weight(1f).height(6.dp).background(if (k <= i) c.press else c.outline, RoundedCornerShape(3.dp)))
                }
            }

            if (photo != null)
                BoxWithConstraints(
                    Modifier.fillMaxWidth().weight(1f).background(Color.Black)
                        .semantics { contentDescription = photoLabel }
                        .pointerInput(i, n) {
                            var dx = 0f
                            detectHorizontalDragGestures(onDragStart = { dx = 0f }, onDragEnd = {
                                if (dx < -120) go(i + 1) else if (dx > 120) go(i - 1)
                            }) { _, d -> dx += d }
                        },
                ) {
                    val stage = Stage(photo.width.toDouble(), photo.height.toDouble(), maxWidth.value.toDouble(), maxHeight.value.toDouble())
                    // Never more than one photo pixel per screen pixel: a tiny key zooms less.
                    val opts = FrameOpts(maxUpscale = (Tokens.Spotlight.maxSourceScale / density).toDouble(),
                        widthMin = Tokens.Spotlight.widthMin.toDouble(), widthMax = Tokens.Spotlight.widthMax.toDouble())
                    val target: Frame = when {
                        establish == "whole" -> wholeFrame(stage)
                        establish == "strip" -> regionFrame(stripBox(map), stage, maxUpscale = opts.maxUpscale)
                        ring != null -> frameFor(ring.box, stage, opts)
                        else -> wholeFrame(stage)
                    }
                    val fx = remember { Animatable(target.x.toFloat()) }
                    val fy = remember { Animatable(target.y.toFloat()) }
                    val fw = remember { Animatable(target.w.toFloat()) }
                    val fh = remember { Animatable(target.h.toFloat()) }
                    LaunchedEffect(target, replay) {
                        val (damping, stiffness) = if (establish != null) Tokens.Spring.slowSpatial else Tokens.Spring.defaultSpatial
                        val spec = spring<Float>(dampingRatio = damping, stiffness = stiffness)
                        if (reduced) {
                            fx.snapTo(target.x.toFloat()); fy.snapTo(target.y.toFloat()); fw.snapTo(target.w.toFloat()); fh.snapTo(target.h.toFloat())
                        } else {
                            launch { fx.animateTo(target.x.toFloat(), spec) }
                            launch { fy.animateTo(target.y.toFloat(), spec) }
                            launch { fh.animateTo(target.h.toFloat(), spec) }
                            fw.animateTo(target.w.toFloat(), spec)
                        }
                    }
                    val pulse = remember { Animatable(0f) }
                    LaunchedEffect(i, replay) {
                        pulse.snapTo(0f)
                        if (reduced) return@LaunchedEffect
                        repeat(Tokens.Motion.pulseCycles) { pulse.snapTo(0f); pulse.animateTo(1f, tween(Tokens.Motion.pulse)) }
                        pulse.snapTo(0f)
                    }
                    val frame = Frame(fx.value.toDouble(), fy.value.toDouble(), fw.value.toDouble(), fh.value.toDouble())
                    Canvas(Modifier.matchParentSize()) { photoWindow(photo, frame) }
                    Canvas(Modifier.matchParentSize().graphicsLayer(compositingStrategy = CompositingStrategy.Offscreen)) {
                        fun rectOf(b: CBox, pad: Float): Pair<Offset, Size> {
                            val x = ((b.x - frame.x) / frame.w * size.width).toFloat() - pad
                            val y = ((b.y - frame.y) / frame.h * size.height).toFloat() - pad
                            return Offset(x, y) to Size((b.w / frame.w * size.width).toFloat() + 2 * pad, (b.h / frame.h * size.height).toFloat() + 2 * pad)
                        }
                        drawRect(c.spotlight)
                        if (ring == null || establish != null) return@Canvas
                        val (tl, sz) = rectOf(ring.box, Tokens.Spotlight.padding.toPx())
                        val r = if (ring.round) CornerRadius(sz.minDimension / 2) else CornerRadius(min(14.dp.toPx(), sz.minDimension / 2))
                        val feather = Tokens.Spotlight.feather.toPx()
                        // A soft edge: the dim fades out over `feather` dp around the ring.
                        for (k in 6 downTo 1) {
                            val g = feather * k / 6f
                            drawRoundRect(Color.Black.copy(alpha = 0.2f), tl - Offset(g, g), Size(sz.width + 2 * g, sz.height + 2 * g), CornerRadius(r.x + g), blendMode = BlendMode.DstOut)
                        }
                        drawRoundRect(Color.Black, tl, sz, r, blendMode = BlendMode.Clear)
                        drawRoundRect(c.halo, tl, sz, r, style = Stroke(Tokens.Size.haloStroke.toPx()))
                        drawRoundRect(c.press, tl, sz, r, style = Stroke(Tokens.Size.ringStroke.toPx(),
                            pathEffect = if (v.verb == "enter") PathEffect.dashPathEffect(floatArrayOf(28f, 16f)) else null))
                        if (pulse.value > 0f) {
                            val grow = 1f + (Tokens.Spotlight.pulseScale - 1f) * pulse.value
                            val gw = sz.width * grow; val gh = sz.height * grow
                            drawRoundRect(c.press.copy(alpha = 0.6f * (1f - pulse.value)), Offset(tl.x - (gw - sz.width) / 2, tl.y - (gh - sz.height) / 2), Size(gw, gh), CornerRadius(r.x * grow), style = Stroke(6.dp.toPx()))
                        }
                        if (watch != null) {
                            val (wtl, wsz) = rectOf(watch.box, 6.dp.toPx())
                            drawRoundRect(c.press, wtl, wsz, CornerRadius(12.dp.toPx()), style = Stroke(3.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(18f, 18f))))
                        }
                    }
                    // Inset: the whole control panel, with an amber dot where this step is.
                    val strip = remember(map) { stripBox(map) }
                    Canvas(
                        Modifier.align(Alignment.TopEnd).padding(10.dp).size(Tokens.Spotlight.insetSize)
                            .clip(RoundedCornerShape(12.dp)).background(Color.Black)
                            .border(2.dp, Color.White.copy(alpha = 0.7f), RoundedCornerShape(12.dp)),
                    ) {
                        val f = regionFrame(strip, Stage(photo.width.toDouble(), photo.height.toDouble(), size.width.toDouble(), size.height.toDouble()), fill = 1.0)
                        photoWindow(photo, f)
                        ring?.let { rg ->
                            val cx = ((rg.box.x + rg.box.w / 2 - f.x) / f.w * size.width).toFloat()
                            val cy = ((rg.box.y + rg.box.h / 2 - f.y) / f.h * size.height).toFloat()
                            drawCircle(Color.Black, 7.dp.toPx(), Offset(cx, cy))
                            drawCircle(c.press, 5.dp.toPx(), Offset(cx, cy))
                        }
                    }
                }

            // The card: one headline, one secondary line, the step's own control (pips, hold), notes.
            Column(
                (if (photo != null) Modifier.heightIn(max = cardMax) else Modifier.weight(1f))
                    .fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Column(
                    Modifier.semantics(mergeDescendants = true) {
                        heading()
                        contentDescription = stepUtterance(v, i, n, lang)
                        stateDescription = stepOf
                        liveRegion = LiveRegionMode.Polite
                        customActions = listOf(
                            CustomAccessibilityAction(nextLabel) { go(i + 1); true },
                            CustomAccessibilityAction(prevLabel) { go(i - 1); true },
                            CustomAccessibilityAction(replayLabel) { replay++; true },
                        )
                    },
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        title,
                        style = MaterialTheme.typography.headlineMedium.copy(fontSize = if (title.length > 24) 28.sp else 34.sp, lineHeight = if (title.length > 24) 34.sp else 40.sp, fontWeight = FontWeight.ExtraBold),
                        modifier = Modifier.testTag("stepWords"),
                    )
                    if (detail.isNotEmpty())
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Icon(painterResource(R.drawable.ic_pin), contentDescription = null, tint = c.muted, modifier = Modifier.size(20.dp))
                            Text(detail, style = MaterialTheme.typography.bodyLarge, color = c.muted)
                        }
                }
                StepControl(v, view, lang)
                if (i == safeAt)
                    Row(
                        Modifier.fillMaxWidth().background(c.sunken, RoundedCornerShape(Tokens.Radius.card)).padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Icon(painterResource(R.drawable.ic_info), contentDescription = null, tint = c.accentText)
                        Text(safetyLine, style = MaterialTheme.typography.bodyMedium)
                    }
                notes()
            }

            // Back / Next, pinned.
            Row(
                Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.background).padding(horizontal = 16.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                FilledTonalButton(
                    onClick = { go(i - 1) }, enabled = i > 0, shape = RoundedCornerShape(Tokens.Radius.control),
                    modifier = Modifier.weight(1f).heightIn(min = Tokens.Size.targetMain),
                ) { Text(tlk(lang, R.string.common_back, "guided.back")) }
                Button(
                    onClick = { if (i == n - 1) { PanelHaptics.confirm(view); onShowAll() } else go(i + 1) },
                    shape = RoundedCornerShape(Tokens.Radius.control),
                    modifier = Modifier.weight(2f).heightIn(min = Tokens.Size.targetHero).testTag(if (i == n - 1) "done" else "next"),
                ) { Text(if (i == n - 1) tl(lang, R.string.guided_done) else tlk(lang, R.string.common_next, "guided.next"), style = MaterialTheme.typography.titleLarge) }
            }
        }
    }
}

/** The step's own control: press N× pips, a hold button to practise with, the light to watch. */
@Composable
private fun StepControl(v: StepView, view: View, lang: String) {
    val c = panelColors
    when {
        v.verb == "pressN" && v.times != null -> {
            var count by remember(v) { mutableIntStateOf(0) }
            val counted = tl(lang, R.string.guided_counted)
            val notYet = tl(lang, R.string.guided_notYet)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(tl(lang, R.string.guided_count), style = MaterialTheme.typography.bodyLarge)
                for (k in 0 until v.times!!) {
                    val pressOf = tl(lang, R.string.guided_pressOf, "k" to k + 1, "n" to v.times)
                    Box(
                        Modifier.size(48.dp).clip(CircleShape)
                            .pointerInput(v, k) { detectTapGestures { count = if (k < count) k else k + 1; PanelHaptics.key(view) } }
                            .semantics { contentDescription = pressOf; stateDescription = if (k < count) counted else notYet; role = Role.Button },
                        contentAlignment = Alignment.Center,
                    ) {
                        Box(Modifier.size(28.dp).background(if (k < count) c.press else Color.Transparent, CircleShape).border(3.dp, if (k < count) c.press else c.line, CircleShape))
                    }
                }
            }
        }
        v.verb == "hold" && v.holdSeconds != null -> HoldToTry(v, view, lang)
        v.verb == "untilLit" && !v.until.isNullOrEmpty() && !v.until!![0].isDigit() ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(Modifier.size(20.dp).background(c.press, CircleShape).border(3.dp, c.halo, CircleShape))
                Text(tl(lang, R.string.guided_watch, "light" to v.until), style = MaterialTheme.typography.bodyLarge)
            }
    }
}

/** One round hold button: amber fills it over the hold time while pressed; a tick at the end. */
@Composable
private fun HoldToTry(v: StepView, view: View, lang: String) {
    val c = panelColors
    val secs = v.holdSeconds!!.toInt().coerceAtLeast(1)
    val fill = remember(v) { Animatable(0f) }
    var holding by remember(v) { mutableStateOf(false) }
    var done by remember(v) { mutableStateOf(false) }
    LaunchedEffect(holding) {
        if (holding) {
            done = false
            fill.snapTo(0f)
            fill.animateTo(1f, tween(secs * 1000, easing = LinearEasing))
            done = true
            PanelHaptics.confirm(view)
        } else if (!done) fill.animateTo(0f, tween(200))
    }
    val label = tl(lang, R.string.guided_hold, "s" to secs)
    val heldFor = tl(lang, R.string.guided_heldFor, "s" to secs)
    val notHeld = tl(lang, R.string.guided_notHeld)
    val practise = tl(lang, R.string.guided_practise)
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        Box(
            Modifier.size(64.dp).clip(CircleShape).background(c.sunken)
                .pointerInput(v) { detectTapGestures(onPress = { holding = true; tryAwaitRelease(); holding = false }) }
                .semantics {
                    contentDescription = label
                    role = Role.Button
                    stateDescription = if (done) heldFor else notHeld
                    onClick(label = practise) { holding = !holding; true }
                }
                .testTag("holdToTry"),
            contentAlignment = Alignment.Center,
        ) {
            Canvas(Modifier.matchParentSize()) {
                val stroke = 6.dp.toPx()
                drawCircle(c.outline, size.minDimension / 2 - stroke / 2, style = Stroke(stroke))
                drawArc(c.press, -90f, 360f * fill.value, false, Offset(stroke / 2, stroke / 2), Size(size.width - stroke, size.height - stroke), style = Stroke(stroke))
                drawCircle(c.press.copy(alpha = 0.35f * fill.value), size.minDimension / 2 - stroke)
            }
            if (done) Icon(painterResource(R.drawable.ic_check), contentDescription = null, tint = c.accentText, modifier = Modifier.size(28.dp))
            else Icon(painterResource(R.drawable.ic_hold), contentDescription = null, modifier = Modifier.size(28.dp))
        }
        Text(if (done) tl(lang, R.string.guided_held, "s" to secs) else label, style = MaterialTheme.typography.titleMedium)
    }
}
