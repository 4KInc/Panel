package com.heartlinmachado.panel

import com.heartlinmachado.panel.core.needsSemantics

import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.Surface
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.lifecycle.lifecycleScope
import com.heartlinmachado.panel.ai.TAG
import com.heartlinmachado.panel.ask.AskController
import com.heartlinmachado.panel.core.PanelMap
import com.heartlinmachado.panel.core.namedArrows
import com.heartlinmachado.panel.core.parsePanelMap
import com.heartlinmachado.panel.data.NotAPanelFile
import com.heartlinmachado.panel.data.PanelEntity
import com.heartlinmachado.panel.data.importPanel
import com.heartlinmachado.panel.data.parsePanelExport
import com.heartlinmachado.panel.ui.AskScreen
import com.heartlinmachado.panel.ui.HomeScreen
import com.heartlinmachado.panel.ui.TeachResult
import com.heartlinmachado.panel.ui.TeachScreen
import com.heartlinmachado.panel.teach.learnPanel
import com.heartlinmachado.panel.core.applyCorrections
import com.heartlinmachado.panel.core.keyCorrections
import com.heartlinmachado.panel.core.toJson
import com.heartlinmachado.panel.core.toJsonString
import kotlinx.serialization.json.JsonPrimitive
import com.heartlinmachado.panel.ui.PanelTheme
import com.heartlinmachado.panel.ui.deviceChip
import com.heartlinmachado.panel.ui.fill
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import com.heartlinmachado.panel.data.exportPanelJson
import com.heartlinmachado.panel.data.exportFileName
import com.heartlinmachado.panel.ui.goalFor
import com.heartlinmachado.panel.ui.suggestionChips
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.jsonPrimitive

class MainActivity : ComponentActivity() {
    private val app get() = application as PanelApp
    private val asker by lazy { AskController(app) }
    /** Debug hooks (adb): which panel to open and which goal to ask, for the Pixel measurements. */
    private val hook = MutableStateFlow<Pair<String?, String?>>(null to null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (BuildConfig.DEV_HOOKS) File(getExternalFilesDir(null), "import").mkdirs() // the adb import folder, owned by the app
        handle(intent)
        lifecycleScope.launch { app.ai.refresh(warm = false) }
        setContent {
            PanelTheme {
                Surface(Modifier.fillMaxSize().safeDrawingPadding()) { App() }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
    }

    /**
     * adb shell am start -n com.heartlinmachado.panel/.MainActivity
     *   --ez importFiles true   import every *.panel.json in the app's files/import folder
     *   --es open "<name>"      open the panel whose name contains this
     *   --es ask "<goal>"       ask it (the same path as typing it and tapping Ask)
     *   --ez cloud true         answer that Ask in the cloud, as if nano weren't ready
     * Debug builds only (BuildConfig.DEV_HOOKS); never in a release or judge (-Pjudge) build.
     */
    private fun handle(i: Intent?) {
        if (i == null || !BuildConfig.DEV_HOOKS) return
        if (i.getBooleanExtra("importFiles", false)) lifecycleScope.launch { importFolder() }
        asker.forceCloud = i.getBooleanExtra("cloud", false)
        val open = i.getStringExtra("open")
        val ask = i.getStringExtra("ask")
        if (open != null || ask != null) hook.value = open to ask
    }

    private suspend fun importFolder() {
        val dir = File(getExternalFilesDir(null), "import")
        val files = dir.listFiles { f -> f.name.endsWith(".panel.json") }
        Log.i(TAG, "IMPORT folder files=${files?.size ?: "unreadable"}")
        for (f in files.orEmpty().sortedBy { it.name }) {
            val e = runCatching { parsePanelExport(f.readText()) }.getOrElse {
                Log.w(TAG, "IMPORT skipped ${f.name}: ${it.javaClass.simpleName}: ${it.message?.take(120)}")
                null
            } ?: continue
            val p = importPanel(app.db.panels(), File(filesDir, "photos"), e, System.currentTimeMillis())
            Log.i(TAG, "IMPORT name=\"${p.name}\" file=${f.name}")
        }
    }

    private suspend fun importUri(uri: Uri): String =
        withContext(Dispatchers.IO) {
            try {
                val text = contentResolver.openInputStream(uri)?.use { it.readBytes().decodeToString() } ?: return@withContext getString(R.string.import_cantOpen)
                val p = importPanel(app.db.panels(), File(filesDir, "photos"), parsePanelExport(text), System.currentTimeMillis())
                Log.i(TAG, "IMPORT name=\"${p.name}\" picker")
                getString(R.string.import_done).fill("name" to p.name)
            } catch (e: NotAPanelFile) {
                getString(R.string.import_notOurs)
            } catch (e: Exception) {
                getString(R.string.import_failed)
            }
        }

    private suspend fun exportTo(uri: Uri, p: PanelEntity): String =
        withContext(Dispatchers.IO) {
            try {
                val json = exportPanelJson(p, File(p.photoPath).readBytes())
                contentResolver.openOutputStream(uri)?.use { it.write(json.toByteArray()) } ?: return@withContext getString(R.string.export_failed)
                Log.i(TAG, "EXPORT name=\"${p.name}\"")
                getString(R.string.export_done).fill("name" to p.name)
            } catch (e: Exception) {
                getString(R.string.export_failed)
            }
        }

    @androidx.compose.runtime.Composable
    private fun App() {
        val scope = rememberCoroutineScope()
        val panels by app.db.panels().all().collectAsState(initial = emptyList())
        val device by app.ai.state.collectAsState()
        val ui by asker.ui.collectAsState()
        val hooked by hook.collectAsState()
        var open by remember { mutableStateOf<PanelEntity?>(null) }
        var teaching by remember { mutableStateOf(false) }
        var note by remember { mutableStateOf<String?>(null) }
        var deviceOnly by remember { mutableStateOf(app.deviceOnly) }
        val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
            if (uri != null) scope.launch { note = importUri(uri) }
        }
        // "Save as a file": the person picks where; the file is written there and nowhere else.
        var exporting by remember { mutableStateOf<PanelEntity?>(null) }
        var exportNote by remember { mutableStateOf<String?>(null) }
        val saver = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
            val p = exporting
            exporting = null
            if (uri != null && p != null) scope.launch { exportNote = exportTo(uri, p) }
        }

        // adb hooks: open a panel by name, then ask.
        LaunchedEffect(hooked, panels) {
            val (name, goal) = hooked
            if (name != null) (panels.firstOrNull { it.name.equals(name, ignoreCase = true) } ?: panels.firstOrNull { it.name.contains(name, ignoreCase = true) })?.let { if (open?.id != it.id) open = it }
            val p = latestOf(open, panels)
            if (goal != null && p != null) {
                hook.value = null to null
                // Not in this effect: clearing the hook restarts it, which would cancel the Ask.
                scope.launch { asker.ask(parsePanelMap(p.mapJson), goal) }
            } else if (name != null && open != null && goal == null) hook.value = null to null
        }

        // Home's place in the list, kept while an appliance is open, so Back (the app's link or the
        // system's) returns to the same place with that appliance's card in view.
        val homeScroll = androidx.compose.foundation.rememberScrollState()
        var cameFrom by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf<String?>(null) }
        if (teaching) {
            BackHandler { teaching = false }
            TeachScreen(
                learn = { jpeg, onRetry, onChecking, onAdded, onRotated ->
                    val t = System.nanoTime()
                    learnPanel(app.teach, jpeg, onRetry = onRetry, onChecking = onChecking, onAdded = {
                        Log.i(TAG, "TEACH second look added=$it")
                        onAdded(it)
                    }, onRotated = {
                        Log.i(TAG, "TEACH turned upright")
                        onRotated(it)
                    }).also {
                        Log.i(TAG, "TEACH map controls=${it.controls.size} ms=${(System.nanoTime() - t) / 1_000_000}")
                    }
                },
                onSave = { r -> scope.launch { open = saveTaught(r); teaching = false } },
                onCancel = { teaching = false },
            )
            return
        }
        // The newest saved copy: recipes written in the background after a Scan land in the
        // database, and Ask must use them without leaving and reopening the panel.
        val p = latestOf(open, panels)
        if (p == null) {
            HomeScreen(
                panels = panels,
                device = device,
                note = note,
                onOpen = { open = it; cameFrom = it.id; asker.clear() },
                onImport = { picker.launch(arrayOf("application/json", "application/octet-stream", "*/*")) },
                onTeach = { teaching = true },
                // Debug builds only (never the judge APK): clear "Last time", keep the appliances.
                onResetDemo = if (BuildConfig.DEV_HOOKS) {
                    { scope.launch { for (x in app.db.panels().allOnce()) if (x.lastGoal != null) app.db.panels().put(x.copy(lastGoal = null)) } }
                } else null,
                scroll = homeScroll,
                returnTo = cameFrom,
                onAskAgain = { panel, words ->
                    open = panel
                    cameFrom = panel.id
                    asker.clear()
                    // "Last time" keeps the person's own words; a chip's words ask its own goal.
                    val m = parsePanelMap(panel.mapJson)
                    val tasks = runCatching { (Json.parseToJsonElement(panel.tasksJson) as JsonArray).map { it.jsonPrimitive.content } }.getOrDefault(emptyList())
                    scope.launch { asker.ask(m, goalFor(words, suggestionChips(m, tasks)), words) }
                },
            )
            return
        }
        BackHandler { open = null; asker.clear() }
        // Arrow pairs named after what they set ("Freezer ▲"), as in the answer.
        val saved: PanelMap = remember(p.id, p.updatedAt) { parsePanelMap(p.mapJson) }
        val map: PanelMap = remember(saved) { namedArrows(saved) }
        var spotState by remember(p.id) { mutableStateOf(com.heartlinmachado.panel.ui.SpotState.IDLE) }
        LaunchedEffect(ui) { if (ui !is com.heartlinmachado.panel.ask.AskUi.Done) spotState = com.heartlinmachado.panel.ui.SpotState.IDLE }
        val tasks = remember(p.id) { runCatching { (Json.parseToJsonElement(p.tasksJson) as JsonArray).map { it.jsonPrimitive.content } }.getOrDefault(emptyList()) }
        // The answer language, remembered per appliance on this phone.
        var answerLang by remember(p.id) { mutableStateOf(app.answerLangs.load(p.id)) }
        val photo by produceState<ImageBitmap?>(null, p.photoPath) { value = withContext(Dispatchers.IO) { loadPhoto(p.photoPath) } }
        // Remember the last goal answered, on this phone only, for "Ask again" on Home.
        LaunchedEffect(ui) {
            val done = ui as? com.heartlinmachado.panel.ask.AskUi.Done ?: return@LaunchedEffect
            val latest = app.db.panels().get(p.id) ?: return@LaunchedEffect
            if (latest.lastGoal != done.shown) app.db.panels().put(latest.copy(lastGoal = done.shown))
        }
        // Pre-warm: load nano when a panel opens, so the first Ask doesn't pay for it.
        LaunchedEffect(p.id) { app.ai.refresh(warm = true) }
        // "Saved …" belongs to the appliance just saved, not the next one opened.
        LaunchedEffect(p.id) { exportNote = null }
        // An old map saved without semantics: learned once, the first time it is opened, then kept.
        // Samples ship with theirs and are never learned again.
        LaunchedEffect(p.id) {
            if (p.recipes != "ready" || p.name in app.sampleNames || !needsSemantics(saved)) return@LaunchedEffect
            runCatching { app.learnWords(p.id, force = false) }
                .onFailure { android.util.Log.w(com.heartlinmachado.panel.ai.TAG, "SEMANTICS id=${p.id} not written: ${it.javaClass.simpleName}") }
        }
        AskScreen(
            createdAt = p.createdAt,
            name = p.name,
            map = map,
            tasks = tasks,
            photo = photo,
            deviceChipText = deviceChip(device),
            ui = ui,
            deviceOnly = deviceOnly,
            onDeviceOnly = { deviceOnly = it; app.deviceOnly = it },
            answerLang = answerLang,
            onAnswerLang = { answerLang = it; app.answerLangs.save(p.id, it); app.answerLangs.saveLast(it) },
            onAsk = { g, shown -> exportNote = null; scope.launch { asker.ask(map, g, shown) } },
            onRename = { newName ->
                scope.launch {
                    val latest = app.db.panels().get(p.id) ?: return@launch
                    if (newName.isNotBlank() && newName != latest.name) app.db.panels().put(latest.copy(name = newName))
                }
            },
            onExport = { exporting = p; saver.launch(exportFileName(p.name)) },
            onRelearn = {
                exportNote = getString(R.string.ask_relearning)
                app.scope.launch {
                    val ok = runCatching { app.learnWords(p.id, force = true) }.isSuccess
                    exportNote = getString(if (ok) R.string.ask_relearned else R.string.ask_relearnFailed)
                }
            },
            note = listOfNotNull(p.note, exportNote).joinToString("\n").ifEmpty { null },
            onChoose = { n, c -> asker.choose(map, n, c) },
            onBack = { open = null; asker.clear() },
            spotState = spotState,
            onCheckSpot = { x, y, fn ->
                val goal = (ui as? com.heartlinmachado.panel.ask.AskUi.Done)?.goal
                spotState = com.heartlinmachado.panel.ui.SpotState.LOOKING
                scope.launch {
                    val next = runCatching {
                        val bytes = withContext(Dispatchers.IO) { File(p.photoPath).readBytes() }
                        com.heartlinmachado.panel.teach.learnSpot(app.teach, saved, bytes, x, y, fn)
                    }
                    val added = next.getOrNull()
                    spotState = when {
                        next.isFailure -> com.heartlinmachado.panel.ui.SpotState.OFFLINE
                        added == null -> com.heartlinmachado.panel.ui.SpotState.NONE
                        else -> com.heartlinmachado.panel.ui.SpotState.IDLE
                    }
                    if (added != null) {
                        // A button the person pointed at, saved on this phone; then answered again.
                        val c = added.controls.firstOrNull { n -> saved.controls.none { it == n } } ?: added.controls.last()
                        Log.i(TAG, "SPOT added=${added.controls.size - saved.controls.size} fn=$fn id=${c.id} label=\"${c.label}\" meaning=\"${c.meaning}\" icon=\"${c.icon}\" job=\"${c.function}\"")
                        val latest = app.db.panels().get(p.id)
                        if (latest != null) app.db.panels().put(latest.copy(mapJson = added.toJsonString(), updatedAt = System.currentTimeMillis()))
                        if (goal != null) asker.ask(added, goal, (ui as? com.heartlinmachado.panel.ask.AskUi.Done)?.shown ?: goal)
                    }
                }
            },
            onDelete = {
                val gone = p
                open = null
                asker.clear()
                scope.launch {
                    app.db.panels().delete(gone.id)
                    withContext(Dispatchers.IO) { File(gone.photoPath).delete() }
                }
            },
        )
    }
}

/** Save a taught panel at once (Ask works straight away), then write its recipes in the background. */
private suspend fun MainActivity.saveTaught(r: TeachResult): PanelEntity {
    val app = application as PanelApp
    val id = java.util.UUID.randomUUID().toString()
    val dir = File(filesDir, "photos").apply { mkdirs() }
    val file = File(dir, "$id.jpg")
    withContext(Dispatchers.IO) { file.writeBytes(r.jpeg) }
    val now = System.currentTimeMillis()
    val p = PanelEntity(
        id = id,
        name = r.name,
        mapJson = applyCorrections(r.raw, r.corr).toJsonString(),
        photoPath = file.absolutePath,
        photoType = "image/jpeg",
        tasksJson = JsonArray(r.tasks.map { JsonPrimitive(it) }).toString(),
        recipes = "writing",
        correctionsJson = keyCorrections(r.raw, r.corr).toJson().toString(),
        createdAt = now,
        updatedAt = now,
        note = r.note,
    )
    app.db.panels().put(p)
    // A new Scan starts in the language last chosen, and that language's translator is fetched now,
    // so its chips are in it as soon as the appliance has them.
    val last = app.answerLangs.last()
    if (last != "en") {
        app.answerLangs.save(id, last)
        app.prepareLanguage(last)
    }
    Log.i(TAG, "TEACH saved name=\"${r.name}\" controls=${parsePanelMap(p.mapJson).controls.size}")
    app.writeRecipesFor(id)
    return p
}

/** The saved JPEG, scaled down to at most ~1600 px for the screen. */
fun loadPhoto(path: String): ImageBitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(path, bounds)
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 1600) sample *= 2
    return BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample })?.asImageBitmap()
}

/** The open panel as last saved (its recipes may have been written since it was opened). */
internal fun latestOf(open: PanelEntity?, panels: List<PanelEntity>): PanelEntity? =
    open?.let { o -> panels.firstOrNull { it.id == o.id } ?: o }
