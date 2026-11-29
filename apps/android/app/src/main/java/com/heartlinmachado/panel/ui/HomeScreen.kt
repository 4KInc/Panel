package com.heartlinmachado.panel.ui

import com.heartlinmachado.panel.core.Frame
import androidx.compose.material3.TextButton
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.IconButton
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.remember
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.foundation.relocation.bringIntoViewRequester
import com.heartlinmachado.panel.core.PanelMap
import com.heartlinmachado.panel.core.Stage
import com.heartlinmachado.panel.core.languageName
import com.heartlinmachado.panel.core.printedDiffers
import com.heartlinmachado.panel.core.regionFrame
import com.heartlinmachado.panel.core.stripBox
import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.heartlinmachado.panel.R
import com.heartlinmachado.panel.ai.DeviceState
import com.heartlinmachado.panel.core.parsePanelMap
import com.heartlinmachado.panel.data.PanelEntity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** The status words (a string id) for the phone's offline answering. */
fun deviceChip(s: DeviceState): Int =
    when (s) {
        DeviceState.CHECKING -> R.string.status_checking
        DeviceState.WARMING -> R.string.status_warming
        DeviceState.READY -> R.string.status_ready
        DeviceState.DOWNLOADABLE -> R.string.status_downloadable
        DeviceState.DOWNLOADING -> R.string.status_downloading
        DeviceState.UNAVAILABLE -> R.string.status_unavailable
    }

/** Where a card's crop centres and how far it zooms: on the panel's own buttons (display only). */
data class Crop(val cx: Float, val cy: Float, val zoom: Float)

fun cropOf(mapJson: String): Crop {
    val boxes = runCatching { parsePanelMap(mapJson).controls.map { it.box } }.getOrDefault(emptyList())
    if (boxes.isEmpty()) return Crop(0.5f, 0.5f, 1f)
    val x0 = boxes.minOf { it.x }; val x1 = boxes.maxOf { it.x + it.w }
    val y0 = boxes.minOf { it.y }; val y1 = boxes.maxOf { it.y + it.h }
    return Crop(((x0 + x1) / 2).toFloat(), ((y0 + y1) / 2).toFloat(), (0.85 / (x1 - x0).coerceAtLeast(0.05)).toFloat().coerceIn(1f, 2.2f))
}

/** A small copy of the saved photo for a card. */
private fun loadThumb(path: String): ImageBitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(path, bounds)
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 900) sample *= 2
    return BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample })?.asImageBitmap()
}

@Composable
fun HomeScreen(
    panels: List<PanelEntity>,
    device: DeviceState,
    note: String?,
    onOpen: (PanelEntity) -> Unit,
    onImport: () -> Unit,
    onTeach: () -> Unit,
    onAskAgain: (PanelEntity, String) -> Unit = { p, _ -> onOpen(p) },
    /** Debug builds only: clear "Last time" on every appliance, keep the appliances. */
    onResetDemo: (() -> Unit)? = null,
    /** The list's place, kept by the caller so coming back from an appliance returns to it. */
    scroll: androidx.compose.foundation.ScrollState = rememberScrollState(),
    /** The appliance just left: its card is brought into view if it isn't. */
    returnTo: String? = null,
) {
    val c = panelColors
    var how by rememberSaveable { mutableStateOf(false) }
    if (how) HowItWorks(onClose = { how = false })
    Column(
        Modifier.padding(horizontal = 16.dp, vertical = 12.dp).verticalScroll(scroll),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(Modifier.size(30.dp).background(MaterialTheme.colorScheme.onBackground, RoundedCornerShape(8.dp)), contentAlignment = Alignment.Center) {
                Box(Modifier.size(15.dp).border(3.dp, c.press, RoundedCornerShape(4.dp)))
            }
            val appName = str(R.string.app_name)
            Text(appName, style = PanelType.wordmark, modifier = Modifier.weight(1f).semantics { heading(); contentDescription = appName })
            // ⓘ How it works: the one place that says how (Gemini, Gemini Nano).
            val howLabel = str(R.string.how_open)
            IconButton(onClick = { how = true }, modifier = Modifier.size(48.dp).semantics { contentDescription = howLabel }.testTag("howItWorks")) {
                Icon(painterResource(R.drawable.ic_info), contentDescription = null)
            }
        }
        Text(str(R.string.app_tagline), style = MaterialTheme.typography.bodyLarge, color = c.muted)
        // Offline answering: a small "Works offline" badge when ready; else plain words, a spinner while it gets ready.
        if (device == DeviceState.READY) Pill(R.drawable.ic_phone, str(R.string.status_ready), Modifier.testTag("status"))
        else
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.testTag("status")) {
                if (device == DeviceState.CHECKING || device == DeviceState.WARMING || device == DeviceState.DOWNLOADING)
                    CircularProgressIndicator(Modifier.size(16.dp), color = c.muted, strokeWidth = 2.dp)
                else Icon(painterResource(R.drawable.ic_phone), contentDescription = null, tint = c.muted, modifier = Modifier.size(18.dp))
                Text(str(deviceChip(device)), style = MaterialTheme.typography.bodyMedium, color = c.muted)
            }
        Text(str(R.string.home_title), style = MaterialTheme.typography.headlineMedium, modifier = Modifier.semantics { heading() })
        if (panels.isEmpty()) Text(str(R.string.empty_lead), style = MaterialTheme.typography.titleLarge)
        for (p in panels) {
            val bring = remember(p.id) { androidx.compose.foundation.relocation.BringIntoViewRequester() }
            if (p.id == returnTo) LaunchedEffect(returnTo) { bring.bringIntoView() }
            Box(Modifier.bringIntoViewRequester(bring).testTag("card-${p.id}")) {
                PanelCard(p, onOpen = { onOpen(p) }, onAskAgain = { g -> onAskAgain(p, g) })
            }
        }
        Button(onClick = onTeach, modifier = Modifier.fillMaxWidth().heightIn(min = 64.dp), shape = RoundedCornerShape(Tokens.Radius.control)) {
            Text(str(R.string.home_add))
        }
        OutlinedButton(onClick = onImport, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp), shape = RoundedCornerShape(Tokens.Radius.control)) {
            Text(str(R.string.home_import))
        }
        if (note != null) Text(note, style = MaterialTheme.typography.bodyLarge)
        if (onResetDemo != null) {
            var reset by rememberSaveable { mutableStateOf(false) }
            TextButton(onClick = { onResetDemo(); reset = true }, modifier = Modifier.heightIn(min = 48.dp).testTag("resetDemo")) {
                Text(str(R.string.debug_reset))
            }
            if (reset) Text(str(R.string.debug_reset_done), color = c.muted, modifier = Modifier.semantics { liveRegion = androidx.compose.ui.semantics.LiveRegionMode.Polite })
        }
    }
}

/** "How it works": the only screen that names Gemini and Gemini Nano. */
@Composable
fun HowItWorks(onClose: () -> Unit) {
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text(str(R.string.how_title), modifier = Modifier.semantics { heading() }) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                for ((lead, body) in listOf(
                    R.string.how_snap_lead to R.string.how_snap,
                    R.string.how_ask_lead to R.string.how_ask,
                    R.string.how_never_lead to R.string.how_never,
                ))
                    Text(
                        buildAnnotatedString {
                            withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(str(lead)) }
                            append(" ")
                            append(str(body))
                        },
                        style = MaterialTheme.typography.bodyLarge,
                    )
            }
        },
        confirmButton = {
            Button(onClick = onClose, modifier = Modifier.heightIn(min = 48.dp).testTag("howClose")) { Text(str(R.string.how_close)) }
        },
    )
}

/** "Chinese → English" when the panel's buttons are printed in another language, else null. */
fun languageTag(map: PanelMap?): String? {
    val c = map?.controls?.find { printedDiffers(it) != null && !it.language.isNullOrEmpty() } ?: return null
    return "${languageName(c.language)} → English"
}

/** A window on the photo that fills a w×h card and centres the control area, at least covering it. */
private fun coverStrip(map: PanelMap, iw: Double, ih: Double, w: Double, h: Double): Frame {
    val s = stripBox(map)
    val k = maxOf(minOf(w / (s.w * iw).coerceAtLeast(1.0), h / (s.h * ih).coerceAtLeast(1.0)), maxOf(w / iw, h / ih))
    val vw = w / k; val vh = h / k
    val x0 = ((s.x + s.w / 2) * iw - vw / 2).coerceIn(0.0, (iw - vw).coerceAtLeast(0.0))
    val y0 = ((s.y + s.h / 2) * ih - vh / 2).coerceIn(0.0, (ih - vh).coerceAtLeast(0.0))
    return Frame(x0 / iw, y0 / ih, vw / iw, vh / ih)
}

/**
 * Card: the control area of the photo on top (120 dp), the name on one line, the note in full, the
 * last question in small type, and a quiet "Ask again". The whole card opens the panel.
 */
@Composable
private fun PanelCard(p: PanelEntity, onOpen: () -> Unit, onAskAgain: (String) -> Unit) {
    val c = panelColors
    val thumb by produceState<ImageBitmap?>(null, p.photoPath) { value = withContext(Dispatchers.IO) { loadThumb(p.photoPath) } }
    val map = remember(p.mapJson) { runCatching { parsePanelMap(p.mapJson) }.getOrNull() }
    val status =
        when {
            p.lastGoal != null && p.recipes == "ready" -> str(R.string.home_last, "goal" to p.lastGoal)
            p.recipes == "ready" -> str(R.string.home_ready)
            p.recipes == "writing" -> str(R.string.home_writing)
            else -> str(R.string.home_failed)
        }
    val openLabel = str(R.string.home_openLabel, "name" to p.name)
    Column(
        Modifier.fillMaxWidth()
            .clip(RoundedCornerShape(Tokens.Radius.card))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, c.outline, RoundedCornerShape(Tokens.Radius.card))
            .clickable(role = Role.Button, onClickLabel = openLabel, onClick = onOpen)
            .testTag("card"),
    ) {
        Box(Modifier.fillMaxWidth().height(120.dp).background(Color(0xFF0D1013))) {
            val t = thumb
            if (t != null && map != null)
                Canvas(Modifier.matchParentSize()) {
                    photoWindow(t, coverStrip(map, t.width.toDouble(), t.height.toDouble(), size.width.toDouble(), size.height.toDouble()))
                }
        }
        Column(Modifier.padding(start = 16.dp, end = 8.dp, top = 10.dp, bottom = 6.dp)) {
            Text(p.name, style = MaterialTheme.typography.titleLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            p.note?.let { Text(it, style = MaterialTheme.typography.labelMedium) } // wraps; never cut
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(status, style = MaterialTheme.typography.bodyMedium, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                val last = p.lastGoal
                if (last != null) {
                    val againLabel = str(R.string.home_againLabel, "goal" to last)
                    TextButton(
                        onClick = { onAskAgain(last) },
                        modifier = Modifier.heightIn(min = 48.dp).semantics { contentDescription = againLabel }.testTag("askAgain"),
                    ) { Text(str(R.string.home_again)) }
                }
            }
        }
    }
}
