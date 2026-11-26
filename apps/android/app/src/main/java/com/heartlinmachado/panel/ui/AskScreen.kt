package com.heartlinmachado.panel.ui

import androidx.compose.ui.semantics.contentDescription
import androidx.compose.material3.AlertDialog
import androidx.compose.ui.text.font.FontWeight
import android.app.Activity
import android.view.WindowManager
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import com.heartlinmachado.panel.R
import com.heartlinmachado.panel.ai.RanOn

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
    val activity = androidx.activity.compose.LocalActivity.current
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
        TextButton(onClick = onBack, modifier = Modifier.heightIn(min = 48.dp).semantics { contentDescription = "Back to your panels" }) { Text("‹ Your panels") }
        Text(name, style = MaterialTheme.typography.headlineMedium, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.semantics { heading() })
        if (note != null) Text(note, style = MaterialTheme.typography.labelMedium)
        Pill(R.drawable.ic_phone, deviceChipText)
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
            placeholder = { Text("e.g. heat for 1:30") },
            textStyle = MaterialTheme.typography.bodyLarge,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Go),
            keyboardActions = KeyboardActions(onGo = { onAsk(goal) }),
            shape = RoundedCornerShape(Tokens.Radius.control),
            modifier = Modifier.fillMaxWidth().testTag("goal"),
        )
        Button(
            onClick = { onAsk(goal) },
            enabled = goal.isNotBlank() && ui !is AskUi.Working && ui !is AskUi.Waiting,
            shape = RoundedCornerShape(Tokens.Radius.control),
            modifier = Modifier.fillMaxWidth().heightIn(min = 64.dp),
        ) { Text("Ask") }
        val sugg = suggestions(map, tasks)
        if (sugg.isNotEmpty()) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                for (s in sugg) Chip(s) { goal = s; onAsk(s) }
            }
        }
        when (ui) {
            AskUi.Idle -> if (photo != null) PhotoBoxes(photo, emptyList(), "Photo of the $name")
            AskUi.Working -> Text("Working it out…", modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
            AskUi.Waiting -> Text("Getting ready…", modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
            is AskUi.Problem ->
                Calm(
                    if (ui.kind == AskProblemKind.WARMING) R.drawable.ic_clock else if (ui.kind == AskProblemKind.CLOUD_REFUSED) R.drawable.ic_cloud_off else R.drawable.ic_minus,
                    problemHeading(ui.kind), ASK_PROBLEM_COPY.getValue(ui.kind),
                )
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
            Calm(R.drawable.ic_minus, if (a.noAnswer == "cant") CANT_LINE else UNCLEAR_LINE, "You asked: “${done.goal}”")
        } else {
            Text("To ${done.goal}:", style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
        }
        a.questions.orEmpty().forEachIndexed { n, q ->
            Column(
                Modifier.fillMaxWidth().background(panelColors.sunken, RoundedCornerShape(Tokens.Radius.photo)).padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(q.text, style = MaterialTheme.typography.titleLarge)
                q.choices?.let { cs ->
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        for (c in cs) Chip(c, big = true, onSunken = true) { onChoose(n, c) }
                    }
                }
            }
        }
        val words = steps.map { stepWords(map, it) }
        val reader = rememberReadAloud()
        // Read-aloud says the English and where to look ("the button marked with Chinese characters").
        val spoken = steps.map { stepWords(map, it, voice = "speech") }
        if (stepMode && steps.size > 1) {
            Text("Step ${i + 1} of ${steps.size}", style = MaterialTheme.typography.titleMedium, color = panelColors.muted)
            StepBar(steps.size, i)
            Text(words[i], style = MaterialTheme.typography.displaySmall)
            if (photo != null) {
                val mark = photoMarks(map, listOf(steps[i])).map { it.copy(badge = "${i + 1}") }
                PhotoBoxes(photo, mark, "Photo with ${words[i]} outlined", focus = mark.firstOrNull())
            }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedButton(onClick = { i-- }, enabled = i > 0, shape = RoundedCornerShape(Tokens.Radius.control), modifier = Modifier.weight(1f).heightIn(min = 64.dp)) { Text("‹ Back") }
                Button(onClick = { i++ }, enabled = i < steps.size - 1, shape = RoundedCornerShape(Tokens.Radius.control), modifier = Modifier.weight(1f).heightIn(min = 64.dp)) { Text("Next ›") }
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
        if (a.mode == "fallback")
            Text(FALLBACK_LABEL, style = MaterialTheme.typography.labelLarge, modifier = Modifier.background(panelColors.sunken, RoundedCornerShape(Tokens.Radius.key)).padding(horizontal = 14.dp, vertical = 8.dp))
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(painterResource(R.drawable.ic_check), contentDescription = null)
            Text(SAFETY_LINE, style = MaterialTheme.typography.titleMedium)
        }
        HybridChip(done.result.ranOn, where)
    }
}

/** A quiet outlined pill: an icon and words (the words carry the meaning). */
@Composable
fun Pill(icon: Int, text: String, modifier: Modifier = Modifier) {
    Row(
        modifier.border(2.dp, panelColors.line, RoundedCornerShape(50)).padding(horizontal = 14.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(painterResource(icon), contentDescription = null)
        Text(text, style = MaterialTheme.typography.labelMedium)
    }
}

/** The hybrid chip on every answer: where it was worked out; tap for a one-line why. Same look either way. */
@Composable
fun HybridChip(ranOn: RanOn?, where: String) {
    var open by rememberSaveable { mutableStateOf(false) }
    val online = ranOn == RanOn.CLOUD
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(
            Modifier.border(2.dp, panelColors.line, RoundedCornerShape(50))
                .clickable(role = Role.Button, onClickLabel = if (open) "Hide why" else "Why") { open = !open }
                .heightIn(min = 48.dp).padding(start = 14.dp, end = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(painterResource(if (online) R.drawable.ic_cloud else R.drawable.ic_phone), contentDescription = null)
            Text(where, style = MaterialTheme.typography.labelMedium, modifier = Modifier.testTag("where"))
            Icon(painterResource(R.drawable.ic_info), contentDescription = null)
        }
        if (open)
            Text(
                if (online) "On-device AI wasn't ready, so this was answered online. Only the words were sent, never the photo."
                else "Answered by the AI on this phone. Your question didn't leave it.",
                style = MaterialTheme.typography.bodyMedium,
                color = panelColors.muted,
                modifier = Modifier.background(panelColors.sunken, RoundedCornerShape(Tokens.Radius.key)).padding(14.dp),
            )
    }
}

/** A suggestion or choice: a pill on the bezel colour. */
@Composable
fun Chip(text: String, big: Boolean = false, onSunken: Boolean = false, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        shape = RoundedCornerShape(50),
        colors = ButtonDefaults.buttonColors(
            containerColor = if (onSunken) MaterialTheme.colorScheme.surface else panelColors.sunken,
            contentColor = MaterialTheme.colorScheme.onSurface,
        ),
        modifier = Modifier.heightIn(min = if (big) 56.dp else 48.dp),
    ) { Text(text, style = MaterialTheme.typography.labelLarge) }
}

/** Calm state: a soft panel with an outline glyph. Never error-red. */
@Composable
fun Calm(icon: Int, title: String, body: String) {
    Row(
        Modifier.fillMaxWidth().background(panelColors.sunken, RoundedCornerShape(Tokens.Radius.photo)).padding(20.dp)
            .semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Assertive },
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Box(Modifier.size(52.dp).border(2.dp, MaterialTheme.colorScheme.onSurface, androidx.compose.foundation.shape.CircleShape), contentAlignment = Alignment.Center) {
            Icon(painterResource(icon), contentDescription = null)
        }
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
            Text(body)
        }
    }
}

/** Progress through the steps: done, now (amber), still to come. Decorative; "Step i of n" says it. */
@Composable
fun StepBar(n: Int, now: Int) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        for (k in 0 until n)
            Box(
                Modifier.weight(1f).height(6.dp).background(
                    when {
                        k < now -> panelColors.muted
                        k == now -> panelColors.press
                        else -> panelColors.sunken
                    },
                    RoundedCornerShape(3.dp),
                ),
            )
    }
}
