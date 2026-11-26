package com.heartlinmachado.panel.ui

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
            Text("Panel", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.ExtraBold, modifier = Modifier.semantics { heading() })
        }
        Row(
            Modifier.border(2.dp, c.line, RoundedCornerShape(50)).padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(painterResource(R.drawable.ic_phone), contentDescription = null)
            Text(deviceChip(device), style = MaterialTheme.typography.labelMedium)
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

/** Compact card: a close crop of the panel, one-line name and note, the last goal, Ask again. The whole card opens it. */
@Composable
private fun PanelCard(p: PanelEntity, onOpen: () -> Unit, onAskAgain: (String) -> Unit) {
    val c = panelColors
    val thumb by produceState<ImageBitmap?>(null, p.photoPath) { value = withContext(Dispatchers.IO) { loadThumb(p.photoPath) } }
    val crop = cropOf(p.mapJson)
    val status =
        when {
            p.lastGoal != null && p.recipes == "ready" -> "Last: “${p.lastGoal}”"
            p.recipes == "ready" -> "Ready to ask"
            p.recipes == "writing" -> "Still learning its how-tos; you can ask now"
            else -> "How-tos not saved; answers are slower"
        }
    Column(
        Modifier.fillMaxWidth()
            .clip(RoundedCornerShape(Tokens.Radius.photo))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, c.line.copy(alpha = 0.45f), RoundedCornerShape(Tokens.Radius.photo))
            .clickable(role = Role.Button, onClickLabel = "Open ${p.name}", onClick = onOpen)
            .testTag("card"),
    ) {
        Box(Modifier.fillMaxWidth().height(140.dp).clip(RoundedCornerShape(0.dp)).background(Color(0xFF0D1013))) {
            thumb?.let {
                Image(
                    it, contentDescription = null, contentScale = ContentScale.Crop,
                    alignment = androidx.compose.ui.BiasAlignment(crop.cx * 2 - 1, crop.cy * 2 - 1),
                    modifier = Modifier.fillMaxWidth().height(140.dp).graphicsLayer {
                        transformOrigin = TransformOrigin(crop.cx, crop.cy)
                        scaleX = crop.zoom; scaleY = crop.zoom
                    },
                )
            }
        }
        Row(Modifier.padding(start = 18.dp, end = 12.dp, top = 12.dp, bottom = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(p.name, style = MaterialTheme.typography.titleLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                p.note?.let { Text(it, style = MaterialTheme.typography.labelMedium, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                Text(status, style = MaterialTheme.typography.bodyMedium, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            val last = p.lastGoal
            if (last != null)
                Button(
                    onClick = { onAskAgain(last) },
                    modifier = Modifier.heightIn(min = 52.dp).semantics { contentDescription = "Ask again: $last" }.testTag("askAgain"),
                    shape = RoundedCornerShape(Tokens.Radius.control),
                ) { Text("Ask again") }
        }
    }
}
