package com.heartlinmachado.panel.ui

import androidx.compose.foundation.layout.aspectRatio

import androidx.compose.ui.input.pointer.pointerInput

import androidx.compose.foundation.gestures.detectTapGestures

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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.foundation.relocation.bringIntoViewRequester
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
import com.heartlinmachado.panel.core.FALLBACK_LABEL
import com.heartlinmachado.panel.core.PanelMap
import com.heartlinmachado.panel.core.refinedGoal
import com.heartlinmachado.panel.core.safetyLine
import com.heartlinmachado.panel.core.withIconNames
import com.heartlinmachado.panel.core.Step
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
import androidx.compose.ui.res.stringResource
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
        val first = if (s.action == "enter" && pad != null) PAD_ID else s.controlId
        // A two-button hold numbers both buttons; a "▲ or ▼" step both arrows.
        for (id in listOfNotNull(first, s.withId, s.altId)) numbers[id] = numbers[id]?.let { "$it, ${i + 1}" } ?: "${i + 1}"
    }
    return numbers.mapNotNull { (id, badge) ->
        if (id == PAD_ID) pad?.copy(badge = badge)
        else map.controls.find { it.id == id }?.let { BoxMark(it.box.x.toFloat(), it.box.y.toFloat(), it.box.w.toFloat(), it.box.h.toFloat(), badge) }
    }
}

/** The heading (a string id) for a problem. */
fun problemHeading(k: AskProblemKind): Int =
    when (k) {
        AskProblemKind.NEEDS_AI -> R.string.problem_needsAi
        AskProblemKind.WARMING -> R.string.problem_warming
        AskProblemKind.CLOUD_REFUSED -> R.string.problem_refused
        else -> R.string.problem_other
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
    /** The status words (a string id), as on Home. */
    deviceChipText: Int,
    ui: AskUi,
    deviceOnly: Boolean,
    onDeviceOnly: (Boolean) -> Unit,
    onAsk: (String) -> Unit,
    onChoose: (Int, String) -> Unit,
    onBack: () -> Unit,
    onDelete: () -> Unit = {},
    /** When the panel was read online (for "Where this answer came from"). */
    createdAt: Long = 0L,
    /** Couldn't find the named button: checking the spot the person tapped (x, y 0–1, function). */
    spotState: SpotState = SpotState.IDLE,
    onCheckSpot: ((Double, Double, String) -> Unit)? = null,
) {
    KeepScreenOn()
    var confirmDelete by remember { mutableStateOf(false) }
    if (confirmDelete)
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text(str(R.string.delete_title, "name" to name)) },
            text = { Text(str(R.string.delete_body)) },
            confirmButton = {
                Button(onClick = { confirmDelete = false; onDelete() }, modifier = Modifier.heightIn(min = 48.dp).testTag("confirmDelete")) { Text(str(R.string.ask_delete)) }
            },
            dismissButton = {
                OutlinedButton(onClick = { confirmDelete = false }, modifier = Modifier.heightIn(min = 48.dp)) { Text(str(R.string.delete_keep)) }
            },
        )
    var goal by rememberSaveable { mutableStateOf("") }
    var settings by remember { mutableStateOf(false) }
    // A new answer opens as guided steps, full screen; "Show all steps" (or Back) returns here.
    val doneUi = ui as? AskUi.Done
    var guided by remember(doneUi) { mutableStateOf(true) }
    val reader = rememberReadAloud()
    if (doneUi != null && guided) {
        val ids = map.controls.map { it.id }.toSet()
        val gSteps = doneUi.result.answer.steps.filter { it.controlId in ids }
        if (gSteps.isNotEmpty() && doneUi.result.answer.questions.isNullOrEmpty()) {
            val where = str(answeredWhere(doneUi.result.ranOn))
            GuidedSteps(map, photo, gSteps, doneUi.goal, reader, safetyLine(map, gSteps), onShowAll = { reader.stop(); guided = false }) {
                if (doneUi.result.answer.mode == "fallback")
                    Text(FALLBACK_LABEL, style = MaterialTheme.typography.labelLarge, modifier = Modifier.background(panelColors.sunken, RoundedCornerShape(Tokens.Radius.key)).padding(horizontal = 14.dp, vertical = 8.dp))
                HybridChip(doneUi.result.ranOn, where, map, createdAt, doneUi.result.latencyMs)
            }
            return
        }
    }
    Column(
        Modifier.padding(16.dp).verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        val backLabel = str(R.string.ask_backLabel)
        TextButton(onClick = onBack, modifier = Modifier.heightIn(min = 48.dp).semantics { contentDescription = backLabel }) { Text(str(R.string.ask_back)) }
        Text(name, style = MaterialTheme.typography.headlineMedium, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.semantics { heading() })
        if (note != null) Text(note, style = MaterialTheme.typography.labelMedium)
        Pill(R.drawable.ic_phone, str(deviceChipText))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            TextButton(onClick = { settings = !settings }, modifier = Modifier.heightIn(min = 48.dp)) { Text(str(R.string.ask_settings)) }
            TextButton(onClick = { confirmDelete = true }, modifier = Modifier.heightIn(min = 48.dp).testTag("delete")) { Text(str(R.string.ask_delete)) }
        }
        if (settings) {
            val local = str(R.string.settings_local)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(local, modifier = Modifier.weight(1f))
                Switch(checked = deviceOnly, onCheckedChange = onDeviceOnly, modifier = Modifier.semantics { contentDescription = local }.testTag("deviceOnly"))
            }
            Text(str(R.string.settings_local_note), color = panelColors.muted)
        }
        OutlinedTextField(
            value = goal,
            onValueChange = { goal = it },
            label = { Text(str(R.string.ask_label)) },
            placeholder = { Text(str(R.string.ask_placeholder)) },
            textStyle = MaterialTheme.typography.bodyLarge,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Go),
            keyboardActions = KeyboardActions(onGo = { onAsk(goal) }),
            shape = RoundedCornerShape(Tokens.Radius.control),
            modifier = Modifier.fillMaxWidth().heightIn(min = 64.dp).testTag("goal"),
        )
        Button(
            onClick = { onAsk(goal) },
            enabled = goal.isNotBlank() && ui !is AskUi.Working && ui !is AskUi.Waiting,
            shape = RoundedCornerShape(Tokens.Radius.control),
            modifier = Modifier.fillMaxWidth().heightIn(min = 64.dp),
        ) { Text(str(R.string.ask_button)) }
        val sugg = suggestions(map, tasks)
        if (sugg.isNotEmpty()) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                for (s in sugg) Chip(s) { goal = s; onAsk(s) }
            }
        }
        when (ui) {
            AskUi.Idle -> if (photo != null) PhotoBoxes(photo, emptyList(), str(R.string.ask_photo, "name" to name))
            AskUi.Working -> Text(str(R.string.ask_working), modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
            AskUi.Waiting -> Text(str(R.string.ask_waiting), modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
            is AskUi.Problem ->
                Calm(
                    if (ui.kind == AskProblemKind.WARMING) R.drawable.ic_clock else if (ui.kind == AskProblemKind.CLOUD_REFUSED) R.drawable.ic_cloud_off else R.drawable.ic_minus,
                    str(problemHeading(ui.kind)), str(ASK_PROBLEM_COPY.getValue(ui.kind)),
                )
            is AskUi.Done -> AnswerView(name, map, photo, ui, onChoose, createdAt, onGuided = { guided = true }, tasks = tasks, onAsk = { g -> goal = g; onAsk(g) }, spotState = spotState, onCheckSpot = onCheckSpot)
        }
    }
}

@Composable
fun AnswerView(
    name: String,
    map: PanelMap,
    photo: ImageBitmap?,
    done: AskUi.Done,
    onChoose: (Int, String) -> Unit,
    createdAt: Long = 0L,
    onGuided: () -> Unit = {},
    /** The person's own tasks: the can't-do state offers up to 3 of the suggestions to tap. */
    tasks: List<String> = emptyList(),
    onAsk: (String) -> Unit = {},
    spotState: SpotState = SpotState.IDLE,
    onCheckSpot: ((Double, Double, String) -> Unit)? = null,
) {
    val a = done.result.answer
    val ids = map.controls.map { it.id }.toSet()
    val steps = a.steps.filter { it.controlId in ids }
    val where = str(answeredWhere(done.result.ranOn))
    // Never core's "This panel can't do that.": the appliance's own words, then what it can do.
    // No button for the function the goal names: never a stand-in; ask for a tap on the photo.
    val absent = if (steps.isEmpty() && a.noAnswer == "missing") a.missingFunction else null
    val noAnswerLine =
        if (absent != null) missingText(name, absent)
        else if (a.noAnswer == "cant") cantText(name, done.goal) else str(R.string.unclear)
    val tryThese = if (steps.isEmpty() && a.noAnswer == "cant") suggestions(map, tasks).take(3) else emptyList()
    // A new answer scrolls into view (the guided step starts at the top of the screen).
    val bring = remember { androidx.compose.foundation.relocation.BringIntoViewRequester() }
    LaunchedEffect(done) { kotlinx.coroutines.delay(150); bring.bringIntoView() }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.bringIntoViewRequester(bring).semantics { liveRegion = LiveRegionMode.Polite }) {
        if (steps.isEmpty()) {
            // Can't do it: one gentle "no" buzz, then the calm card.
            val v = androidx.compose.ui.platform.LocalView.current
            LaunchedEffect(done) { if (a.noAnswer == "cant") PanelHaptics.reject(v) }
            Calm(R.drawable.ic_minus, noAnswerLine, if (a.noAnswer == "cant" || absent != null) null else str(R.string.ask_youAsked, "goal" to done.goal))
            if (absent != null && photo != null && onCheckSpot != null) SpotPick(photo, absent, spotState, onCheckSpot)
            if (tryThese.isNotEmpty()) {
                Text(str(R.string.cant_try), style = MaterialTheme.typography.titleLarge)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.testTag("tryThese")) {
                    for (s in tryThese) Chip(s, big = true) { onAsk(s) }
                }
            }
        } else {
            Text(str(R.string.ask_to, "goal" to done.goal), style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
        }
        a.questions.orEmpty().forEachIndexed { n, q ->
            Column(
                Modifier.fillMaxWidth().background(panelColors.sunken, RoundedCornerShape(Tokens.Radius.photo)).padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(q.text, style = MaterialTheme.typography.titleLarge)
                q.choices?.let { cs ->
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        // A vague goal's choice asks again with it; a dial's choice adds its step.
                        for (c in cs) Chip(c, big = true, onSunken = true) {
                            if (q.refine == true) onAsk(refinedGoal(done.goal, c)) else onChoose(n, c)
                        }
                    }
                }
            }
        }
        // Icons in plain words, never "[hourglass icon]" (as on the step card).
        val words = steps.map { withIconNames(stepWords(map, it)) }
        val reader = rememberReadAloud()
        // Read-aloud says the English and where to look ("the button marked with Chinese characters").
        val spoken = steps.map { withIconNames(stepWords(map, it, voice = "speech")) }
        val footer: @Composable () -> Unit = {
            if (a.mode == "fallback")
                Text(FALLBACK_LABEL, style = MaterialTheme.typography.labelLarge, modifier = Modifier.background(panelColors.sunken, RoundedCornerShape(Tokens.Radius.key)).padding(horizontal = 14.dp, vertical = 8.dp))
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(painterResource(R.drawable.ic_info), contentDescription = null, tint = panelColors.accentText)
                Text(safetyLine(map, steps), style = MaterialTheme.typography.titleMedium)
            }
            HybridChip(done.result.ranOn, where, map, createdAt, done.result.latencyMs)
        }
        run {
            words.forEachIndexed { n, w ->
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    val b = map.controls.find { it.id == steps[n].controlId }?.box
                    if (photo != null && b != null && steps[n].action != "enter")
                        KeyCrop(photo, b, Modifier.height(40.dp))
                    Text("${n + 1}. $w", style = MaterialTheme.typography.bodyLarge)
                }
            }
            if (photo != null && steps.isNotEmpty()) PhotoBoxes(photo, photoMarks(map, steps), str(R.string.ask_photoSteps, "name" to name))
            if (steps.isNotEmpty())
                TextButton(onClick = onGuided, modifier = Modifier.heightIn(min = 48.dp).testTag("oneStep")) {
                    Text(str(R.string.ask_oneStep))
                }
            val stepLine = stringResource(R.string.read_step)
            val tryLine = str(R.string.cant_try)
            // Step-list controls only when there are steps (never on couldn't-find, can't-do or a
            // question with nothing to press yet).
            if (reader.ready && steps.isNotEmpty())
                OutlinedButton(
                    onClick = {
                        if (reader.speaking) reader.stop()
                        else reader.say(
                            // Read aloud says the same friendly words as the screen.
                            (if (steps.isEmpty()) listOf(noAnswerLine) + (if (tryThese.isEmpty()) emptyList() else listOf("$tryLine ${tryThese.joinToString(", ")}."))
                            else spoken.mapIndexed { n, w -> stepLine.fill("n" to n + 1, "words" to w) }) + safetyLine(map, steps),
                        )
                    },
                    modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp).testTag("readAloud"),
                ) { Text(str(if (reader.speaking) R.string.read_stop else R.string.read_all)) }
            footer()
        }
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

/**
 * The chip on every answer: a green standby LED and "Instant · offline-ready" on this phone, a cloud
 * and "Answered online" otherwise. Tap it for one plain sentence on how this one was answered.
 */
@Composable
fun HybridChip(ranOn: RanOn?, where: String, map: PanelMap? = null, createdAt: Long = 0L, latencyMs: Long = 0L) {
    var open by rememberSaveable { mutableStateOf(false) }
    val online = ranOn == RanOn.CLOUD
    val c = panelColors
    val more = str(if (open) R.string.where_hide else R.string.where_more)
    val seconds = String.format(Locale.US, "%.1f", latencyMs / 1000.0)
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(
            Modifier.background(c.sunken, RoundedCornerShape(50))
                .clickable(role = Role.Button, onClickLabel = more) { open = !open }
                .heightIn(min = 48.dp).padding(start = 14.dp, end = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (online) Icon(painterResource(R.drawable.ic_cloud), contentDescription = null, tint = c.cloud)
            else Box(Modifier.size(10.dp).background(c.device, androidx.compose.foundation.shape.CircleShape))
            Text(where, style = MaterialTheme.typography.labelMedium, modifier = Modifier.testTag("where"))
            Icon(painterResource(R.drawable.ic_info), contentDescription = null)
        }
        if (open)
            Text(
                str(if (online) R.string.where_online_detail else R.string.where_device_detail, "s" to seconds),
                style = MaterialTheme.typography.bodyLarge,
                modifier = Modifier.fillMaxWidth().background(c.sunken, RoundedCornerShape(Tokens.Radius.card)).padding(16.dp)
                    .semantics { liveRegion = LiveRegionMode.Polite }.testTag("whereDetail"),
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
fun Calm(icon: Int, title: String, body: String?) {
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
            if (body != null) Text(body)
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

/** Couldn't find the named button: tap the photo to mark it, then check that spot (only a crop is sent). */
@Composable
private fun SpotPick(photo: ImageBitmap, fn: String, state: SpotState, onCheck: (Double, Double, String) -> Unit) {
    var spot by remember(fn) { mutableStateOf<Pair<Float, Float>?>(null) }
    val marks = spot?.let { (x, y) ->
        val b = boxAround(x, y)
        listOf(BoxMark(b.x.toFloat(), b.y.toFloat(), b.w.toFloat(), b.h.toFloat(), "+"))
    } ?: emptyList()
    Box(
        Modifier.fillMaxWidth().aspectRatio(photo.width.toFloat() / photo.height.coerceAtLeast(1)).testTag("spotPhoto")
            .pointerInput(Unit) { detectTapGestures { o -> spot = o.x / size.width to o.y / size.height } },
    ) { PhotoBoxes(photo, marks, str(R.string.spot_photo)) }
    Button(
        onClick = { spot?.let { (x, y) -> onCheck(x.toDouble(), y.toDouble(), fn) } },
        enabled = spot != null && state != SpotState.LOOKING,
        shape = RoundedCornerShape(Tokens.Radius.control),
        modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp).testTag("checkSpot"),
    ) { Text(str(R.string.spot_check)) }
    Text(str(R.string.spot_privacy), color = panelColors.muted)
    val status = when (state) {
        SpotState.LOOKING -> str(R.string.spot_looking)
        SpotState.NONE -> str(R.string.spot_none)
        SpotState.OFFLINE -> str(R.string.spot_offline)
        SpotState.IDLE -> ""
    }
    if (status.isNotEmpty()) Text(status, style = MaterialTheme.typography.titleMedium, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
}
