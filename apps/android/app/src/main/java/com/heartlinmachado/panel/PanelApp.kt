package com.heartlinmachado.panel

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import com.google.firebase.Firebase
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
        }
    }

    /**
     * Recipes in the background (3 parts, each saved as it lands, so Ask uses them at once). On
     * failure the panel stays saved without them and they are tried again on the next open.
     */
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
        Firebase.appCheck.installAppCheckProviderFactory(DebugAppCheckProviderFactory.getInstance())
        ai = PanelAi()
        // Panels saved without recipes (failed, or the app closed while writing): finish them now.
        scope.launch {
            val unfinished = db.panels().allOnce().filter { it.recipes != "ready" }
            for (p in unfinished) writeRecipesFor(p.id)
        }
    }

    fun online(): Boolean {
        val cm = getSystemService(ConnectivityManager::class.java) ?: return false
        val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    }

    /** "Only answer on this device" (off by default), kept on this device. */
    var deviceOnly: Boolean
        get() = getSharedPreferences("panel", Context.MODE_PRIVATE).getBoolean("deviceOnly", false)
        set(v) = getSharedPreferences("panel", Context.MODE_PRIVATE).edit().putBoolean("deviceOnly", v).apply()
}
