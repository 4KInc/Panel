package com.heartlinmachado.panel.ui

import androidx.compose.ui.semantics.contentDescription
import androidx.compose.material3.AlertDialog
import androidx.compose.ui.text.font.FontWeight
import android.app.Activity
import android.view.WindowManager
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.heartlinmachado.panel.ai.answeredWhere
import com.heartlinmachado.panel.ask.ASK_PROBLEM_COPY
import com.heartlinmachado.panel.ask.AskProblemKind
import com.heartlinmachado.panel.ask.AskUi
import com.heartlinmachado.panel.core.CANT_LINE
import com.heartlinmachado.panel.core.FALLBACK_LABEL
import com.heartlinmachado.panel.core.PanelMap
import com.heartlinmachado.panel.core.SAFETY_LINE
import com.heartlinmachado.panel.core.Step
import com.heartlinmachado.panel.core.UNCLEAR_LINE
import com.heartlinmachado.panel.core.stepWords
import java.util.Locale

/** Up to 6 suggestions: the person's own tasks first, then recipe goals without blanks (as on web). */
fun suggestions(map: PanelMap, tasks: List<String>): List<String> {
    val seen = mutableSetOf<String>()
    return (tasks + map.recipes.map { it.goal }.filter { !it.contains('{') && !it.contains('}') })
        .filter { val k = it.trim().lowercase(); k.isNotEmpty() && seen.add(k) }
        .take(6)
}

const val PAD_ID = "_number_pad"

/** Photo marks for the steps: an "Enter …" step outlines the whole number pad, never one key. */
fun photoMarks(map: PanelMap, steps: List<Step>): List<BoxMark> {
    val keys = map.controls.filter { it.kind == "keypad_digit" }
    val pad =
        if (keys.isEmpty()) null
        else {
            val x0 = keys.minOf { it.box.x }; val y0 = keys.minOf { it.box.y }
            val x1 = keys.maxOf { it.box.x + it.box.w }; val y1 = keys.maxOf { it.box.y + it.box.h }
            BoxMark(x0.toFloat(), y0.toFloat(), (x1 - x0).toFloat(), (y1 - y0).toFloat(), "")
        }
    val numbers = linkedMapOf<String, String>()
    steps.forEachIndexed { i, s ->
        val id = if (s.action == "enter" && pad != null) PAD_ID else s.controlId
        numbers[id] = numbers[id]?.let { "$it, ${i + 1}" } ?: "${i + 1}"
    }
    return numbers.mapNotNull { (id, badge) ->
        if (id == PAD_ID) pad?.copy(badge = badge)
        else map.controls.find { it.id == id }?.let { BoxMark(it.box.x.toFloat(), it.box.y.toFloat(), it.box.w.toFloat(), it.box.h.toFloat(), badge) }
    }
}

fun problemHeading(k: AskProblemKind) =
    when (k) {
        AskProblemKind.NEEDS_AI -> "Can't answer right now"
        AskProblemKind.WARMING -> "Getting ready… about 30 s"
        AskProblemKind.CLOUD_REFUSED -> "Cloud features unavailable right now"
        else -> "Not this time"
    }

/** Keeps the screen on while this composable is shown (so on-device AI never sees a dozing phone). */
@Composable
fun KeepScreenOn() {
    val activity = LocalContext.current as? Activity
    DisposableEffect(activity) {
        activity?.window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        onDispose { activity?.window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
    }
}

@Composable
fun AskScreen(
    name: String,
    note: String? = null,
    map: PanelMap,
    tasks: List<String>,
    photo: ImageBitmap?,
    deviceChipText: String,
    ui: AskUi,
    deviceOnly: Boolean,
    onDeviceOnly: (Boolean) -> Unit,
    onAsk: (String) -> Unit,
    onChoose: (Int, String) -> Unit,
    onBack: () -> Unit,
    onDelete: () -> Unit = {},
) {
    KeepScreenOn()
    var confirmDelete by remember { mutableStateOf(false) }
    if (confirmDelete)
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text("Delete $name?") },
            text = { Text("This removes its photo and saved answers from this phone. It can't be undone.") },
            confirmButton = {
                Button(onClick = { confirmDelete = false; onDelete() }, modifier = Modifier.heightIn(min = 48.dp).testTag("confirmDelete")) { Text("Delete") }
            },
            dismissButton = {
                OutlinedButton(onClick = { confirmDelete = false }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Keep it") }
            },
        )
    var goal by rememberSaveable { mutableStateOf("") }
    var settings by remember { mutableStateOf(false) }
    Column(
        Modifier.padding(16.dp).verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        TextButton(onClick = onBack, modifier = Modifier.heightIn(min = 48.dp).semantics { contentDescription = "Back to your panels" }) { Text("← Your panels") }
        Text(name, style = MaterialTheme.typography.headlineMedium, modifier = Modifier.semantics { heading() })
        if (note != null) Text(note, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
        Text(deviceChipText, style = MaterialTheme.typography.labelLarge)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            TextButton(onClick = { settings = !settings }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Answer settings") }
            TextButton(onClick = { confirmDelete = true }, modifier = Modifier.heightIn(min = 48.dp).testTag("delete")) { Text("Delete panel") }
        }
        if (settings) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Only answer on this device", modifier = Modifier.weight(1f))
                Switch(checked = deviceOnly, onCheckedChange = onDeviceOnly, modifier = Modifier.testTag("deviceOnly"))
            }
            Text(
                if (deviceOnly) "On: questions are answered only on this device. If on-device AI stalls, Panel says so and you can try again."
                else "Off: questions are answered on your device. If on-device AI stalls and you're online, the question text (never the photo) is answered online and labelled.",
            )
        }
        OutlinedTextField(
            value = goal,
            onValueChange = { goal = it },
            label = { Text("What do you want to do?") },
            placeholder = { Text("For example, cook for 1 minute") },
            textStyle = MaterialTheme.typography.bodyLarge,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Go),
            keyboardActions = KeyboardActions(onGo = { onAsk(goal) }),
            modifier = Modifier.fillMaxWidth().testTag("goal"),
        )
        Button(
            onClick = { onAsk(goal) },
            enabled = goal.isNotBlank() && ui !is AskUi.Working && ui !is AskUi.Waiting,
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
        ) { Text("Ask") }
        val sugg = suggestions(map, tasks)
        if (sugg.isNotEmpty()) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                for (s in sugg) OutlinedButton(onClick = { goal = s; onAsk(s) }, modifier = Modifier.heightIn(min = 48.dp)) { Text(s) }
            }
        }
        when (ui) {
            AskUi.Idle -> if (photo != null) PhotoBoxes(photo, emptyList(), "Photo of the $name")
            AskUi.Working -> Text("Working it out…", modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
            AskUi.Waiting -> Text("Getting ready…", modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
            is AskUi.Problem ->
                Column(Modifier.semantics { liveRegion = LiveRegionMode.Assertive }) {
                    Text(problemHeading(ui.kind), style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
                    Text(ASK_PROBLEM_COPY.getValue(ui.kind))
                }
            is AskUi.Done -> AnswerView(name, map, photo, ui, onChoose)
        }
    }
}

@Composable
fun AnswerView(name: String, map: PanelMap, photo: ImageBitmap?, done: AskUi.Done, onChoose: (Int, String) -> Unit) {
    val a = done.result.answer
    val ids = map.controls.map { it.id }.toSet()
    val steps = a.steps.filter { it.controlId in ids }
    val where = "${answeredWhere(done.result.ranOn)} · ${String.format(Locale.US, "%.1f", done.result.latencyMs / 1000.0)} s"
    var stepMode by rememberSaveable(done) { mutableStateOf(false) }
    var i by remember(done) { mutableIntStateOf(0) }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
        if (steps.isEmpty()) {
            Text(if (a.noAnswer == "cant") CANT_LINE else UNCLEAR_LINE, style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
        } else {
            Text("To ${done.goal}:", style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
        }
        a.questions.orEmpty().forEachIndexed { n, q ->
            Text(q.text, style = MaterialTheme.typography.bodyLarge)
            q.choices?.let { cs ->
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (c in cs) OutlinedButton(onClick = { onChoose(n, c) }, modifier = Modifier.heightIn(min = 48.dp)) { Text(c) }
                }
            }
        }
        val words = steps.map { stepWords(map, it) }
        val reader = rememberReadAloud()
        // Read-aloud says the English and where to look ("the button marked with Chinese characters").
        val spoken = steps.map { stepWords(map, it, voice = "speech") }
        if (stepMode && steps.size > 1) {
            Text("Step ${i + 1} of ${steps.size}")
            Text(words[i], style = MaterialTheme.typography.headlineMedium)
            if (photo != null) PhotoBoxes(photo, photoMarks(map, listOf(steps[i])).map { it.copy(badge = "${i + 1}") }, "Photo with ${words[i]} outlined")
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedButton(onClick = { i-- }, enabled = i > 0, modifier = Modifier.weight(1f).heightIn(min = 56.dp)) { Text("Back") }
                Button(onClick = { i++ }, enabled = i < steps.size - 1, modifier = Modifier.weight(1f).heightIn(min = 56.dp)) { Text("Next") }
            }
        } else {
            words.forEachIndexed { n, w -> Text("${n + 1}. $w", style = MaterialTheme.typography.bodyLarge) }
            if (photo != null && steps.isNotEmpty()) PhotoBoxes(photo, photoMarks(map, steps), "Photo of the $name with the steps numbered")
        }
        if (steps.size > 1)
            TextButton(onClick = { stepMode = !stepMode; i = 0 }, modifier = Modifier.heightIn(min = 48.dp)) {
                Text(if (stepMode) "Show all steps" else "One step at a time")
            }
        if (reader.ready && (steps.isNotEmpty() || a.noAnswer != null))
            OutlinedButton(
                onClick = {
                    if (reader.speaking) reader.stop()
                    else reader.say(
                        (if (steps.isEmpty()) listOf(if (a.noAnswer == "cant") CANT_LINE else UNCLEAR_LINE)
                        else if (stepMode && steps.size > 1) listOf("Step ${i + 1}. ${spoken[i]}")
                        else spoken.mapIndexed { n, w -> "Step ${n + 1}. $w" }) + SAFETY_LINE,
                    )
                },
                modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp).testTag("readAloud"),
            ) { Text(if (reader.speaking) "Stop reading" else if (stepMode && steps.size > 1) "Read this step" else "Read all steps") }
        if (a.mode == "fallback") Text(FALLBACK_LABEL, style = MaterialTheme.typography.labelLarge)
        Text(SAFETY_LINE, style = MaterialTheme.typography.bodyLarge)
        Text(where, style = MaterialTheme.typography.labelLarge, modifier = Modifier.testTag("where"))
    }
}
