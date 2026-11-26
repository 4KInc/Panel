package com.heartlinmachado.panel.ui

import android.os.Build
import android.view.HapticFeedbackConstants
import android.view.View
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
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
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.intl.LocaleList
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import com.heartlinmachado.panel.R
import com.heartlinmachado.panel.core.Box as CBox
import com.heartlinmachado.panel.core.Frame
import com.heartlinmachado.panel.core.PanelMap
import com.heartlinmachado.panel.core.Stage
import com.heartlinmachado.panel.core.Step
import com.heartlinmachado.panel.core.StepView
import com.heartlinmachado.panel.core.frameFor
import com.heartlinmachado.panel.core.guidedSteps
import com.heartlinmachado.panel.core.keycapBox
import com.heartlinmachado.panel.core.regionFrame
import com.heartlinmachado.panel.core.stepUtterance
import com.heartlinmachado.panel.core.stripBox
import com.heartlinmachado.panel.core.unionBox
import com.heartlinmachado.panel.core.wholeFrame
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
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

/** The real button, cropped (its box plus 15% each side), as a keycap face. */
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

/** The stage window for a card, and the box to light. */
private fun boxesOf(map: PanelMap, v: StepView): List<CBox> = v.targetIds.mapNotNull { id -> map.controls.find { it.id == id }?.box }

/**
 * Guided steps ("Pilot Light"), the default answer screen: the photo zoomed to one control,
 * everything else dimmed, one amber ring, and a step card with a crop of the real key.
 */
@Composable
fun GuidedSteps(
    map: PanelMap,
    photo: ImageBitmap?,
    steps: List<Step>,
    groupDigits: Boolean,
    reader: ReadAloud,
    onShowAll: () -> Unit,
    footer: @Composable () -> Unit,
) {
    val views = remember(map, steps, groupDigits) { guidedSteps(map, steps, groupDigits) }
    if (views.isEmpty()) return
    var i by rememberSaveable(views) { mutableIntStateOf(0) }
    var replay by remember { mutableIntStateOf(0) }
    var reading by rememberSaveable { mutableStateOf(false) }
    var establish by remember(views) { mutableStateOf<String?>(null) }
    var hop by remember { mutableIntStateOf(0) }
    val n = views.size
    val v = views[i.coerceIn(0, n - 1)]
    val view = LocalView.current
    val reduced = reducedMotion()
    val c = panelColors
    val scope = rememberCoroutineScope()
    fun go(to: Int) {
        if (to < 0 || to >= n || to == i) return
        i = to
        PanelHaptics.step(view)
    }

    // A whole-appliance photo: whole, then the control strip, then the key (once per answer).
    LaunchedEffect(views) {
        val s = stripBox(map)
        if (reduced || photo == null || s.w * s.h > 0.35) return@LaunchedEffect
        establish = "whole"; delay(650); establish = "strip"; delay(700); establish = null
    }
    // A typed number lights each key in turn.
    LaunchedEffect(i, v.verb) {
        hop = 0
        if (v.verb != "type" || reduced) return@LaunchedEffect
        while (true) { delay(Tokens.Motion.digitHop.toLong()); hop = (hop + 1) % v.targetIds.size; PanelHaptics.tick(view) }
    }
    LaunchedEffect(i, reading) { if (reading) reader.say(listOf(stepUtterance(v, i, n))) }

    val screenH = LocalConfiguration.current.screenHeightDp
    val stageH = (screenH * 0.36f).coerceIn(220f, 460f).dp
    val boxes = boxesOf(map, v)
    val lit: CBox? = if (v.verb == "type") boxes.getOrNull(hop) ?: boxes.firstOrNull() else if (boxes.size > 1) unionBox(boxes) else boxes.firstOrNull()
    val aim: CBox? = if (boxes.size > 1) unionBox(boxes) else lit
    val control = map.controls.find { it.id == v.targetIds.firstOrNull() }
    val watch = v.watchId?.let { id -> map.controls.find { it.id == id } }
    val name = v.meaning ?: control?.label ?: v.keycap

    Column {
        // Top: segmented progress, "Step 2 of 5" (Mono), read-aloud toggle.
        Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            for (k in 0 until n)
                Box(Modifier.weight(1f).height(6.dp).background(if (k <= i) c.press else c.outline, RoundedCornerShape(3.dp)))
        }
        Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Step ${i + 1} of $n", style = PanelType.counter.copy(fontSize = Tokens.Type.title.fontSize), modifier = Modifier.weight(1f))
            if (reader.ready)
                TextButton(
                    onClick = { reading = !reading; if (!reading) reader.stop() },
                    modifier = Modifier.heightIn(min = 48.dp).semantics { stateDescription = if (reading) "On" else "Off" }.testTag("readStep"),
                ) {
                    Icon(painterResource(R.drawable.ic_speaker), contentDescription = null)
                    Text(if (reading) "  Reading aloud" else "  Read aloud", style = MaterialTheme.typography.labelLarge)
                }
        }

        if (photo != null) {
            BoxWithConstraints(
                Modifier.fillMaxWidth().height(stageH).clip(RoundedCornerShape(Tokens.Radius.photo)).background(Color.Black)
                    .semantics { contentDescription = "Photo of your panel, $name button highlighted" }
                    .pointerInput(i, n) {
                        var dx = 0f
                        detectHorizontalDragGestures(onDragStart = { dx = 0f }, onDragEnd = {
                            if (dx < -120) go(i + 1) else if (dx > 120) go(i - 1)
                        }) { _, d -> dx += d }
                    },
            ) {
                val wDp = maxWidth.value.toDouble(); val hDp = maxHeight.value.toDouble()
                val stage = Stage(photo.width.toDouble(), photo.height.toDouble(), wDp, hDp)
                val target: Frame = when {
                    establish == "whole" -> wholeFrame(stage)
                    establish == "strip" -> regionFrame(stripBox(map), stage)
                    aim != null -> frameFor(aim, stage)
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
                // The pulse: an outer halo grows and fades, 3 times, then stops (restarts per step).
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
                    fun rectOf(b: CBox): Pair<Offset, Size> {
                        val pad = Tokens.Spotlight.padding.toPx()
                        val x = ((b.x - frame.x) / frame.w * size.width).toFloat() - pad
                        val y = ((b.y - frame.y) / frame.h * size.height).toFloat() - pad
                        return Offset(x, y) to Size((b.w / frame.w * size.width).toFloat() + 2 * pad, (b.h / frame.h * size.height).toFloat() + 2 * pad)
                    }
                    drawRect(c.spotlight)
                    if (lit == null || establish != null) return@Canvas
                    val (tl, sz) = rectOf(lit)
                    val r = CornerRadius(min(16.dp.toPx(), sz.height / 2))
                    // The cutout, with a soft 12 dp edge: rings of decreasing clearing.
                    val feather = Tokens.Spotlight.feather.toPx()
                    for (k in 3 downTo 1) {
                        val g = feather * k / 3f
                        drawRoundRect(Color.Black.copy(alpha = 0.34f), tl - Offset(g, g), Size(sz.width + 2 * g, sz.height + 2 * g), CornerRadius(r.x + g), blendMode = BlendMode.DstOut)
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
                        val (wtl, wsz) = rectOf(watch.box)
                        drawRoundRect(c.press, wtl, wsz, CornerRadius(12.dp.toPx()), style = Stroke(3.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(18f, 18f))))
                    }
                }
            }
        }

        // The step card: overlaps the photo; the one place to read.
        Column(
            Modifier.fillMaxWidth().offset(y = if (photo != null) (-24).dp else 0.dp)
                .background(MaterialTheme.colorScheme.surface, RoundedCornerShape(topStart = Tokens.Radius.sheet, topEnd = Tokens.Radius.sheet, bottomStart = 16.dp, bottomEnd = 16.dp))
                .padding(horizontal = 20.dp, vertical = 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            val said = stepUtterance(v, i, n)
            Column(
                Modifier.semantics(mergeDescendants = true) {
                    heading()
                    contentDescription = said
                    stateDescription = "Step ${i + 1} of $n"
                    liveRegion = LiveRegionMode.Polite
                    customActions = listOf(
                        CustomAccessibilityAction("Next step") { go(i + 1); true },
                        CustomAccessibilityAction("Previous step") { go(i - 1); true },
                    )
                },
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
                    Icon(
                        painterResource(when (v.verb) { "hold" -> R.drawable.ic_hold; "turn" -> R.drawable.ic_turn; "type", "enter" -> R.drawable.ic_keypad; else -> R.drawable.ic_press }),
                        contentDescription = null, tint = if (v.verb == "hold") c.hold else c.accentText, modifier = Modifier.size(44.dp).padding(top = 4.dp),
                    )
                    StepWords(v.words, photo, control?.box, Modifier.testTag("stepWords"))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (photo != null && v.verb != "enter" && boxes.isNotEmpty())
                        Row(
                            Modifier.heightIn(min = 96.dp).widthIn(max = 200.dp)
                                .drawBehind {
                                    drawRoundRect(c.keycapLip, Offset(0f, 3.dp.toPx()), size, CornerRadius(Tokens.Radius.key.toPx()))
                                    drawRoundRect(c.sunken, Offset.Zero, Size(size.width, size.height - 3.dp.toPx()), CornerRadius(Tokens.Radius.key.toPx()))
                                }
                                .clip(RoundedCornerShape(Tokens.Radius.key))
                                .clickable(onClickLabel = "Show it on the photo again") { replay++; PanelHaptics.key(view) }
                                .padding(start = 8.dp, end = 8.dp, top = 8.dp, bottom = 11.dp),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            if (v.verb == "type") boxes.forEachIndexed { k, b -> KeyCrop(photo, b, Modifier.height(56.dp), now = k == hop) }
                            else KeyCrop(photo, boxes.first(), Modifier.height(78.dp))
                        }
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        // An icon-only key reads as words ("refrigerator icon"), not a bracketed token.
                        val label = v.icon?.trim()?.removePrefix("[")?.removeSuffix("]") ?: v.keycap
                        Text(
                            buildAnnotatedString {
                                if (v.lang != null) withStyle(SpanStyle(localeList = LocaleList(v.lang!!))) { append(label) } else append(label)
                            },
                            style = if (v.icon != null) PanelType.meaning else PanelType.keycapLabel,
                        )
                        v.meaning?.let { Text(it, style = PanelType.meaning) }
                        if (v.hint.isNotEmpty())
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Icon(painterResource(R.drawable.ic_pin), contentDescription = null, tint = c.muted, modifier = Modifier.size(20.dp))
                                Text(v.hint, style = MaterialTheme.typography.bodyMedium, color = c.muted)
                            }
                    }
                }
            }
            Modifiers(v, view)
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                FilledTonalButton(
                    onClick = { go(i - 1) }, enabled = i > 0, shape = RoundedCornerShape(Tokens.Radius.control),
                    modifier = Modifier.weight(1f).heightIn(min = Tokens.Size.targetMain),
                ) { Text("Back") }
                Button(
                    onClick = { if (i == n - 1) { PanelHaptics.confirm(view); onShowAll() } else go(i + 1) },
                    shape = RoundedCornerShape(Tokens.Radius.control),
                    modifier = Modifier.weight(2f).heightIn(min = Tokens.Size.targetHero).testTag(if (i == n - 1) "done" else "next"),
                ) { Text(if (i == n - 1) "Done" else "Next", style = MaterialTheme.typography.titleLarge) }
            }
            TextButton(onClick = onShowAll, modifier = Modifier.heightIn(min = 48.dp).testTag("showAll")) { Text("Show all steps") }
            footer()
        }
    }
}

/** Step words with each "[refrigerator icon]" drawn as a small crop of that button. */
@Composable
private fun StepWords(words: String, photo: ImageBitmap?, box: CBox?, modifier: Modifier = Modifier) {
    val parts = Regex("\\[([^\\]]+)]").findAll(words).toList()
    // Long instructions drop to the headline size so Back / Next stay on screen.
    val style = if (words.length > 22) MaterialTheme.typography.headlineMedium else PanelType.verb
    if (photo == null || box == null || parts.isEmpty()) {
        Text(words, style = style, modifier = modifier)
        return
    }
    val text: AnnotatedString = buildAnnotatedString {
        var at = 0
        parts.forEachIndexed { k, m ->
            append(words.substring(at, m.range.first))
            appendInlineContent("key$k", "${m.groupValues[1]} button")
            at = m.range.last + 1
        }
        append(words.substring(at))
    }
    // The placeholder follows the crop's own shape, so there is no gap beside a tall key.
    val kb = keycapBox(box)
    val ratio = ((kb.w * photo.width) / (kb.h * photo.height).coerceAtLeast(1.0)).toFloat().coerceIn(0.5f, 2.4f)
    val inline = parts.indices.associate { k ->
        "key$k" to InlineTextContent(Placeholder((1.1f * ratio).em, 1.1.em, PlaceholderVerticalAlign.TextCenter)) {
            KeyCrop(photo, box, Modifier.height(36.dp).border(2.dp, panelColors.press, RoundedCornerShape(10.dp)))
        }
    }
    Text(text, inlineContent = inline, style = style, modifier = modifier)
}

/** Press N× pips, a hold countdown to practise with, the light to watch. */
@Composable
private fun Modifiers(v: StepView, view: View) {
    val c = panelColors
    when {
        v.verb == "pressN" && v.times != null -> {
            var count by remember(v) { mutableIntStateOf(0) }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("${v.times}×", style = PanelType.counter, modifier = Modifier.semantics { contentDescription = "${v.times} times" })
                for (k in 0 until v.times!!)
                    Box(
                        Modifier.size(48.dp).clip(CircleShape)
                            .clickable(onClickLabel = "Count press ${k + 1}") { count = if (k < count) k else k + 1; PanelHaptics.key(view) }
                            .semantics { stateDescription = if (k < count) "Counted" else "Not yet" },
                        contentAlignment = Alignment.Center,
                    ) {
                        Box(Modifier.size(28.dp).background(if (k < count) c.press else Color.Transparent, CircleShape).border(3.dp, if (k < count) c.press else c.line, CircleShape))
                    }
            }
        }
        v.verb == "hold" && v.holdSeconds != null -> {
            val secs = v.holdSeconds!!.toInt().coerceAtLeast(1)
            var left by remember(v) { mutableStateOf<Int?>(null) }
            var holding by remember(v) { mutableStateOf(false) }
            LaunchedEffect(holding) {
                if (!holding) { if (left != 0) left = null; return@LaunchedEffect }
                left = secs
                while (left!! > 0) { delay(1000); left = left!! - 1; PanelHaptics.tick(view) }
                PanelHaptics.confirm(view)
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(when (left) { null -> "$secs s"; 0 -> "Done"; else -> "0:0$left" }, style = PanelType.counter, color = c.hold)
                Box(
                    Modifier.weight(1f).heightIn(min = 56.dp).background(c.sunken, RoundedCornerShape(Tokens.Radius.control))
                        .pointerInput(v) {
                            detectTapGestures(onPress = { holding = true; tryAwaitRelease(); holding = false })
                        }
                        .semantics { contentDescription = "Practise: touch and hold for $secs seconds" }
                        .padding(horizontal = 16.dp),
                    contentAlignment = Alignment.CenterStart,
                ) { Text("Practise: hold here for $secs s", style = MaterialTheme.typography.labelLarge) }
            }
        }
        v.verb == "untilLit" && !v.until.isNullOrEmpty() && !v.until!![0].isDigit() ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(Modifier.size(20.dp).background(c.press, CircleShape).border(3.dp, c.halo, CircleShape))
                Text("Watch for the ${v.until} light.", style = MaterialTheme.typography.bodyLarge)
            }
    }
}
