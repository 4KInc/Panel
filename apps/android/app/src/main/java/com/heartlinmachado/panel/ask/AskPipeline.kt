package com.heartlinmachado.panel.ask

import com.heartlinmachado.panel.ai.AskCall
import com.heartlinmachado.panel.ai.RanOn
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonObject

/**
 * Ask routing, the same as the web app (apps/web/src/ask/pipeline.ts):
 *   on-device AI ready        → on the device (works offline; the kill switch doesn't apply)
 *   an on-device call stalls  → thrown away; online and the kill switch on: the same goal in the
 *                               cloud, labelled "Answered online"; otherwise one more on-device try
 *   still loading             → wait up to 3 s for it ("Getting ready…"), then as below
 *   not ready (loading, none) → straight to the cloud, labelled, unless "Only answer on this device"
 *   not ready and offline     → a calm note, no guess
 * Limits: 10 s per on-device call (25 s per attempt); 20 s per cloud call (45 s per attempt).
 * The label comes from what each call reports (inferenceSource), never from the requested mode.
 */
const val ASK_CALL_TIMEOUT_MS = 10_000L
const val ASK_TOTAL_TIMEOUT_MS = 25_000L
const val ASK_CLOUD_CALL_TIMEOUT_MS = 20_000L
const val ASK_CLOUD_TOTAL_TIMEOUT_MS = 45_000L
/** On-device AI that is loading (not missing) gets this long to become ready before going online. */
const val DEVICE_READY_WAIT_MS = 3_000L

/** The model-call function panel-core's answerGoal takes. */
typealias AskJson = suspend (system: String, prompt: String, schema: JsonObject) -> String

data class CallRecord(val ranOn: RanOn, val ms: Long, val timedOut: Boolean = false)

enum class AskPath { DEVICE, CLOUD, CLOUD_AFTER_TIMEOUT, DEVICE_RETRY }

enum class AskProblemKind { NEEDS_AI, PAUSED, FAILED, SLOW, DEVICE_ONLY, WARMING, CLOUD_REFUSED }

/** The cloud said no (App Check, permission): not the person's question, and not on-device AI. */
fun cloudRefused(e: Throwable?): Boolean {
    var t = e
    while (t != null) {
        val m = "${t.javaClass.simpleName} ${t.message}"
        if (Regex("app.?check|\\b401\\b|\\b403\\b|unauthenticated|permission.?denied|forbidden", RegexOption.IGNORE_CASE).containsMatchIn(m)) return true
        t = t.cause
    }
    return false
}

class AskProblem(val kind: AskProblemKind, cause: Throwable? = null) : Exception(kind.name, cause)

val ASK_PROBLEM_COPY: Map<AskProblemKind, String> =
    mapOf(
        AskProblemKind.NEEDS_AI to
            "Panel needs on-device AI or an internet connection to answer. Your saved panel is safe.",
        AskProblemKind.PAUSED to
            "Answering online is paused right now. Your saved panel is safe. Set up on-device AI to keep asking.",
        AskProblemKind.FAILED to
            "I couldn't work that out just now. Your saved panel is safe. Please try again.",
        AskProblemKind.SLOW to "That took too long. Try again. Your saved panel is safe.",
        AskProblemKind.CLOUD_REFUSED to
            "Cloud features unavailable right now. Your saved panel is safe, and questions are answered on this phone once on-device AI is ready. Try again in a moment.",
        AskProblemKind.DEVICE_ONLY to
            "On-device AI isn't ready, and Panel is set to answer only on this device. Your saved panel is safe. Turn that setting off to answer online.",
        AskProblemKind.WARMING to
            "On-device AI is still loading, and Panel is set to answer only on this device. Ask again when it says Ready on this device. Your saved panel is safe.",
    )

interface AskEnv {
    /** PREFER_ON_DEVICE. */
    val call: AskCall
    /** ONLY_IN_CLOUD: the goal and the saved map as text, never the photo. */
    val cloudCall: AskCall?
    fun deviceOnly(): Boolean
    fun deviceReady(): Boolean
    fun deviceLoading(): Boolean
    fun online(): Boolean
    suspend fun cloudEnabled(): Boolean
}

data class AskLimits(
    val callMs: Long = ASK_CALL_TIMEOUT_MS,
    val totalMs: Long = ASK_TOTAL_TIMEOUT_MS,
    val cloudCallMs: Long = ASK_CLOUD_CALL_TIMEOUT_MS,
    val cloudTotalMs: Long = ASK_CLOUD_TOTAL_TIMEOUT_MS,
    val readyWaitMs: Long = DEVICE_READY_WAIT_MS,
    /** true when Ask starts waiting for on-device AI ("Getting ready…"), false after. */
    val onWaiting: (Boolean) -> Unit = {},
    val now: () -> Long = { System.nanoTime() / 1_000_000 },
)

data class AskResult<A>(
    val answer: A,
    val records: List<CallRecord>,
    /** CLOUD if any call really ran in the cloud; DEVICE if calls ran on the device; null if none. */
    val ranOn: RanOn?,
    val path: AskPath,
    /** Includes time spent on a call that stalled before the fallback answered. */
    val latencyMs: Long,
)

private class AskTimeout : Exception("ask timed out")

/** Where the answer was worked out, from the calls' own reports only. */
fun ranOnOf(records: List<CallRecord>): RanOn? {
    val real = records.filter { !it.timedOut }
    return when {
        real.any { it.ranOn == RanOn.CLOUD } -> RanOn.CLOUD
        real.any { it.ranOn == RanOn.DEVICE } -> RanOn.DEVICE
        else -> null
    }
}

suspend fun <A> askPanel(
    env: AskEnv,
    limits: AskLimits = AskLimits(),
    answer: suspend (AskJson) -> A,
): AskResult<A> {
    val now = limits.now
    var device = env.deviceReady()
    // Loading (checking, downloading, warming), not missing: a short wait usually lands on the device.
    if (!device && env.deviceLoading()) {
        val until = now() + limits.readyWaitMs
        limits.onWaiting(true)
        while (!device && now() < until) {
            kotlinx.coroutines.delay(100)
            device = env.deviceReady()
        }
        limits.onWaiting(false)
    }
    val deviceOnly = env.deviceOnly()
    if (!device && deviceOnly)
        throw AskProblem(if (env.deviceLoading()) AskProblemKind.WARMING else AskProblemKind.DEVICE_ONLY)
    if (!device) {
        if (!env.online()) throw AskProblem(AskProblemKind.NEEDS_AI)
        if (!env.cloudEnabled()) throw AskProblem(AskProblemKind.PAUSED)
    }
    val records = mutableListOf<CallRecord>()

    suspend fun attempt(call: AskCall, cloud: Boolean): A {
        val callMs = if (cloud) limits.cloudCallMs else limits.callMs
        val deadline = now() + if (cloud) limits.cloudTotalMs else limits.totalMs
        var timedOut = false
        val once: AskJson = { system, prompt, schema ->
            val left = minOf(callMs, deadline - now())
            if (left <= 0) {
                timedOut = true
                throw AskTimeout()
            }
            val started = now()
            try {
                val r = withTimeout(left) { call.call(system, prompt, schema) }
                records.add(CallRecord(r.ranOn, r.ms))
                r.text
            } catch (e: TimeoutCancellationException) {
                timedOut = true
                // Where the stalled call would have run is unknown; it never counts toward the label.
                records.add(CallRecord(if (cloud) RanOn.CLOUD else RanOn.DEVICE, now() - started, timedOut = true))
                throw AskTimeout()
            }
        }
        val a =
            try {
                answer(once)
            } catch (e: Throwable) {
                if (timedOut) throw AskTimeout()
                throw e
            }
        if (timedOut) throw AskTimeout()
        return a
    }

    var path = if (device) AskPath.DEVICE else AskPath.CLOUD
    val a: A =
        try {
            try {
                if (device) attempt(env.call, cloud = false)
                else attempt(env.cloudCall ?: env.call, cloud = true)
            } catch (e: AskTimeout) {
                val cloud =
                    device && !deviceOnly && env.cloudCall != null && env.online() &&
                        runCatching { env.cloudEnabled() }.getOrDefault(false)
                if (cloud) {
                    path = AskPath.CLOUD_AFTER_TIMEOUT
                    attempt(env.cloudCall!!, cloud = true)
                } else {
                    path = AskPath.DEVICE_RETRY
                    attempt(env.call, cloud = !device)
                }
            }
        } catch (e: AskProblem) {
            throw e
        } catch (e: AskTimeout) {
            throw AskProblem(AskProblemKind.SLOW, e)
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) {
            throw AskProblem(
                when {
                    !device && !env.online() -> AskProblemKind.NEEDS_AI
                    cloudRefused(e) -> AskProblemKind.CLOUD_REFUSED
                    else -> AskProblemKind.FAILED
                },
                e,
            )
        }
    return AskResult(a, records.toList(), ranOnOf(records), path, records.sumOf { it.ms })
}
