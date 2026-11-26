package com.heartlinmachado.panel.ui

import com.heartlinmachado.panel.core.Frame
import androidx.compose.material3.TextButton
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.remember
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

fun deviceChip(s: DeviceState): String =
    when (s) {
        DeviceState.CHECKING -> "Checking on-device AI…"
        DeviceState.WARMING -> "Getting ready on this device…"
        DeviceState.READY -> "Ready on this device"
        DeviceState.DOWNLOADABLE -> "On-device AI isn't downloaded; answers come from the cloud"
        DeviceState.DOWNLOADING -> "Downloading on-device AI…"
        DeviceState.UNAVAILABLE -> "This phone can't run on-device AI; answers come from the cloud"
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
) {
    val c = panelColors
    Column(
        Modifier.padding(horizontal = 16.dp, vertical = 12.dp).verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(Modifier.size(30.dp).background(MaterialTheme.colorScheme.onBackground, RoundedCornerShape(8.dp)), contentAlignment = Alignment.Center) {
                Box(Modifier.size(15.dp).border(3.dp, c.press, RoundedCornerShape(4.dp)))
            }
            Text("Panel", style = PanelType.wordmark, modifier = Modifier.semantics { heading(); contentDescription = "Panel" })
        }
        Text("Point, ask, press.", style = MaterialTheme.typography.bodyLarge, color = c.muted)
        // The hybrid story, once: read once online → answers on this device.
        FlowRow(
            Modifier.semantics(mergeDescendants = true) { contentDescription = "Each panel is read once online, then answers come from this device." },
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Icon(painterResource(R.drawable.ic_cloud), contentDescription = null, tint = c.cloud)
                Text("Read once online", style = MaterialTheme.typography.bodyMedium)
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Icon(painterResource(R.drawable.ic_phone), contentDescription = null, tint = c.device)
                Text("Answers on this device", style = MaterialTheme.typography.bodyMedium)
            }
        }
        // On-device AI state: plain text; a small spinner while it's getting ready.
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (device == DeviceState.CHECKING || device == DeviceState.WARMING || device == DeviceState.DOWNLOADING)
                CircularProgressIndicator(Modifier.size(16.dp), color = c.muted, strokeWidth = 2.dp)
            else Icon(painterResource(R.drawable.ic_phone), contentDescription = null, tint = c.muted, modifier = Modifier.size(18.dp))
            Text(deviceChip(device), style = MaterialTheme.typography.bodyMedium, color = c.muted)
        }
        Text("Your panels", style = MaterialTheme.typography.headlineMedium, modifier = Modifier.semantics { heading() })
        if (panels.isEmpty()) {
            Text("Scan your first appliance.", style = MaterialTheme.typography.titleLarge)
            Text("Take one photo of its buttons. Panel reads them once online, then answers your questions on this phone.")
        }
        for (p in panels) PanelCard(p, onOpen = { onOpen(p) }, onAskAgain = { g -> onAskAgain(p, g) })
        Button(onClick = onTeach, modifier = Modifier.fillMaxWidth().heightIn(min = 64.dp), shape = RoundedCornerShape(Tokens.Radius.control)) {
            Text("Scan a new appliance")
        }
        OutlinedButton(onClick = onImport, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp), shape = RoundedCornerShape(Tokens.Radius.control)) {
            Text("Import a panel file")
        }
        if (note != null) Text(note, style = MaterialTheme.typography.bodyLarge)
    }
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
            p.lastGoal != null && p.recipes == "ready" -> "Last: “${p.lastGoal}”"
            p.recipes == "ready" -> "Ready to ask"
            p.recipes == "writing" -> "Still learning its how-tos; you can ask now"
            else -> "How-tos not saved; answers are slower"
        }
    Column(
        Modifier.fillMaxWidth()
            .clip(RoundedCornerShape(Tokens.Radius.card))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, c.outline, RoundedCornerShape(Tokens.Radius.card))
            .clickable(role = Role.Button, onClickLabel = "Open ${p.name}", onClick = onOpen)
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
                if (last != null)
                    TextButton(
                        onClick = { onAskAgain(last) },
                        modifier = Modifier.heightIn(min = 48.dp).semantics { contentDescription = "Ask again: $last" }.testTag("askAgain"),
                    ) { Text("Ask again") }
            }
        }
    }
}
