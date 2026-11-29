package com.heartlinmachado.panel.ui

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.foundation.layout.aspectRatio

import androidx.compose.ui.input.pointer.pointerInput

import androidx.compose.foundation.gestures.detectTapGestures

import androidx.compose.ui.semantics.contentDescription
import androidx.compose.material3.AlertDialog
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import com.heartlinmachado.panel.core.shownName
import com.heartlinmachado.panel.core.spokenName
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
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.selection.selectable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.IconButton
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import com.heartlinmachado.panel.core.PanelMap
import com.heartlinmachado.panel.core.refinedGoal
import com.heartlinmachado.panel.core.safetyLine
import com.heartlinmachado.panel.core.withIconNames
import com.heartlinmachado.panel.core.Step
import com.heartlinmachado.panel.core.stepWords
import com.heartlinmachado.panel.core.ENGLISH
import com.heartlinmachado.panel.core.Voice
import com.heartlinmachado.panel.core.choiceWords
import com.heartlinmachado.panel.core.panelLang
import com.heartlinmachado.panel.core.LANG_INFO
import com.heartlinmachado.panel.core.questionWords
import com.heartlinmachado.panel.core.chipParts
import com.heartlinmachado.panel.core.chipWords
import com.heartlinmachado.panel.core.wordsToTranslate
import androidx.compose.runtime.rememberCoroutineScope
import kotlinx.coroutines.launch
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
    // One badge per step: a two-button hold or a "▲ or ▼" step rings both controls, and only the
    // first carries the number (the second is ringed, unnumbered, unless another step numbers it).
    val ringOnly = linkedSetOf<String>()
    steps.forEachIndexed { i, s ->
        val first = if (s.action == "enter" && pad != null) PAD_ID else s.controlId
        numbers[first] = numbers[first]?.let { "$it, ${i + 1}" } ?: "${i + 1}"
        ringOnly += listOfNotNull(s.withId, s.altId)
    }
    for (id in ringOnly) if (id !in numbers) numbers[id] = ""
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
    /** Ask [goal]; [shown] is the person's own words for it (a chip's plain words, or as typed). */
    onAsk: (goal: String, shown: String) -> Unit,
    onChoose: (Int, String) -> Unit,
    onBack: () -> Unit,
    onDelete: () -> Unit = {},
    onRename: (String) -> Unit = {},
    onExport: () -> Unit = {},
    /** "Re-learn this appliance": its words learned again (the person's choice only). */
    onRelearn: () -> Unit = {},
    /** When the panel was read online (for "Where this answer came from"). */
    createdAt: Long = 0L,
    /** Couldn't find the named button: checking the spot the person tapped (x, y 0–1, function). */
    spotState: SpotState = SpotState.IDLE,
    onCheckSpot: ((Double, Double, String) -> Unit)? = null,
    /** The answer language (speech is recognised in it), and choosing another (kept per appliance). */
    answerLang: String = "en",
    onAnswerLang: (String) -> Unit = {},
    /** For tests: the meanings' translator (default: ML Kit, on the phone only). */
    translator: Translator = MlKitTranslator,
    /** For tests: the mic (default: the phone's on-device recognizer). */
    voiceFactory: (Context) -> VoiceInput = { VoiceInput(DeviceRecognizer(it)) },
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
    var renaming by remember { mutableStateOf(false) }
    if (renaming) {
        var newName by remember(name) { mutableStateOf(name) }
        AlertDialog(
            onDismissRequest = { renaming = false },
            title = { Text(str(R.string.ask_rename)) },
            text = {
                OutlinedTextField(
                    value = newName, onValueChange = { newName = it }, singleLine = true,
                    label = { Text(str(R.string.rename_label)) },
                    textStyle = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier.fillMaxWidth().testTag("newName"),
                )
            },
            confirmButton = {
                Button(
                    onClick = { renaming = false; onRename(newName.trim()) }, enabled = newName.isNotBlank(),
                    modifier = Modifier.heightIn(min = 48.dp).testTag("saveName"),
                ) { Text(str(R.string.rename_save)) }
            },
            dismissButton = {
                OutlinedButton(onClick = { renaming = false }, modifier = Modifier.heightIn(min = 48.dp)) { Text(str(R.string.rename_cancel)) }
            },
        )
    }
    var goal by rememberSaveable { mutableStateOf("") }
    // Voice input on the phone only; the mic shows when the offline recognizer is installed.
    val ctx = LocalContext.current
    val voice = remember { voiceFactory(ctx) }
    LaunchedEffect(answerLang) { voice.refresh(answerLang) }
    DisposableEffect(voice) { onDispose { voice.close() } }
    var micDenied by remember { mutableStateOf(false) }
    var afterGrant by remember { mutableStateOf<(() -> Unit)?>(null) }
    val askMic = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        micDenied = !ok
        if (ok) afterGrant?.invoke()
        afterGrant = null
    }
    fun micTap(go: () -> Unit) {
        if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) go()
        else { afterGrant = go; askMic.launch(Manifest.permission.RECORD_AUDIO) }
    }
    var settings by remember { mutableStateOf(false) }
    // "Show the buttons": every saved button, numbered on the photo, with what it does.
    var showButtons by remember { mutableStateOf(false) }
    val chips = remember(map, tasks) { suggestionChips(map, tasks) }
    var chipText: (Suggestion) -> String = { it.label }
    // The keyboard closes once asked, so the answer (or its question) isn't hidden under it.
    val focus = androidx.compose.ui.platform.LocalFocusManager.current
    fun submit(words: String, shown: String = words) {
        if (words.isBlank() || ui is AskUi.Working || ui is AskUi.Waiting) return
        goal = ""
        focus.clearFocus()
        onAsk(goalFor(words, chips + chips.map { it.copy(label = chipText(it)) }), shown.trim())
    }
    // A new answer opens as guided steps, full screen; the list icon (or Back) returns here.
    val doneUi = ui as? AskUi.Done
    var guided by remember(doneUi) { mutableStateOf(true) }
    val reader = rememberReadAloud()
    val ids = map.controls.map { it.id }.toSet()
    val doneSteps = doneUi?.result?.answer?.steps.orEmpty().filter { it.controlId in ids }
    // Button meanings in the answer language, translated on the phone (else the English meaning).
    val meanings = remember(translator) { Meanings(translator) }
    val scope = rememberCoroutineScope()
    val toTranslate = remember(map, doneUi, answerLang, name) {
        val a = doneUi?.result?.answer
        wordsToTranslate(map, doneSteps, answerLang, listOfNotNull(
            applianceWordOf(name), a?.missingFunction,
        ) + a?.questions.orEmpty().mapNotNull { Regex("^Which (.+)\\?$").find(it.text)?.groupValues?.get(1) }) +
            // The suggestion chips' words, numbers kept (display only: a chip asks its English goal).
            chips.flatMap { chipParts(map, it.label, answerLang) }.distinct()
    }
    // Chosen: a language that needs words (chips, or meanings on a panel printed in another one) is
    // got right away, so the chips follow it before anything is asked.
    LaunchedEffect(answerLang, toTranslate) {
        val auto = answerLang != panelLang(map.controls) || chips.any { chipParts(map, it.label, answerLang).isNotEmpty() }
        meanings.refresh(answerLang, toTranslate, auto)
    }
    val answerVoice: Voice = remember(answerLang, meanings.dict) { meanings.voice(answerLang) }
    // A chip in the answer language once every word has a translation; until then, English.
    val known = meanings.dict[answerLang].orEmpty()
    chipText = { c -> chipWords(map, c.label, answerVoice) { it in known } }
    val chipsNeedWords = doneUi == null && chips.any { c -> chipParts(map, c.label, answerLang).any { it !in known } }
    val thePanelLang = remember(map) { panelLang(map.controls) }
    // No offline voice in the answer language: say so; read-aloud reads the English steps.
    val readLang = readLangFor(answerLang, reader)
    val langBar: @Composable () -> Unit = {
        LangBar(answerLang, thePanelLang, onAnswerLang)
        // On a panel printed in the answer language every name is already in it: no download offer.
        if (answerLang != thePanelLang || chipsNeedWords) {
            MeaningsNote(answerLang, meanings.state) { scope.launch { meanings.download(answerLang, toTranslate) } }
        }
        if (doneSteps.isNotEmpty() && noVoiceNote(answerLang, reader)) NoVoiceNote(answerLang)
    }
    if (doneUi != null && guided && doneSteps.isNotEmpty() && doneUi.result.answer.questions.isNullOrEmpty()) {
        val where = tl(answerLang, answeredWhere(doneUi.result.ranOn))
        val heading = echoGoal(doneUi.goal, doneUi.shown, tl(answerLang, R.string.guided_to))
        // Suggested steps (the compose fallback): one line, "Suggested steps: check the display …".
        val suggested = doneUi.result.answer.mode == "fallback"
        GuidedSteps(map, photo, doneSteps, heading, reader, safetyLine(map, doneSteps, answerLang, suggested), onShowAll = { reader.stop(); guided = false }, voice = answerVoice) {
            HybridChip(doneUi.result.ranOn, where, map, createdAt, doneUi.result.latencyMs, answerLang)
            langBar()
        }
        return
    }
    // Read aloud lives in the top bar, on the list of steps (the same words as the screen).
    val readIn = readLang ?: "en"
    val readVoice = if (readIn == answerLang) answerVoice else ENGLISH
    val stepLine = tl(readIn, R.string.read_step)
    val spoken = doneSteps.map { withIconNames(stepWords(map, it, "speech", readVoice)) }
    val spokenSafety = safetyLine(map, doneSteps, readIn, suggested = doneUi?.result?.answer?.mode == "fallback")
    val readAll: (() -> Unit)? =
        // "Show the buttons" open: read every button and what it does (in English, like the list).
        if (showButtons && map.controls.isNotEmpty()) {
            {
                if (reader.speaking) reader.stop()
                else reader.say(map.controls.mapIndexed { i, c -> "${i + 1}, ${spokenName(c, c.label)}. ${c.function}." }, "en")
            }
        } else if (doneUi != null && doneSteps.isNotEmpty() && readLang != null) {
            {
                if (reader.speaking) reader.stop()
                else reader.say(spoken.mapIndexed { n, w -> stepLine.fill("n" to n + 1, "words" to w) } + spokenSafety, readIn)
            }
        } else null
    val ready = deviceChipText == R.string.status_ready
    Column(Modifier.fillMaxSize()) {
        // Top bar: back, read aloud (on a list of steps), and the ⋯ menu.
        Row(Modifier.fillMaxWidth().padding(start = 4.dp, end = 4.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            BackLink(onBack)
            Box(Modifier.weight(1f))
            if (readAll != null) {
                val readLabel = when {
                    reader.speaking -> tl(answerLang, R.string.read_stop)
                    readLang == answerLang -> tl(answerLang, R.string.guided_read)
                    else -> tlk(answerLang, R.string.read_english, "read.english")
                }
                IconButton(onClick = readAll, modifier = Modifier.size(48.dp).semantics { contentDescription = readLabel }.testTag("readAloud")) {
                    Icon(painterResource(R.drawable.ic_speaker), contentDescription = null, tint = if (reader.speaking) panelColors.press else MaterialTheme.colorScheme.onBackground)
                }
            }
            MoreMenu(
                buttonsOpen = showButtons,
                onButtons = { showButtons = !showButtons },
                onSettings = { settings = !settings },
                onRename = { renaming = true },
                onExport = onExport,
                onRelearn = onRelearn,
                onDelete = { confirmDelete = true },
            )
        }
        val scroll = rememberScrollState()
        Column(
            Modifier.weight(1f).fillMaxWidth().verticalScroll(scroll).padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(name, style = MaterialTheme.typography.headlineMedium, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false).semantics { heading() })
                StatusDot(if (ready) tl(answerLang, R.string.status_ready) else str(deviceChipText), ready)
            }
            if (note != null) Text(note, style = MaterialTheme.typography.labelMedium, color = panelColors.muted)
            if (settings) {
                val local = str(R.string.settings_local)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(local, modifier = Modifier.weight(1f))
                    Switch(checked = deviceOnly, onCheckedChange = onDeviceOnly, modifier = Modifier.semantics { contentDescription = local }.testTag("deviceOnly"))
                }
                Text(str(R.string.settings_local_note), color = panelColors.muted)
            }
            if (showButtons) ButtonList(map, photo) { showButtons = false }
            langBar()
            when (ui) {
                AskUi.Idle -> if (photo != null && !showButtons) PhotoHero(photo, map, str(R.string.ask_photo, "name" to name))
                AskUi.Working, AskUi.Waiting -> {
                    if (photo != null) PhotoHero(photo, map, str(R.string.ask_photo, "name" to name))
                    Text(str(if (ui == AskUi.Working) R.string.ask_working else R.string.ask_waiting), style = MaterialTheme.typography.titleMedium, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                }
                is AskUi.Problem -> {
                    if (photo != null) PhotoHero(photo, map, str(R.string.ask_photo, "name" to name))
                    Calm(
                        if (ui.kind == AskProblemKind.WARMING) R.drawable.ic_clock else if (ui.kind == AskProblemKind.CLOUD_REFUSED) R.drawable.ic_cloud_off else R.drawable.ic_minus,
                        str(problemHeading(ui.kind)), str(ASK_PROBLEM_COPY.getValue(ui.kind)),
                    )
                }
                is AskUi.Done -> AnswerView(name, map, photo, ui, onChoose, createdAt, tasks = tasks, onAsk = { g, shown -> submit(g, shown) }, chipText = chipText, spotState = spotState, onCheckSpot = onCheckSpot, lang = answerLang, voice = answerVoice)
            }
            // Room below the last line, so nothing sits under the box at the bottom.
            Box(Modifier.height(16.dp))
        }
        // Pinned at the bottom: a few suggestions, then the goal box with its send arrow.
        Column(
            Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.background).imePadding().padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (ui !is AskUi.Done && chips.isNotEmpty() && chipsNeedWords) {
                val native = LANG_INFO[answerLang]?.native ?: ""
                when (meanings.state) {
                    TrState.GETTING -> Text(tlk(answerLang, R.string.translate_readying, "translate.readying", "language" to native), color = panelColors.muted, modifier = Modifier.testTag("chipsNote").semantics { liveRegion = LiveRegionMode.Polite })
                    TrState.NONE -> Text(tlk(answerLang, R.string.translate_unavailable, "translate.unavailable", "language" to native), color = panelColors.muted, modifier = Modifier.testTag("chipsNote").semantics { liveRegion = LiveRegionMode.Polite })
                    else -> Unit
                }
            }
            if (ui !is AskUi.Done && chips.isNotEmpty())
                Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).testTag("suggestions"), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (c in chips) Chip(chipText(c)) { submit(c.goal, chipText(c)) }
                }
            val busy = ui is AskUi.Working || ui is AskUi.Waiting
            GoalBox(goal, { goal = it }, enabled = !busy, voice = voice, lang = answerLang, onMic = { micTap { voice.tap({ goal = it }) { heard -> submit(heard) } } }) { submit(goal) }
            if (voice.listening) Text(tl(answerLang, R.string.ask_listening), style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(start = 20.dp).clearAndSetSemantics {})
            if (voice.status == VoiceStatus.DOWNLOADABLE || voice.downloading || voice.downloadFailed)
                TextButton(onClick = { voice.download() }, enabled = !voice.downloading, modifier = Modifier.heightIn(min = 48.dp).testTag("voiceGet")) {
                    Text(tl(answerLang, if (voice.downloading) R.string.ask_voiceGetting else R.string.ask_voiceGet))
                }
            if (voice.downloadFailed) Text(tl(answerLang, R.string.ask_voiceFailed), color = panelColors.muted)
            if (micDenied) Text(tl(answerLang, R.string.ask_micDenied), color = panelColors.muted)
            // "Listening" / "Stopped", announced by TalkBack.
            val said = voice.said
            if (said != null) Text(
                str(if (said == VoiceInput.Said.LISTENING) R.string.ask_listening else R.string.ask_stopped),
                modifier = Modifier.size(1.dp).semantics { liveRegion = LiveRegionMode.Polite }.testTag("micStatus"),
                color = androidx.compose.ui.graphics.Color.Transparent,
            )
        }
    }
}

/** The goal box, pinned at the bottom like a message box: Enter or the arrow inside it asks. */
@Composable
fun GoalBox(value: String, onValue: (String) -> Unit, enabled: Boolean, voice: VoiceInput? = null, lang: String = "en", onMic: () -> Unit = {}, onSubmit: () -> Unit) {
    val send = tl(lang, R.string.ask_button)
    val label = tl(lang, R.string.ask_label)
    val listening = voice?.listening == true
    val micLabel = tl(lang, if (listening) R.string.ask_stopListening else R.string.ask_speak)
    OutlinedTextField(
        value = value,
        onValueChange = onValue,
        readOnly = listening,
        placeholder = { Text(tl(lang, if (listening) R.string.ask_listening else R.string.ask_label)) },
        textStyle = MaterialTheme.typography.bodyLarge,
        singleLine = true,
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
        keyboardActions = KeyboardActions(onSend = { onSubmit() }),
        trailingIcon = { Row(verticalAlignment = Alignment.CenterVertically) {
            if (voice?.status == VoiceStatus.AVAILABLE)
                IconButton(
                    onClick = onMic,
                    enabled = enabled,
                    modifier = Modifier.size(48.dp).semantics { contentDescription = micLabel; stateDescription = if (listening) "On" else "Off" }.testTag("mic"),
                ) {
                    Box(
                        Modifier.size(40.dp).then(if (listening) Modifier.background(panelColors.press, CircleShape).border(3.dp, MaterialTheme.colorScheme.onBackground, CircleShape) else Modifier),
                        contentAlignment = Alignment.Center,
                    ) { Icon(painterResource(R.drawable.ic_mic), contentDescription = null, tint = if (listening) panelColors.onPress else MaterialTheme.colorScheme.onBackground) }
                }
            IconButton(
                onClick = onSubmit,
                enabled = enabled && value.isNotBlank(),
                modifier = Modifier.size(48.dp).semantics { contentDescription = send }.testTag("send"),
            ) {
                Box(
                    Modifier.size(40.dp).background(if (enabled && value.isNotBlank()) panelColors.press else panelColors.sunken, CircleShape),
                    contentAlignment = Alignment.Center,
                ) { Icon(painterResource(R.drawable.ic_send), contentDescription = null, tint = if (enabled && value.isNotBlank()) panelColors.onPress else panelColors.muted) }
            }
        } },
        shape = RoundedCornerShape(28.dp),
        modifier = Modifier.fillMaxWidth().heightIn(min = 60.dp).semantics { contentDescription = label }.testTag("goal"),
    )
}

/** The ⋯ menu in the top bar: answer settings, rename, re-learn, save as a file, delete (which confirms). */
@Composable
private fun MoreMenu(buttonsOpen: Boolean, onButtons: () -> Unit, onSettings: () -> Unit, onRename: () -> Unit, onExport: () -> Unit, onRelearn: () -> Unit, onDelete: () -> Unit) {
    var open by remember { mutableStateOf(false) }
    val more = str(R.string.ask_more)
    Box {
        IconButton(onClick = { open = true }, modifier = Modifier.size(48.dp).semantics { contentDescription = more }.testTag("more")) {
            Icon(painterResource(R.drawable.ic_more), contentDescription = null)
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            @Composable
            fun item(text: Int, tag: String, f: () -> Unit) =
                DropdownMenuItem(
                    text = { Text(str(text), style = MaterialTheme.typography.bodyLarge) },
                    onClick = { open = false; f() },
                    modifier = Modifier.heightIn(min = 48.dp).testTag(tag),
                )
            item(R.string.ask_settings, "menuSettings", onSettings)
            item(if (buttonsOpen) R.string.ask_hideButtons else R.string.ask_buttons, "menuButtons", onButtons)
            item(R.string.ask_rename, "menuRename", onRename)
            item(R.string.ask_relearn, "menuRelearn", onRelearn)
            item(R.string.ask_export, "menuExport", onExport)
            item(R.string.ask_delete, "delete", onDelete)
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
    /** The person's own tasks: the can't-do state offers up to 3 of the suggestions to tap. */
    tasks: List<String> = emptyList(),
    onAsk: (goal: String, shown: String) -> Unit = { _, _ -> },
    /** A suggestion chip's words in the answer language (display only). */
    chipText: (Suggestion) -> String = { it.label },
    spotState: SpotState = SpotState.IDLE,
    onCheckSpot: ((Double, Double, String) -> Unit)? = null,
    /** The answer language, and its wording (meanings translated on the phone). */
    lang: String = "en",
    voice: Voice = ENGLISH,
) {
    val a = done.result.answer
    val ids = map.controls.map { it.id }.toSet()
    val steps = a.steps.filter { it.controlId in ids }
    val questions = a.questions.orEmpty()
    val where = tl(lang, answeredWhere(done.result.ranOn))
    // Never core's "This panel can't do that.": the appliance's own words, then what it can do.
    // No button for the function the goal names: never a stand-in; ask for a tap on the photo.
    val absent = if (steps.isEmpty() && a.noAnswer == "missing") a.missingFunction else null
    // A job this appliance doesn't do ("quick dry" on a washer), decided in code: name the job.
    val lacks = if (steps.isEmpty() && a.noAnswer == "cant") a.lacks else null
    val noAnswerLine =
        if (absent != null) missingText(name, absent, lang, voice.tr)
        else if (lacks != null) lacksText(name, lacks.verb, lang, voice.tr)
        else if (a.noAnswer == "cant") cantText(name, done.shown, lang, voice.tr) else tl(lang, R.string.unclear)
    // Spin isn't drying: said, when the missing job is drying and the appliance spins.
    val spinNote = lacks?.spin?.let { sp -> str(R.string.cant_spin, "spin" to sp).let { if (lang == "en") it else voice.tr(it) } }
    // The closest thing first (the part of the goal it can do, or the same goal with its own job),
    // never answered silently; then what else it can do.
    val closest = lacks?.tryGoal?.let { listOf(Suggestion(it, it)) } ?: emptyList()
    val tryThese = if (steps.isEmpty() && questions.isEmpty() && a.noAnswer == "cant")
        (closest + suggestionChips(map, tasks, 3).filter { s -> closest.none { it.label.equals(s.label, ignoreCase = true) } }).take(3)
    else emptyList()
    // A new answer scrolls into view.
    val bring = remember { androidx.compose.foundation.relocation.BringIntoViewRequester() }
    LaunchedEffect(done) { kotlinx.coroutines.delay(150); bring.bringIntoView() }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.bringIntoViewRequester(bring).semantics { liveRegion = LiveRegionMode.Polite }) {
        // A question: only the question, and its choices (English first, the printed words below).
        @Composable
        fun Questions() = questions.forEachIndexed { n, q ->
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(questionWords(map, q, voice), style = MaterialTheme.typography.headlineSmall, modifier = Modifier.semantics { heading() }.testTag("question"))
                Text(tl(lang, R.string.question_pick), style = MaterialTheme.typography.bodyLarge, color = panelColors.muted)
                q.choices?.let { cs ->
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        // A vague goal's choice asks again with it; a dial's choice adds its step.
                        for (c in cs) ChoiceChip(c, if (lang == "en") null else choiceWords(map, q, choiceParts(c).first, voice)) {
                            if (q.refine == true) onAsk(refinedGoal(done.goal, c), refinedGoal(done.shown, choiceParts(c).first)) else onChoose(n, c)
                        }
                    }
                }
            }
        }
        if (steps.isEmpty() && questions.isNotEmpty()) {
            if (photo != null) PhotoHero(photo, map, str(R.string.ask_photo, "name" to name))
            Questions()
        } else if (steps.isEmpty()) {
            // Can't do it: one gentle "no" buzz, then the calm card. No safety line: nothing to press.
            val v = androidx.compose.ui.platform.LocalView.current
            LaunchedEffect(done) { if (a.noAnswer == "cant") PanelHaptics.reject(v) }
            Calm(R.drawable.ic_minus, noAnswerLine, if (spinNote != null) spinNote else if (a.noAnswer == "cant" || absent != null) null else tl(lang, R.string.ask_youAsked, "goal" to done.shown))
            if (absent != null && photo != null && onCheckSpot != null) SpotPick(photo, absent, spotState, onCheckSpot, lang)
            if (tryThese.isNotEmpty()) {
                Text(tl(lang, R.string.cant_try), style = MaterialTheme.typography.titleLarge)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.testTag("tryThese")) {
                    for (s in tryThese) Chip(chipText(s), big = true) { onAsk(s.goal, chipText(s)) }
                }
            }
        } else {
            Text(echoGoal(done.goal, done.shown, tl(lang, R.string.ask_to)), style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() }.testTag("echo"))
            if (photo != null) PhotoBoxes(photo, photoMarks(map, steps), str(R.string.ask_photoSteps, "name" to name))
            // Icons in plain words, never "[hourglass icon]" (as on the step card).
            steps.forEachIndexed { n, s ->
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    val b = map.controls.find { it.id == s.controlId }?.box
                    if (photo != null && b != null && s.action != "enter") KeyCrop(photo, b, Modifier.height(40.dp))
                    val line = withIconNames(stepWords(map, s, "screen", voice))
                    Text("${n + 1}. $line", style = MaterialTheme.typography.bodyLarge)
                }
            }
            // A dial's position still to choose, under its steps.
            Questions()
            // The safety line only where there is something to press; suggested steps (the compose
            // fallback) merge into it: "Suggested steps: check the display shows the change."
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.testTag("safety")) {
                Icon(painterResource(R.drawable.ic_info), contentDescription = null, tint = panelColors.accentText)
                Text(safetyLine(map, steps, lang, suggested = a.mode == "fallback"), style = MaterialTheme.typography.titleMedium)
            }
        }
        HybridChip(done.result.ranOn, where, map, createdAt, done.result.latencyMs, lang)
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
fun HybridChip(ranOn: RanOn?, where: String, map: PanelMap? = null, createdAt: Long = 0L, latencyMs: Long = 0L, lang: String = "en") {
    var open by rememberSaveable { mutableStateOf(false) }
    val online = ranOn == RanOn.CLOUD
    val c = panelColors
    val more = tl(lang, if (open) R.string.where_hide else R.string.where_more)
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
                tl(lang, if (online) R.string.where_online_detail else R.string.where_device_detail, "s" to seconds),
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
private fun SpotPick(photo: ImageBitmap, fn: String, state: SpotState, onCheck: (Double, Double, String) -> Unit, lang: String = "en") {
    var spot by remember(fn) { mutableStateOf<Pair<Float, Float>?>(null) }
    val marks = spot?.let { (x, y) ->
        val b = boxAround(x, y)
        listOf(BoxMark(b.x.toFloat(), b.y.toFloat(), b.w.toFloat(), b.h.toFloat(), "+"))
    } ?: emptyList()
    Box(
        Modifier.fillMaxWidth().aspectRatio(photo.width.toFloat() / photo.height.coerceAtLeast(1)).testTag("spotPhoto")
            .pointerInput(Unit) { detectTapGestures { o -> spot = o.x / size.width to o.y / size.height } },
    ) { PhotoBoxes(photo, marks, tl(lang, R.string.spot_photo)) }
    Button(
        onClick = { spot?.let { (x, y) -> onCheck(x.toDouble(), y.toDouble(), fn) } },
        enabled = spot != null && state != SpotState.LOOKING,
        shape = RoundedCornerShape(Tokens.Radius.control),
        modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp).testTag("checkSpot"),
    ) { Text(tl(lang, R.string.spot_check)) }
    Text(tl(lang, R.string.spot_privacy), color = panelColors.muted)
    val status = when (state) {
        SpotState.LOOKING -> tl(lang, R.string.spot_looking)
        SpotState.NONE -> tl(lang, R.string.spot_none)
        SpotState.OFFLINE -> tl(lang, R.string.spot_offline)
        SpotState.IDLE -> ""
    }
    if (status.isNotEmpty()) Text(status, style = MaterialTheme.typography.titleMedium, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
}

/**
 * "Show the buttons": the saved photo with every button numbered, and what each one does, the same
 * as the Scan's check, any time after. Read-only; "Read the photo again" on the website changes it.
 */
@Composable
private fun ButtonList(map: PanelMap, photo: ImageBitmap?, onClose: () -> Unit) {
    val controls = map.controls
    // A row tapped: only that button is shown on the photo (a busy panel has many numbers).
    var picked by remember(map) { mutableStateOf<String?>(null) }
    val photoView = remember { BringIntoViewRequester() }
    val scope = rememberCoroutineScope()
    val all = remember(controls) { tidyMarks(controls) }
    Column(Modifier.fillMaxWidth().testTag("buttonList"), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(str(R.string.buttons_title), style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
        if (controls.isEmpty()) Text(str(R.string.buttons_none))
        else {
            Text(str(R.string.buttons_tap), color = panelColors.muted)
            photo?.let { p ->
                val i = controls.indexOfFirst { it.id == picked }
                val marks = if (i < 0) all else controls[i].box.let { b -> listOf(BoxMark(b.x.toFloat(), b.y.toFloat(), b.w.toFloat(), b.h.toFloat(), "${i + 1}")) }
                Box(Modifier.bringIntoViewRequester(photoView)) { PhotoBoxes(p, marks, str(R.string.buttons_photo)) }
            }
            controls.forEachIndexed { i, c ->
                val on = picked == c.id
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 48.dp)
                        .then(if (on) Modifier.border(2.dp, MaterialTheme.colorScheme.onBackground, RoundedCornerShape(12.dp)) else Modifier)
                        .selectable(selected = on, role = Role.Button) {
                            picked = if (on) null else c.id
                            if (!on) scope.launch { photoView.bringIntoView() }
                        }
                        .padding(horizontal = 8.dp, vertical = 6.dp)
                        .testTag("buttonRow"),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        buildAnnotatedString {
                            withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append("${i + 1}. ${shownName(c, c.label)}") }
                            if (c.function.isNotBlank()) append("  ${c.function}")
                        },
                        style = MaterialTheme.typography.bodyLarge,
                    )
                }
            }
        }
        OutlinedButton(onClick = onClose, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("hideButtons")) { Text(str(R.string.ask_hideButtons)) }
    }
}
