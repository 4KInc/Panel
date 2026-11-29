package com.heartlinmachado.panel

import com.heartlinmachado.panel.data.importPanel
import com.heartlinmachado.panel.data.parsePanelExport
import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import com.google.firebase.Firebase
import com.google.firebase.app
import com.google.firebase.appcheck.appCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory
import com.google.firebase.initialize
import com.heartlinmachado.panel.ai.PanelAi
import com.heartlinmachado.panel.ai.RemoteSettings
import com.heartlinmachado.panel.data.PanelDb
import com.heartlinmachado.panel.data.PanelEntity
import com.heartlinmachado.panel.ai.TAG
import com.heartlinmachado.panel.core.parsePanelMap
import com.heartlinmachado.panel.core.toJsonString
import com.heartlinmachado.panel.teach.TeachServices
import com.heartlinmachado.panel.teach.learnRecipes
import kotlinx.coroutines.CancellationException
import com.heartlinmachado.panel.teach.learnSemantics
import com.heartlinmachado.panel.core.needsSemantics
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.jsonPrimitive

/**
 * Firebase + App Check, and the app's single instances. The demo build is sideloaded, so Play
 * Integrity can't verify it: it uses the App Check debug provider, whose token is registered in the
 * console (docs/ANDROID.md). Panel never logs or stores that token itself.
 */
private val FIRST_FOUR = setOf(
    "1-microwave-simulated.panel.json", "2-microwave.panel.json", "3-fridge.panel.json", "4-dishwasher.panel.json",
)

class PanelApp : Application() {
    lateinit var ai: PanelAi
        private set
    val remote by lazy { RemoteSettings() }
    val db by lazy { PanelDb.get(this) }

    /** Work that outlives a screen: recipes written in the background after Teach. */
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val saving = Mutex()

    val teach: TeachServices by lazy {
        object : TeachServices {
            override suspend fun cloudEnabled() = remote.cloudEnabled()
            override fun online() = this@PanelApp.online()
            override suspend fun mapPhoto(jpeg: ByteArray, prompt: String, schema: kotlinx.serialization.json.JsonObject) =
                ai.mapPhoto(jpeg, prompt, schema)
            override val recipesCall = ai.recipesCall
            override suspend fun pickUpright(a: ByteArray, b: ByteArray, prompt: String, schema: kotlinx.serialization.json.JsonObject) =
                ai.pickUpright(a, b, prompt, schema)
        }
    }

    /**
     * Recipes in the background (3 parts, each saved as it lands, so Ask uses them at once). On
     * failure the panel stays saved without them and they are tried again on the next open.
     */
    /** Fetch [lang]'s on-device translator in the background (a Scan saved in that language). */
    fun prepareLanguage(lang: String) {
        scope.launch {
            val tr = com.heartlinmachado.panel.ui.MlKitTranslator
            if (tr.status(lang) == com.heartlinmachado.panel.ui.TrStatus.DOWNLOADABLE) tr.download(lang)
        }
    }

    fun writeRecipesFor(id: String) {
        scope.launch {
            val dao = db.panels()
            val p = dao.get(id) ?: return@launch
            val tasks = runCatching { (Json.parseToJsonElement(p.tasksJson) as JsonArray).map { it.jsonPrimitive.content } }.getOrDefault(emptyList())
            val t = System.nanoTime()
            val update: suspend (PanelEntity.() -> PanelEntity) -> Unit = { f ->
                saving.withLock { dao.get(id)?.let { dao.put(it.f()) } }
            }
            update { copy(recipes = "writing") }
            try {
                val map = learnRecipes(teach, parsePanelMap(p.mapJson), tasks) { part ->
                    update { copy(mapJson = part.toJsonString(), updatedAt = System.currentTimeMillis()) }
                }
                update { copy(mapJson = map.toJsonString(), recipes = "ready", updatedAt = System.currentTimeMillis()) }
                Log.i(TAG, "RECIPES id=$id ready n=${map.recipes.size} ms=${(System.nanoTime() - t) / 1_000_000}")
            } catch (e: Throwable) {
                update { copy(recipes = "failed", updatedAt = System.currentTimeMillis()) }
                Log.w(TAG, "RECIPES id=$id failed ms=${(System.nanoTime() - t) / 1_000_000} ${e.javaClass.simpleName}: ${e.message?.take(160)}")
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        Firebase.initialize(this)
        // Judge build: use the one debug token registered for the judging window (not a new random
        // one per install), so every judge's phone passes App Check. Never logged by Panel.
        if (BuildConfig.JUDGE_APPCHECK_TOKEN.isNotEmpty()) useDebugToken(BuildConfig.JUDGE_APPCHECK_TOKEN)
        Firebase.appCheck.installAppCheckProviderFactory(DebugAppCheckProviderFactory.getInstance())
        ai = PanelAi()
        // Panels saved without recipes (failed, or the app closed while writing): finish them now.
        scope.launch {
            if (BuildConfig.SEED_PANELS) seedDemoPanels()
            val all = db.panels().allOnce()
            val unfinished = all.filter { it.recipes != "ready" }
            for (p in unfinished) writeRecipesFor(p.id)
            // Semantics are never learned on app start: a Scan learns them once, and an old map
            // without them learns them the first time it is opened ([learnWords]).
        }
    }

    /** The bundled samples' names: they ship with their semantics and are never learned again. */
    val sampleNames: Set<String> by lazy {
        assets.list("panels").orEmpty().filter { it.endsWith(".panel.json") }.mapNotNull { f ->
            runCatching { parsePanelExport(assets.open("panels/$f").use { it.readBytes().decodeToString() }).name }.getOrNull()
        }.toSet()
    }

    /**
     * Learn one saved map's words (text only, never the photo) and save them on this phone: once on
     * the first open of a map without them, or when the person picks "Re-learn this appliance".
     * True when they were saved; throws when the calls failed (the map is kept as it is).
     */
    suspend fun learnWords(id: String, force: Boolean): Boolean {
        val p = db.panels().get(id) ?: return false
        val old = parsePanelMap(p.mapJson)
        val map = learnSemantics(teach, old, force = force)
        if (map === old) return false
        saving.withLock {
            db.panels().get(id)?.let { db.panels().put(it.copy(mapJson = map.toJsonString(), updatedAt = System.currentTimeMillis())) }
        }
        Log.i(TAG, "SEMANTICS id=$id written")
        return true
    }

    /**
     * The App Check debug provider reads its secret from this SharedPreferences entry (firebase-
     * appcheck-debug 20.1.0, StorageHelper); written before the provider is installed. Unlike the
     * string-resource route, this also works in a non-debuggable (release) build.
     */
    private fun useDebugToken(token: String) {
        val key = Firebase.app.persistenceKey
        getSharedPreferences("com.google.firebase.appcheck.debug.store.$key", Context.MODE_PRIVATE)
            .edit().putString("com.google.firebase.appcheck.debug.DEBUG_SECRET", token).commit()
    }

    /**
     * Judge build: the demo panels (assets/panels), so Ask works with no import. Each bundled file is
     * imported once; a newer APK adds only the files it hasn't seeded before (newest on top).
     */
    private suspend fun seedDemoPanels() {
        val prefs = getSharedPreferences("panel", Context.MODE_PRIVATE)
        val files = assets.list("panels").orEmpty().filter { it.endsWith(".panel.json") }.sortedDescending()
        val first = !prefs.getBoolean("seeded", false)
        // Phones seeded before files were tracked had the first four.
        val done = prefs.getStringSet("seededFiles", null)?.toSet()
            ?: if (first) emptySet() else FIRST_FOUR
        if (!first && !prefs.getBoolean("renamed3", false)) {
            // Round 3: the bundled panel's shorter name, on phones seeded before it (once; order kept).
            db.panels().allOnce().filter { it.name == "Microwave (simulated Chinese labels)" }
                .forEach { db.panels().put(it.copy(name = "Microwave (Chinese labels)")) }
            prefs.edit().putBoolean("renamed3", true).apply()
        }
        val todo = files.filter { it !in done }
        val now = System.currentTimeMillis()
        // Newest first on Home: import in reverse so the first file ends up on top.
        todo.forEachIndexed { i, f ->
            runCatching {
                val e = parsePanelExport(assets.open("panels/$f").use { it.readBytes().decodeToString() })
                importPanel(db.panels(), java.io.File(filesDir, "photos"), e, now + i)
            }.onFailure { Log.w(TAG, "SEED $f failed: ${it.javaClass.simpleName}") }
        }
        prefs.edit().putBoolean("seeded", true).putBoolean("renamed3", true)
            .putStringSet("seededFiles", done + todo).apply()
        // Samples get their bundled map back whenever it changes (an earlier build re-learned them on
        // start, or their frozen semantics were re-made). Matched by name; nothing else changes.
        val frozen = prefs.getStringSet("frozenMaps", null)?.toSet() ?: emptySet()
        val stamps = HashSet<String>()
        for (f in files) runCatching {
            val e = parsePanelExport(assets.open("panels/$f").use { it.readBytes().decodeToString() })
            val stamp = "$f:${e.map.toString().hashCode()}"
            stamps.add(stamp)
            if (!first && stamp !in frozen) {
                for (x in db.panels().allOnce().filter { it.name == e.name })
                    db.panels().put(x.copy(mapJson = e.map.toString(), recipes = e.recipes, correctionsJson = e.corrections?.toString()))
            }
        }.onFailure { Log.w(TAG, "FROZEN $f failed: ${it.javaClass.simpleName}") }
        prefs.edit().putStringSet("frozenMaps", stamps).apply()
        // Each install or update of the judge APK starts the demo clean: no "Last time" on Home.
        val stamp = runCatching { packageManager.getPackageInfo(packageName, 0).lastUpdateTime }.getOrDefault(0L)
        if (prefs.getLong("lastTimeCleared", 0L) != stamp) {
            for (x in db.panels().allOnce()) if (x.lastGoal != null) db.panels().put(x.copy(lastGoal = null))
            prefs.edit().putLong("lastTimeCleared", stamp).apply()
        }
    }

    fun online(): Boolean {
        val cm = getSystemService(ConnectivityManager::class.java) ?: return false
        val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    }

    /** The answer language per appliance, kept on this device. */
    val answerLangs by lazy { com.heartlinmachado.panel.data.AnswerLangs(com.heartlinmachado.panel.data.SharedPrefs(getSharedPreferences("panel", Context.MODE_PRIVATE))) }

    /** "Only answer on this device" (off by default), kept on this device. */
    var deviceOnly: Boolean
        get() = getSharedPreferences("panel", Context.MODE_PRIVATE).getBoolean("deviceOnly", false)
        set(v) = getSharedPreferences("panel", Context.MODE_PRIVATE).edit().putBoolean("deviceOnly", v).apply()
}
