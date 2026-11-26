package com.heartlinmachado.panel.ui

import androidx.compose.ui.text.font.FontWeight
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.heartlinmachado.panel.ai.DeviceState
import com.heartlinmachado.panel.data.PanelEntity

fun deviceChip(s: DeviceState): String =
    when (s) {
        DeviceState.CHECKING -> "Checking on-device AI…"
        DeviceState.WARMING -> "Getting ready on this device…"
        DeviceState.READY -> "Ready on this device"
        DeviceState.DOWNLOADABLE -> "On-device AI isn't downloaded; answers come from the cloud"
        DeviceState.DOWNLOADING -> "Downloading on-device AI…"
        DeviceState.UNAVAILABLE -> "This phone can't run on-device AI; answers come from the cloud"
    }

@Composable
fun HomeScreen(
    panels: List<PanelEntity>,
    device: DeviceState,
    note: String?,
    onOpen: (PanelEntity) -> Unit,
    onImport: () -> Unit,
    onTeach: () -> Unit,
) {
    Column(
        Modifier.padding(16.dp).verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("Panel", style = MaterialTheme.typography.headlineLarge, modifier = Modifier.semantics { heading() })
        Text("Point, ask, press.", style = MaterialTheme.typography.bodyLarge)
        Text(deviceChip(device), style = MaterialTheme.typography.labelLarge)
        Text("Your panels", style = MaterialTheme.typography.headlineMedium, modifier = Modifier.semantics { heading() })
        if (panels.isEmpty()) Text("No panels yet. Import one exported from the Panel website.")
        for (p in panels) {
            Card(
                onClick = { onOpen(p) },
                modifier = Modifier.fillMaxWidth().heightIn(min = 64.dp),
            ) {
                Column(Modifier.padding(16.dp)) {
                    Text(p.name, style = MaterialTheme.typography.titleLarge)
                    p.note?.let { Text(it, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold) }
                    Text(
                        when (p.recipes) {
                            "ready" -> "Ready to ask"
                            "writing" -> "Still learning its how-tos; you can ask now"
                            else -> "How-tos not saved; answers are worked out from the buttons (slower)"
                        },
                    )
                }
            }
        }
        Button(onClick = onTeach, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) {
            Text("Scan a new appliance")
        }
        OutlinedButton(onClick = onImport, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) {
            Text("Import a panel file")
        }
        if (note != null) Text(note, style = MaterialTheme.typography.bodyLarge)
    }
}
