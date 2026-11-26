package com.heartlinmachado.panel.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.Alignment
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.ui.res.painterResource
import com.heartlinmachado.panel.R
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.intl.LocaleList
import androidx.compose.ui.text.withStyle
import com.heartlinmachado.panel.core.langTag
import com.heartlinmachado.panel.core.printedDiffers
import android.Manifest
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.view.LifecycleCameraController
import androidx.camera.view.PreviewView
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import com.heartlinmachado.panel.core.Box as MapBox
import com.heartlinmachado.panel.core.ConfirmQuestion
import com.heartlinmachado.panel.core.Corrections
import com.heartlinmachado.panel.core.PanelMap
import com.heartlinmachado.panel.core.applyCorrections
import com.heartlinmachado.panel.core.confirmQuestions
import com.heartlinmachado.panel.core.holdPatch
import com.heartlinmachado.panel.core.jo
import com.heartlinmachado.panel.core.shownName
import com.heartlinmachado.panel.teach.PHOTO_TIPS
import com.heartlinmachado.panel.teach.PROBLEM_COPY
import com.heartlinmachado.panel.teach.ProblemKind
import com.heartlinmachado.panel.teach.TeachProblem
import com.heartlinmachado.panel.teach.prepareJpeg
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** What Teach hands back to be saved. */
data class TeachResult(val name: String, val raw: PanelMap, val corr: Corrections, val jpeg: ByteArray, val tasks: List<String>, val note: String? = null)

private sealed interface Stage {
    data object Camera : Stage
    data class Learning(val retry: Boolean) : Stage
    data class Problem(val kind: ProblemKind) : Stage
    data object Overview : Stage
    data class Add(val spot: Pair<Float, Float>?) : Stage
    data class Question(val i: Int) : Stage
    data object Name : Stage
}

/** A box around a tapped spot (fractions of the photo), as on web. */
fun boxAround(x: Float, y: Float, w: Double = 0.1, h: Double = 0.08): MapBox =
    MapBox((x - w / 2).coerceIn(0.0, 1 - w), (y - h / 2).coerceIn(0.0, 1 - h), w, h)

/** Merge a patch into the rename correction for one control (as web Teach.tsx `rename`). */
fun renamed(c: Corrections, id: String, patch: JsonObject): Corrections {
    val prev = c.rename?.get(id) ?: JsonObject(emptyMap())
    return c.copy(rename = (c.rename ?: emptyMap()) + (id to JsonObject(prev + patch)))
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TeachScreen(
    learn: suspend (jpeg: ByteArray, onRetry: () -> Unit, onChecking: () -> Unit, onAdded: (Int) -> Unit) -> PanelMap,
    onSave: (TeachResult) -> Unit,
    onCancel: () -> Unit,
) {
    KeepScreenOn()
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var stage by remember { mutableStateOf<Stage>(Stage.Camera) }
    var jpeg by remember { mutableStateOf<ByteArray?>(null) }
    var photo by remember { mutableStateOf<ImageBitmap?>(null) }
    var raw by remember { mutableStateOf<PanelMap?>(null) }
    var corr by remember { mutableStateOf(Corrections()) }
    var questions by remember { mutableStateOf<List<ConfirmQuestion>>(emptyList()) }
    /** Looking again for missed controls; how many that added (shown in the quick check). */
    var checking by remember { mutableStateOf(false) }
    var added by remember { mutableStateOf(0) }
    val map = raw?.let { applyCorrections(it, corr) }

    fun start(bytes: ByteArray) {
        scope.launch {
            stage = Stage.Learning(false)
            try {
                val prepared = withContext(Dispatchers.Default) { prepareJpeg(bytes) }
                jpeg = prepared
                photo = BitmapFactory.decodeByteArray(prepared, 0, prepared.size)?.asImageBitmap()
                checking = false
                added = 0
                raw = learn(prepared, { stage = Stage.Learning(true) }, { checking = true }, { added = it })
                corr = Corrections()
                stage = Stage.Overview
            } catch (p: TeachProblem) {
                stage = Stage.Problem(p.kind)
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Throwable) {
                stage = Stage.Problem(ProblemKind.OTHER)
            }
        }
    }
    fun toQuestions() {
        val m = map ?: return
        questions = confirmQuestions(m).filter { it.id != "_all" }
        stage = if (questions.isNotEmpty()) Stage.Question(0) else Stage.Name
    }
    fun next(i: Int) {
        stage = if (i + 1 < questions.size) Stage.Question(i + 1) else Stage.Name
    }

    Column(Modifier.padding(16.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        TextButton(onClick = onCancel, modifier = Modifier.heightIn(min = 48.dp)) { Text("← Your panels") }
        when (val s = stage) {
            Stage.Camera -> CameraStage(onPhoto = ::start, onFile = { uri -> scope.launch { readUri(ctx, uri)?.let(::start) } })
            is Stage.Learning -> {
                Heading(if (checking) "Looking again for buttons I missed…" else if (s.retry) "Trying once more…" else "Scanning your appliance…")
                Text("This takes about 10–30 seconds. Only this photo is sent; nothing else.", modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                photo?.let {
                    Box {
                        PhotoBoxes(it, emptyList(), "Your photo", modifier = Modifier.drawWithContent { drawContent(); drawRect(Color.Black.copy(alpha = 0.5f)) })
                        Row(
                            Modifier.align(Alignment.BottomStart).padding(12.dp).background(Color.Black.copy(alpha = 0.72f), RoundedCornerShape(Tokens.Radius.control)).padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Icon(painterResource(R.drawable.ic_cloud), contentDescription = null, tint = Color.White)
                            Text("Reading your panel online · this happens once", color = Color.White, style = MaterialTheme.typography.labelLarge)
                        }
                    }
                }
            }
            is Stage.Problem -> {
                val (title, body) = PROBLEM_COPY.getValue(s.kind)
                Heading(title)
                Text(body, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive })
                if (s.kind == ProblemKind.TIMEOUT || s.kind == ProblemKind.UNCLEAR) PHOTO_TIPS.forEach { Text("• $it") }
                val j = jpeg
                if (j != null && s.kind != ProblemKind.PAUSED)
                    Button(onClick = { start(j) }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text("Try this photo again") }
                OutlinedButton(onClick = { stage = Stage.Camera }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text("Take another photo") }
            }
            Stage.Overview -> {
                val m = map ?: return@Column
                Heading("Quick check (optional)")
                Text("Found ${m.controls.size} buttons", style = MaterialTheme.typography.displaySmall)
                // A second look added controls: say so, and ask the person to check for more.
                Text(
                    if (added > 0) "I found ${m.controls.size} controls; did I miss any?"
                    else "I found ${m.controls.size} buttons. Skip this, or check them: answers work either way.",
                )
                // Up to 8 translations, so a foreign panel reads at a glance.
                val tags = m.controls.filter { printedDiffers(it) != null }.take(8)
                if (tags.isNotEmpty())
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        for (c in tags)
                            Text(
                                buildAnnotatedString {
                                    val lt = langTag(c)
                                    if (lt != null) withStyle(SpanStyle(localeList = LocaleList(lt))) { append(printedDiffers(c)!!) } else append(printedDiffers(c)!!)
                                    append(" → ${c.meaning ?: c.label}")
                                },
                                style = MaterialTheme.typography.labelLarge,
                                modifier = Modifier.background(panelColors.sunken, RoundedCornerShape(50)).padding(horizontal = 12.dp, vertical = 6.dp)
                                    .semantics { contentDescription = "${printedDiffers(c)} means ${c.meaning ?: c.label}" },
                            )
                    }
                if (added == 0) Text("Did Panel miss any buttons?", style = MaterialTheme.typography.titleLarge)
                FoundFlow()
                Button(
                    onClick = { stage = Stage.Name },
                    modifier = Modifier.fillMaxWidth().heightIn(min = 72.dp).testTag("skip"),
                ) { Text("Skip", style = MaterialTheme.typography.titleLarge) }
                Text(m.controls.mapIndexed { i, c -> "${i + 1}. ${shownName(c, c.label)}" }.joinToString("\n"))
                photo?.let { p -> PhotoBoxes(p, tidyMarks(m.controls), "Your photo with ${m.controls.size} buttons numbered", found = true) }
                OutlinedButton(onClick = ::toQuestions, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text("Check the buttons") }
                OutlinedButton(onClick = { stage = Stage.Add(null) }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text("Add a missed button") }
            }
            is Stage.Add -> {
                Heading(if (s.spot == null) "Tap the spot of the missed button" else "What is this button called?")
                val p = photo
                if (p != null)
                    TappablePhoto(p, s.spot) { x, y -> stage = Stage.Add(x to y) }
                if (s.spot != null) {
                    var label by remember { mutableStateOf("") }
                    OutlinedTextField(label, { label = it }, label = { Text("Name printed on it") }, modifier = Modifier.fillMaxWidth().testTag("addLabel"))
                    Button(
                        onClick = {
                            val b = boxAround(s.spot.first, s.spot.second)
                            val add = jo("function" to label.trim(), "label" to label.trim(), "box" to jo("x" to b.x, "y" to b.y, "w" to b.w, "h" to b.h))
                            corr = corr.copy(add = (corr.add ?: emptyList()) + add)
                            stage = Stage.Overview
                        },
                        enabled = label.isNotBlank(),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                    ) { Text("Add this button") }
                }
                OutlinedButton(onClick = { stage = Stage.Overview }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Back") }
            }
            is Stage.Question -> {
                val m = map ?: return@Column
                val q = questions.getOrNull(s.i) ?: return@Column
                val (cid, extra) = q.id.split(":").let { it[0] to it.getOrNull(1) }
                val c = m.controls.find { it.id == cid }
                if (c == null) {
                    LaunchedEffect(s.i) { next(s.i) }
                    return@Column
                }
                Text("Question ${s.i + 1} of ${questions.size}")
                Heading(q.question)
                photo?.let { p -> PhotoBoxes(p, listOf(BoxMark(c.box.x.toFloat(), c.box.y.toFloat(), c.box.w.toFloat(), c.box.h.toFloat(), "?")), "Your photo with ${c.label} outlined") }
                when (extra) {
                    "hold" -> FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        for (choice in q.choices.orEmpty())
                            OutlinedButton(onClick = { corr = renamed(corr, c.id, holdPatch(choice)); next(s.i) }, modifier = Modifier.heightIn(min = 48.dp)) { Text(choice) }
                        OutlinedButton(onClick = { corr = renamed(corr, c.id, holdPatch(null)); next(s.i) }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Nothing / not sure") }
                    }
                    "adds" -> FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        for ((label, sec) in listOf("10 seconds" to 10, "30 seconds" to 30, "1 minute" to 60, "10 minutes" to 600))
                            OutlinedButton(onClick = { corr = renamed(corr, c.id, jo("addsSeconds" to sec)); next(s.i) }, modifier = Modifier.heightIn(min = 48.dp)) { Text(label) }
                        OutlinedButton(onClick = { corr = renamed(corr, c.id, jo("addsSeconds" to null)); next(s.i) }, modifier = Modifier.heightIn(min = 48.dp)) { Text("I don't know") }
                    }
                    "options" -> {
                        var text by remember(q.id) { mutableStateOf("") }
                        OutlinedTextField(text, { text = it }, label = { Text("Separate them with commas") }, modifier = Modifier.fillMaxWidth())
                        Button(onClick = {
                            val opts = text.split(',', '\n').map { it.trim() }.filter { it.isNotEmpty() }
                            if (opts.isNotEmpty()) corr = renamed(corr, c.id, JsonObject(mapOf("options" to JsonArray(opts.map(::JsonPrimitive)))))
                            next(s.i)
                        }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text("Next") }
                    }
                    else -> {
                        var renaming by remember(q.id) { mutableStateOf(false) }
                        var label by remember(q.id) { mutableStateOf(c.label) }
                        if (!renaming) {
                            Button(onClick = { corr = renamed(corr, c.id, JsonObject(emptyMap())); next(s.i) }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text("Yes, that's right") }
                            OutlinedButton(onClick = { renaming = true }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text("No, it's something else") }
                            OutlinedButton(onClick = { corr = corr.copy(remove = (corr.remove ?: emptyList()) + c.id); next(s.i) }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text("It's not a button") }
                        } else {
                            OutlinedTextField(label, { label = it }, label = { Text("What is it called?") }, modifier = Modifier.fillMaxWidth())
                            Button(onClick = { corr = renamed(corr, c.id, jo("label" to label.trim(), "function" to label.trim())); next(s.i) }, enabled = label.isNotBlank(), modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text("Save") }
                        }
                    }
                }
                TextButton(onClick = { stage = Stage.Name }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Skip the rest and keep my guesses") }
            }
            Stage.Name -> {
                val m = map ?: return@Column
                var name by remember { mutableStateOf(m.appliance.replaceFirstChar { it.uppercase() }) }
                var tasks by remember { mutableStateOf("") }
                var note by remember { mutableStateOf("") }
                Heading("What should we call it?")
                OutlinedTextField(name, { name = it }, label = { Text("Name") }, modifier = Modifier.fillMaxWidth().testTag("name"))
                OutlinedTextField(note, { note = it }, label = { Text("Note shown under the name (optional)") }, modifier = Modifier.fillMaxWidth().testTag("note"))
                OutlinedTextField(tasks, { tasks = it }, label = { Text("Things you usually do with it (optional, separate with commas)") }, modifier = Modifier.fillMaxWidth())
                Button(
                    onClick = {
                        val r = raw ?: return@Button
                        val j = jpeg ?: return@Button
                        onSave(TeachResult(name.trim(), r, corr, j, tasks.split(',', '\n').map { it.trim() }.filter { it.isNotEmpty() }, note.trim().ifEmpty { null }))
                    },
                    enabled = name.isNotBlank(),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                ) { Text("Save this appliance") }
            }
        }
    }
}

@Composable
private fun Heading(text: String) =
    Text(text, style = MaterialTheme.typography.headlineMedium, modifier = Modifier.semantics { heading() })

@Composable
private fun TappablePhoto(photo: ImageBitmap, spot: Pair<Float, Float>?, onTap: (Float, Float) -> Unit) {
    val marks = spot?.let { (x, y) -> val b = boxAround(x, y); listOf(BoxMark(b.x.toFloat(), b.y.toFloat(), b.w.toFloat(), b.h.toFloat(), "+")) } ?: emptyList()
    Box(
        Modifier.fillMaxWidth().aspectRatio(photo.width.toFloat() / photo.height.coerceAtLeast(1)).pointerInput(Unit) {
            detectTapGestures { o -> onTap(o.x / size.width, o.y / size.height) }
        },
    ) { PhotoBoxes(photo, marks, "Your photo. Tap where the missed button is.") }
}

@Composable
private fun CameraStage(onPhoto: (ByteArray) -> Unit, onFile: (Uri) -> Unit) {
    val ctx = LocalContext.current
    val owner = LocalLifecycleOwner.current
    var allowed by remember { mutableStateOf(ContextCompat.checkSelfPermission(ctx, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) }
    var busy by remember { mutableStateOf(false) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed = it }
    // The system photo picker: no storage permission, only the chosen photo is shared with Panel.
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri -> if (uri != null) onFile(uri) }
    val choose: () -> Unit = { pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
    Heading("Take a photo of the buttons")
    PHOTO_TIPS.forEach { Text("• $it") }
    if (!allowed) {
        Text("Panel needs the camera to take the photo. The photo stays on this phone, except the one copy sent to read the buttons.")
        Button(onClick = { ask.launch(Manifest.permission.CAMERA) }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text("Allow the camera") }
    } else {
        val controller = remember { LifecycleCameraController(ctx).apply { setEnabledUseCases(LifecycleCameraController.IMAGE_CAPTURE) } }
        LaunchedEffect(owner) { controller.bindToLifecycle(owner) }
        AndroidView(
            factory = { c -> PreviewView(c).apply { this.controller = controller; contentDescription = "Camera view" } },
            modifier = Modifier.fillMaxWidth().aspectRatio(3f / 4f),
        )
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
        Button(
            onClick = {
                busy = true
                val file = File(ctx.cacheDir, "teach.jpg")
                controller.takePicture(
                    ImageCapture.OutputFileOptions.Builder(file).build(),
                    ContextCompat.getMainExecutor(ctx),
                    object : ImageCapture.OnImageSavedCallback {
                        override fun onImageSaved(r: ImageCapture.OutputFileResults) {
                            busy = false
                            onPhoto(file.readBytes())
                        }
                        override fun onError(e: ImageCaptureException) {
                            busy = false
                        }
                    },
                )
            },
            enabled = !busy,
            modifier = Modifier.weight(1f).heightIn(min = 64.dp).testTag("shutter"),
        ) { Text(if (busy) "Taking the photo…" else "Take photo") }
        OutlinedButton(onClick = choose, modifier = Modifier.weight(1f).heightIn(min = 64.dp).testTag("choose")) { Text("Choose photo") }
        }
    }
    if (!allowed) OutlinedButton(onClick = choose, modifier = Modifier.fillMaxWidth().heightIn(min = 64.dp).testTag("choose")) { Text("Choose photo") }
}

private suspend fun readUri(ctx: android.content.Context, uri: Uri): ByteArray? =
    withContext(Dispatchers.IO) { runCatching { ctx.contentResolver.openInputStream(uri)?.use { it.readBytes() } }.getOrNull() }

/** Cloud once → this device from now on. */
@Composable
private fun FoundFlow() {
    val c = panelColors
    Column(
        Modifier.fillMaxWidth().background(c.sunken, androidx.compose.foundation.shape.RoundedCornerShape(Tokens.Radius.control)).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            androidx.compose.material3.Icon(androidx.compose.ui.res.painterResource(com.heartlinmachado.panel.R.drawable.ic_cloud), contentDescription = null)
            Text("Read once in the cloud", style = MaterialTheme.typography.labelMedium)
        }
        Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            androidx.compose.material3.Icon(androidx.compose.ui.res.painterResource(com.heartlinmachado.panel.R.drawable.ic_phone), contentDescription = null)
            Text("Answers now run on this device, even offline", style = MaterialTheme.typography.labelMedium)
        }
    }
}
