package com.heartlinmachado.panel.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.heartlinmachado.panel.R
import com.heartlinmachado.panel.core.Box as CBox
import com.heartlinmachado.panel.core.PanelMap
import com.heartlinmachado.panel.core.Stage
import com.heartlinmachado.panel.core.regionFrame
import com.heartlinmachado.panel.core.stripBox

/** "‹ Your appliances": the one back link on every screen below Home (Ask and Add). */
@Composable
fun BackLink(onBack: () -> Unit, modifier: Modifier = Modifier) {
    val label = str(R.string.ask_backLabel)
    TextButton(onClick = onBack, modifier = modifier.heightIn(min = 48.dp).semantics { contentDescription = label }.testTag("back")) {
        Icon(painterResource(R.drawable.ic_back), contentDescription = null, modifier = Modifier.size(22.dp))
        Text(str(R.string.ask_back), style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(start = 4.dp))
    }
}

/** The status next to a title: a small dot (green when answers work offline) and its words. */
@Composable
fun StatusDot(text: String, ready: Boolean, modifier: Modifier = Modifier) {
    Row(modifier.testTag("status"), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Box(Modifier.size(10.dp).background(if (ready) panelColors.device else panelColors.muted, CircleShape))
        Text(text, style = MaterialTheme.typography.labelMedium, color = panelColors.muted)
    }
}

/** The control area with a small margin, as a photo region (0–1). */
fun heroBox(map: PanelMap): CBox {
    val s = stripBox(map)
    val m = 0.04
    val x0 = (s.x - m).coerceAtLeast(0.0); val y0 = (s.y - m).coerceAtLeast(0.0)
    val x1 = (s.x + s.w + m).coerceAtMost(1.0); val y1 = (s.y + s.h + m).coerceAtMost(1.0)
    return CBox(x0, y0, x1 - x0, y1 - y0)
}

/** The Ask hero: the saved photo cropped to the buttons (never stretched; letterboxed if needed). */
@Composable
fun PhotoHero(photo: ImageBitmap, map: PanelMap, description: String, modifier: Modifier = Modifier) {
    val b = remember(map) { heroBox(map) }
    val ratio = ((b.w * photo.width) / (b.h * photo.height).coerceAtLeast(1.0)).toFloat().coerceIn(1f, 2.4f)
    Canvas(
        modifier.fillMaxWidth().aspectRatio(ratio).clip(RoundedCornerShape(Tokens.Radius.photo)).background(Color.Black)
            .semantics { contentDescription = description }.testTag("hero"),
    ) {
        val f = regionFrame(b, Stage(photo.width.toDouble(), photo.height.toDouble(), size.width.toDouble(), size.height.toDouble()), fill = 1.0)
        photoWindow(photo, f)
    }
}

/** A question's choice: the English first, the printed words smaller below ("kastdroog extra"). */
@Composable
fun ChoiceChip(choice: String, label: String? = null, onClick: () -> Unit) {
    // [label]: the choice in another answer language (one line, its printed words included).
    val (english, printed) = if (label != null) label to null else choiceParts(choice)
    Button(
        onClick = onClick,
        shape = RoundedCornerShape(Tokens.Radius.control),
        colors = ButtonDefaults.buttonColors(containerColor = panelColors.sunken, contentColor = MaterialTheme.colorScheme.onSurface),
        modifier = Modifier.heightIn(min = 56.dp).semantics(mergeDescendants = true) {}.testTag("choice"),
    ) {
        Column(horizontalAlignment = Alignment.Start, modifier = Modifier.padding(vertical = 4.dp)) {
            Text(english, style = MaterialTheme.typography.labelLarge)
            if (printed != null) Text(printed, style = MaterialTheme.typography.bodyMedium, color = panelColors.muted)
        }
    }
}
