package com.heartlinmachado.panel.ask

import android.util.Log
import com.heartlinmachado.panel.PanelApp
import com.heartlinmachado.panel.ai.DeviceState
import com.heartlinmachado.panel.ai.TAG
import com.heartlinmachado.panel.core.Answer
import com.heartlinmachado.panel.core.PanelMap
import com.heartlinmachado.panel.core.answerGoal
import com.heartlinmachado.panel.core.chooseAnswer
import com.heartlinmachado.panel.core.parseRuleToggles
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** What the Ask screen shows. */
sealed interface AskUi {
    data object Idle : AskUi
    data object Working : AskUi
    /** Waiting up to 3 s for on-device AI that is still loading. */
    data object Waiting : AskUi
    /** [shown] is the person's own words for it (a chip's plain words); [goal] is what was asked. */
    data class Done(val goal: String, val result: AskResult<Answer>, val shown: String = goal) : AskUi
    data class Problem(val kind: AskProblemKind) : AskUi
}

/**
 * One Ask, the same for a tap and for the adb measurement hook: answerGoal over [askPanel]
 * (routing, limits, fallback), with the Remote Config rule toggles. Every Ask is logged under PANEL.
 */
class AskController(private val app: PanelApp) {
    private val _ui = MutableStateFlow<AskUi>(AskUi.Idle)
    val ui: StateFlow<AskUi> = _ui
    private var count = 0

    /** Debug hook only (adb --ez cloud true): answer this Ask in the cloud, as if nano weren't ready. */
    @Volatile var forceCloud = false

    private fun logged(tag: String, c: com.heartlinmachado.panel.ai.AskCall) =
        com.heartlinmachado.panel.ai.AskCall { s, p, schema ->
            c.call(s, p, schema).also {
                if (com.heartlinmachado.panel.BuildConfig.DEV_HOOKS)
                    Log.d(TAG, "CALL $tag ranOn=${it.ranOn} ms=${it.ms} prompt=${p.lines().firstOrNull { l -> l.startsWith("Goal") || l.startsWith("Part") } ?: p.take(60)} reply=${it.text.replace('\n', ' ').take(300)}")
            }
        }

    private val env =
        object : AskEnv {
            override val call = logged("device", app.ai.deviceCall)
            override val cloudCall = logged("cloud", app.ai.cloudCall)
            override fun deviceOnly() = app.deviceOnly
            override fun deviceReady() = !forceCloud && app.ai.state.value == DeviceState.READY
            override fun deviceLoading() =
                app.ai.state.value in setOf(DeviceState.CHECKING, DeviceState.DOWNLOADING, DeviceState.WARMING)
            override fun online() = app.online()
            override suspend fun cloudEnabled() = app.remote.cloudEnabled()
        }

    suspend fun ask(map: PanelMap, goal: String, shown: String = goal, limits: AskLimits = AskLimits()) {
        val g = goal.trim()
        if (g.isEmpty()) return
        _ui.value = AskUi.Working
        val n = ++count
        val state = app.ai.state.value
        val t = System.nanoTime()
        try {
            // Offline on the device: the rules as shipped (Remote Config is cached or default).
            val toggles = runCatching { parseRuleToggles(app.remote.codeChecks()) }.getOrNull()
            val r =
                askPanel(env, limits.copy(onWaiting = { w -> _ui.value = if (w) AskUi.Waiting else AskUi.Working })) { json ->
                    if (toggles != null) answerGoal(map, g, json, toggles) else answerGoal(map, g, json)
                }
            Log.i(
                TAG,
                "ASK n=$n goal=\"$g\" state=$state path=${r.path} ranOn=${r.ranOn} calls=${r.records.size} " +
                    "modelMs=${r.latencyMs} totalMs=${(System.nanoTime() - t) / 1_000_000} mode=${r.answer.mode} " +
                    "steps=${r.answer.words.joinToString(" | ")}",
            )
            // Debuggable builds only (never the released judge APK): the answer trace, to compare with web.
            if (app.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE != 0) {
                val a = r.answer
                fun st(s: List<com.heartlinmachado.panel.core.Step>) = s.joinToString(" ; ") { "${it.controlId}/${it.action}/${it.until ?: ""}" }
                Log.i(TAG, "TRACE n=$n mode=${a.mode} recipe=${a.recipeId} fill=${a.fill} raw=[${st(a.rawSteps)}] steps=[${st(a.steps)}] questions=${a.questions?.map { it.text }}")
            }
            _ui.value = AskUi.Done(g, r, shown.trim().ifEmpty { g })
        } catch (c: kotlinx.coroutines.CancellationException) {
            // Left the screen mid-Ask: never leave "Working it out…" behind.
            _ui.value = AskUi.Idle
            throw c
        } catch (p: AskProblem) {
            Log.i(TAG, "ASK n=$n goal=\"$g\" state=$state problem=${p.kind} totalMs=${(System.nanoTime() - t) / 1_000_000} cause=${p.cause?.javaClass?.simpleName}: ${p.cause?.message?.take(160)}")
            _ui.value = AskUi.Problem(p.kind)
        }
    }

    /** A tap on a question's choice (a dial position) fills that step in, without asking again. */
    fun choose(map: PanelMap, index: Int, choice: String) {
        val cur = _ui.value as? AskUi.Done ?: return
        _ui.value = cur.copy(result = cur.result.copy(answer = chooseAnswer(map, cur.result.answer, index, choice)))
    }

    fun clear() {
        _ui.value = AskUi.Idle
    }
}
