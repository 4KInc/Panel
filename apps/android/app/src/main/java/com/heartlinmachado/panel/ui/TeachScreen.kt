package com.heartlinmachado.panel.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.Alignment
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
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
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.Canvas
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
import com.heartlinmachado.panel.teach.checkJpeg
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
    /** The photo check before a Scan: "dark" | "glare" | "blurry". */
    data class Quality(val issue: String) : Stage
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
    learn: suspend (jpeg: ByteArray, onRetry: () -> Unit, onChecking: () -> Unit, onAdded: (Int) -> Unit, onRotated: (ByteArray) -> Unit) -> PanelMap,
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

    fun scan(prepared: ByteArray) {
        scope.launch {
            stage = Stage.Learning(false)
            try {
                checking = false
                added = 0
                raw = learn(prepared, { stage = Stage.Learning(true) }, { checking = true }, { added = it }) { up ->
                    // A sideways photo turned upright: the upright one is shown and saved.
                    jpeg = up
                    photo = BitmapFactory.decodeByteArray(up, 0, up.size)?.asImageBitmap()
                }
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
    /** A new photo: prepared, checked (too dark, glare, blurry: said before any Scan), then scanned. */
    fun start(bytes: ByteArray) {
        scope.launch {
            stage = Stage.Learning(false)
            try {
                val prepared = withContext(Dispatchers.Default) { prepareJpeg(bytes) }
                jpeg = prepared
                photo = BitmapFactory.decodeByteArray(prepared, 0, prepared.size)?.asImageBitmap()
                val issue = withContext(Dispatchers.Default) { checkJpeg(prepared) }
                if (issue != null) stage = Stage.Quality(issue) else scan(prepared)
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

    Column(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 16.dp, top = 4.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        // The same back link as Ask, in the same place.
        BackLink(onCancel, Modifier.offset(x = (-12).dp))
        when (val s = stage) {
            Stage.Camera -> CameraStage(onPhoto = ::start, onFile = { uri -> scope.launch { readUri(ctx, uri)?.let(::start) } })
            is Stage.Learning -> {
                Heading(str(if (checking) R.string.teach_lookAgain else if (s.retry) R.string.teach_retry else R.string.teach_scanning))
                Text(str(R.string.teach_time), modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                photo?.let {
                    Box {
                        PhotoBoxes(it, emptyList(), str(R.string.teach_photo), modifier = Modifier.drawWithContent { drawContent(); drawRect(Color.Black.copy(alpha = 0.5f)) })
                        Row(
                            Modifier.align(Alignment.BottomStart).padding(12.dp).background(Color.Black.copy(alpha = 0.72f), RoundedCornerShape(Tokens.Radius.control)).padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Icon(painterResource(R.drawable.ic_cloud), contentDescription = null, tint = Color.White)
                            Text(str(R.string.teach_reading), color = Color.White, style = MaterialTheme.typography.labelLarge)
                        }
                    }
                }
            }
            is Stage.Problem -> {
                val (title, body) = PROBLEM_COPY.getValue(s.kind)
                Heading(str(title))
                Text(str(body), modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive })
                if (s.kind == ProblemKind.TIMEOUT || s.kind == ProblemKind.UNCLEAR) PHOTO_TIPS.forEach { Text(str(R.string.tip_bullet, "tip" to str(it))) }
                val j = jpeg
                if (j != null && s.kind != ProblemKind.PAUSED)
                    Button(onClick = { scan(j) }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text(str(R.string.teach_tryAgain)) }
                OutlinedButton(onClick = { stage = Stage.Camera }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text(str(R.string.teach_another)) }
            }
            is Stage.Quality -> {
                Heading(str(R.string.teach_quality_title))
                Text(
                    str(
                        when (s.issue) {
                            "dark" -> R.string.teach_quality_dark
                            "glare" -> R.string.teach_quality_glare
                            else -> R.string.teach_quality_blurry
                        },
                    ),
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive }.testTag("quality"),
                )
                Button(onClick = { stage = Stage.Camera }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text(str(R.string.teach_quality_retake)) }
                val j = jpeg
                if (j != null)
                    OutlinedButton(onClick = { scan(j) }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text(str(R.string.teach_quality_anyway)) }
            }
            Stage.Overview -> {
                val m = map ?: return@Column
                // "Got it: 12 buttons and dials." then "Look right? Tap anything we missed." (also after a second look).
                Text(
                    if (m.controls.size == 1) str(R.string.teach_found_one) else str(R.string.teach_found, "n" to m.controls.size),
                    style = MaterialTheme.typography.displaySmall,
                    modifier = Modifier.semantics { heading() }.testTag("found"),
                )
                if (m.cutOff == true) Text(str(R.string.teach_quality_cutOff), style = MaterialTheme.typography.bodyLarge)
                Heading(str(R.string.check_title))
                // Up to 8 translations, so a foreign panel reads at a glance.
                val means = stringResource(R.string.teach_means)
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
                                    .semantics { contentDescription = means.fill("printed" to printedDiffers(c), "meaning" to (c.meaning ?: c.label)) },
                            )
                    }
                Text(str(R.string.teach_offlineReady), style = MaterialTheme.typography.bodyLarge, color = panelColors.muted)
                Button(
                    onClick = { stage = Stage.Name },
                    modifier = Modifier.fillMaxWidth().heightIn(min = 72.dp).testTag("skip"),
                ) { Text(str(R.string.check_ok), style = MaterialTheme.typography.titleLarge) }
                Text(m.controls.mapIndexed { i, c -> "${i + 1}. ${shownName(c, c.label)}" }.joinToString("\n"))
                photo?.let { p -> PhotoBoxes(p, tidyMarks(m.controls), str(R.string.teach_photoNumbered, "n" to m.controls.size), found = true) }
                OutlinedButton(onClick = { stage = Stage.Add(null) }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text(str(R.string.teach_addMissed)) }
                OutlinedButton(onClick = ::toQuestions, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text(str(R.string.teach_checkButtons)) }
            }
            is Stage.Add -> {
                Heading(str(if (s.spot == null) R.string.add_tap else R.string.add_name))
                val p = photo
                if (p != null)
                    TappablePhoto(p, s.spot) { x, y -> stage = Stage.Add(x to y) }
                if (s.spot != null) {
                    var label by remember { mutableStateOf("") }
                    OutlinedTextField(label, { label = it }, label = { Text(str(R.string.add_label)) }, modifier = Modifier.fillMaxWidth().testTag("addLabel"))
                    Button(
                        onClick = {
                            val b = boxAround(s.spot.first, s.spot.second)
                            val add = jo("function" to label.trim(), "label" to label.trim(), "box" to jo("x" to b.x, "y" to b.y, "w" to b.w, "h" to b.h))
                            corr = corr.copy(add = (corr.add ?: emptyList()) + add)
                            stage = Stage.Overview
                        },
                        enabled = label.isNotBlank(),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                    ) { Text(str(R.string.add_button)) }
                }
                OutlinedButton(onClick = { stage = Stage.Overview }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text(str(R.string.common_back)) }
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
                Text(str(R.string.q_of, "i" to s.i + 1, "n" to questions.size))
                Heading(q.question)
                photo?.let { p -> PhotoBoxes(p, listOf(BoxMark(c.box.x.toFloat(), c.box.y.toFloat(), c.box.w.toFloat(), c.box.h.toFloat(), "?")), str(R.string.q_photo, "name" to c.label)) }
                when (extra) {
                    "hold" -> FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        for (choice in q.choices.orEmpty())
                            OutlinedButton(onClick = { corr = renamed(corr, c.id, holdPatch(choice)); next(s.i) }, modifier = Modifier.heightIn(min = 48.dp)) { Text(choice) }
                        OutlinedButton(onClick = { corr = renamed(corr, c.id, holdPatch(null)); next(s.i) }, modifier = Modifier.heightIn(min = 48.dp)) { Text(str(R.string.q_nothing)) }
                    }
                    "adds" -> FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        for ((label, sec) in listOf(R.string.q_s10 to 10, R.string.q_s30 to 30, R.string.q_m1 to 60, R.string.q_m10 to 600))
                            OutlinedButton(onClick = { corr = renamed(corr, c.id, jo("addsSeconds" to sec)); next(s.i) }, modifier = Modifier.heightIn(min = 48.dp)) { Text(str(label)) }
                        OutlinedButton(onClick = { corr = renamed(corr, c.id, jo("addsSeconds" to null)); next(s.i) }, modifier = Modifier.heightIn(min = 48.dp)) { Text(str(R.string.q_dunno)) }
                    }
                    "options" -> {
                        var text by remember(q.id) { mutableStateOf("") }
                        OutlinedTextField(text, { text = it }, label = { Text(str(R.string.q_commas)) }, modifier = Modifier.fillMaxWidth())
                        Button(onClick = {
                            val opts = text.split(',', '\n').map { it.trim() }.filter { it.isNotEmpty() }
                            if (opts.isNotEmpty()) corr = renamed(corr, c.id, JsonObject(mapOf("options" to JsonArray(opts.map(::JsonPrimitive)))))
                            next(s.i)
                        }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text(str(R.string.common_next)) }
                    }
                    else -> {
                        var renaming by remember(q.id) { mutableStateOf(false) }
                        var label by remember(q.id) { mutableStateOf(c.label) }
                        if (!renaming) {
                            Button(onClick = { corr = renamed(corr, c.id, JsonObject(emptyMap())); next(s.i) }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text(str(R.string.q_yes)) }
                            OutlinedButton(onClick = { renaming = true }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text(str(R.string.q_no)) }
                            OutlinedButton(onClick = { corr = corr.copy(remove = (corr.remove ?: emptyList()) + c.id); next(s.i) }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text(str(R.string.q_notButton)) }
                        } else {
                            OutlinedTextField(label, { label = it }, label = { Text(str(R.string.q_called)) }, modifier = Modifier.fillMaxWidth())
                            Button(onClick = { corr = renamed(corr, c.id, jo("label" to label.trim(), "function" to label.trim())); next(s.i) }, enabled = label.isNotBlank(), modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text(str(R.string.common_save)) }
                        }
                    }
                }
                TextButton(onClick = { stage = Stage.Name }, modifier = Modifier.heightIn(min = 48.dp)) { Text(str(R.string.q_skipRest)) }
            }
            Stage.Name -> {
                val m = map ?: return@Column
                var name by remember { mutableStateOf(m.appliance.replaceFirstChar { it.uppercase() }) }
                var tasks by remember { mutableStateOf("") }
                var note by remember { mutableStateOf("") }
                Heading(str(R.string.name_title))
                OutlinedTextField(name, { name = it }, label = { Text(str(R.string.name_label)) }, modifier = Modifier.fillMaxWidth().testTag("name"))
                OutlinedTextField(note, { note = it }, label = { Text(str(R.string.name_note)) }, modifier = Modifier.fillMaxWidth().testTag("note"))
                OutlinedTextField(tasks, { tasks = it }, label = { Text(str(R.string.name_tasks)) }, modifier = Modifier.fillMaxWidth())
                Button(
                    onClick = {
                        val r = raw ?: return@Button
                        val j = jpeg ?: return@Button
                        onSave(TeachResult(name.trim(), r, corr, j, tasks.split(',', '\n').map { it.trim() }.filter { it.isNotEmpty() }, note.trim().ifEmpty { null }))
                    },
                    enabled = name.isNotBlank(),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                ) { Text(str(R.string.name_save)) }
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
    ) { PhotoBoxes(photo, marks, str(R.string.add_photo)) }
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
    val cameraView = str(R.string.camera_view)
    Heading(str(R.string.camera_title))
    // One short tip; the frame on the camera shows the rest.
    Text(str(R.string.camera_tip), style = MaterialTheme.typography.bodyLarge, modifier = Modifier.testTag("tip"))
    if (!allowed) {
        Text(str(R.string.camera_why))
        Button(onClick = { ask.launch(Manifest.permission.CAMERA) }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text(str(R.string.camera_allow)) }
    } else {
        val controller = remember { LifecycleCameraController(ctx).apply { setEnabledUseCases(LifecycleCameraController.IMAGE_CAPTURE) } }
        LaunchedEffect(owner) { controller.bindToLifecycle(owner) }
        Box(Modifier.fillMaxWidth().aspectRatio(3f / 4f).clip(RoundedCornerShape(Tokens.Radius.photo))) {
            AndroidView(
                factory = { c -> PreviewView(c).apply { this.controller = controller; contentDescription = cameraView } },
                modifier = Modifier.fillMaxSize(),
            )
            FrameGuide(Modifier.matchParentSize())
        }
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
        ) { Text(str(if (busy) R.string.camera_taking else R.string.camera_take)) }
        OutlinedButton(onClick = choose, modifier = Modifier.weight(1f).heightIn(min = 64.dp).testTag("choose")) { Text(str(R.string.camera_choose)) }
        }
    }
    if (!allowed) OutlinedButton(onClick = choose, modifier = Modifier.fillMaxWidth().heightIn(min = 64.dp).testTag("choose")) { Text(str(R.string.camera_choose)) }
}

private suspend fun readUri(ctx: android.content.Context, uri: Uri): ByteArray? =
    withContext(Dispatchers.IO) { runCatching { ctx.contentResolver.openInputStream(uri)?.use { it.readBytes() } }.getOrNull() }

/**
 * A simple frame on the camera: four amber corners around where the buttons should go (decorative;
 * the tip above says it in words).
 */
@Composable
private fun FrameGuide(modifier: Modifier) {
    val c = panelColors
    Canvas(modifier) {
        val inset = size.minDimension * 0.08f
        val l = inset; val t = size.height * 0.2f; val r = size.width - inset; val b = size.height * 0.8f
        val arm = size.minDimension * 0.12f
        val halo = androidx.compose.ui.graphics.drawscope.Stroke(9.dp.toPx(), cap = androidx.compose.ui.graphics.StrokeCap.Round)
        val line = androidx.compose.ui.graphics.drawscope.Stroke(5.dp.toPx(), cap = androidx.compose.ui.graphics.StrokeCap.Round)
        for ((x, y, dx, dy) in listOf(listOf(l, t, 1f, 1f), listOf(r, t, -1f, 1f), listOf(l, b, 1f, -1f), listOf(r, b, -1f, -1f))) {
            val path = androidx.compose.ui.graphics.Path().apply {
                moveTo(x, y + dy * arm); lineTo(x, y); lineTo(x + dx * arm, y)
            }
            drawPath(path, c.halo, style = halo)
            drawPath(path, c.press, style = line)
        }
    }
}
