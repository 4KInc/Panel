package com.heartlinmachado.nanocheck

import android.app.Activity
import android.content.Intent
import android.graphics.Typeface
import android.os.Bundle
import android.os.SystemClock
import android.util.Log
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import com.google.mlkit.genai.common.DownloadStatus
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.common.GenAiException
import com.google.mlkit.genai.common.StreamingCallback
import com.google.mlkit.genai.prompt.Generation
import com.google.mlkit.genai.prompt.GenerativeModel
import com.google.mlkit.genai.prompt.TextPart
import com.google.mlkit.genai.prompt.generateContentRequest
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Throwaway Gemini Nano check (ML Kit GenAI Prompt API). One screen, three buttons.
 * Every result line is also logged under the tag NANOCHECK.
 * adb: am start -n com.heartlinmachado.nanocheck/.MainActivity --es run check|download|test
 */
class MainActivity : Activity() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private lateinit var model: GenerativeModel
    private lateinit var out: TextView
    private lateinit var checkBtn: Button
    private lateinit var downloadBtn: Button
    private lateinit var testBtn: Button
    private var status: Int? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Inference is blocked for background apps; keep this one visible while it runs.
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        model = Generation.getClient()
        val pad = (16 * resources.displayMetrics.density).toInt()
        fun button(label: String, onClick: () -> Unit) = Button(this).apply {
            text = label
            textSize = 22f
            setOnClickListener { onClick() }
        }
        checkBtn = button("Check status") { scope.launch { check() } }
        downloadBtn = button("Download") { scope.launch { download() } }
        testBtn = button("Test prompt") { scope.launch { test() } }
        out = TextView(this).apply {
            textSize = 18f
            typeface = Typeface.MONOSPACE
            setTextIsSelectable(true)
        }
        val column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad)
            addView(TextView(context).apply { text = "Gemini Nano check"; textSize = 28f })
            addView(checkBtn)
            addView(downloadBtn)
            addView(testBtn)
            addView(out)
        }
        setContentView(ScrollView(this).apply { addView(column) })
        refreshButtons()
        handle(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
    }

    override fun onDestroy() {
        scope.cancel()
        model.close()
        super.onDestroy()
    }

    private fun handle(intent: Intent?) {
        when (intent?.getStringExtra("run")) {
            "check" -> scope.launch { check() }
            "download" -> scope.launch { check(); if (status == FeatureStatus.DOWNLOADABLE) download() }
            "test" -> scope.launch { check(); if (status == FeatureStatus.AVAILABLE) test() }
        }
    }

    private fun log(line: String) {
        Log.i(TAG, line)
        out.append(line + "\n")
    }

    private fun logError(what: String, e: Throwable) {
        val g = e as? GenAiException ?: e.cause as? GenAiException
        val codes = if (g != null) {
            " errorCode=${g.errorCode} aiCoreErrorType=${g.aiCoreErrorType} aiCoreErrorCode=${g.aiCoreErrorCode}"
        } else ""
        log("$what FAILED: ${e.javaClass.name}: ${e.message}$codes")
    }

    private fun refreshButtons() {
        downloadBtn.isEnabled = status == FeatureStatus.DOWNLOADABLE
        testBtn.isEnabled = status == FeatureStatus.AVAILABLE
    }

    private suspend fun check() {
        try {
            val s = model.checkStatus()
            status = s
            log("STATUS ${statusName(s)} ($s)")
            if (s == FeatureStatus.AVAILABLE) {
                runCatching { log("baseModel=${model.getBaseModelName()} tokenLimit=${model.getTokenLimit()}") }
                    .onFailure { logError("model info", it) }
            }
        } catch (e: Throwable) {
            status = null
            logError("STATUS", e)
        }
        refreshButtons()
    }

    private suspend fun download() {
        downloadBtn.isEnabled = false
        var total = 0L
        try {
            model.download().collect { d ->
                when (d) {
                    is DownloadStatus.DownloadStarted -> {
                        total = d.bytesToDownload
                        log("DOWNLOAD started bytes=$total")
                    }
                    is DownloadStatus.DownloadProgress -> {
                        val pct = if (total > 0) " (${d.totalBytesDownloaded * 100 / total}%)" else ""
                        out.append("DOWNLOAD ${d.totalBytesDownloaded}$pct\n")
                        Log.i(TAG, "DOWNLOAD progress ${d.totalBytesDownloaded}/$total")
                    }
                    is DownloadStatus.DownloadCompleted -> log("DOWNLOAD completed")
                    is DownloadStatus.DownloadFailed -> logError("DOWNLOAD", d.e)
                }
            }
        } catch (e: Throwable) {
            logError("DOWNLOAD", e)
        }
        check()
    }

    private suspend fun test() {
        testBtn.isEnabled = false
        // 1. The microwave prompt, streamed so the first text can be timed.
        try {
            val request = generateContentRequest(TextPart(MICROWAVE)) { temperature = 0f }
            val inTokens = runCatching { model.countTokens(request).totalTokens }.getOrNull()
            val start = SystemClock.elapsedRealtime()
            var first = -1L
            val response = model.generateContent(
                request,
                object : StreamingCallback {
                    override fun onNewText(text: String) {
                        if (first < 0) first = SystemClock.elapsedRealtime() - start
                    }
                },
            )
            val totalMs = SystemClock.elapsedRealtime() - start
            val reply = response.candidates.firstOrNull()?.text.orEmpty()
            val outTokens = runCatching {
                model.countTokens(generateContentRequest(TextPart(reply)) {}).totalTokens
            }.getOrNull()
            log("TEST reply:\n$reply")
            log("TEST firstTokenMs=$first totalMs=$totalMs inputTokens=$inTokens outputTokens~=$outTokens finishReason=${response.candidates.firstOrNull()?.finishReason}")
            log("TEST microwave ${if (reply.isNotBlank()) "PASS" else "FAIL (empty reply)"}")
        } catch (e: Throwable) {
            logError("TEST microwave", e)
        }
        // 2. About 3,500 input tokens: the documented limit is under 4,000.
        try {
            val limit = runCatching { model.getTokenLimit() }.getOrNull()
            var body = StringBuilder()
            var tokens = 0
            var n = 0
            while (tokens < 3500 && n < 400) {
                body.append("Line $n: the Start button begins cooking and the Stop button clears the timer. ")
                n++
                if (n % 20 == 0) {
                    tokens = model.countTokens(generateContentRequest(TextPart(body.toString() + LONG_TAIL)) {}).totalTokens
                }
            }
            // Trim back if the last batch overshot 3,600.
            while (tokens > 3600 && n > 0) {
                n -= 5
                body = StringBuilder((0 until n).joinToString("") { "Line $it: the Start button begins cooking and the Stop button clears the timer. " })
                tokens = model.countTokens(generateContentRequest(TextPart(body.toString() + LONG_TAIL)) {}).totalTokens
            }
            val start = SystemClock.elapsedRealtime()
            val r = model.generateContent(generateContentRequest(TextPart(body.toString() + LONG_TAIL)) { temperature = 0f })
            val ms = SystemClock.elapsedRealtime() - start
            val text = r.candidates.firstOrNull()?.text.orEmpty().trim()
            log("LONG inputTokens=$tokens tokenLimit=$limit totalMs=$ms reply='${text.take(80)}'")
            log("LONG 3500-token input ${if (text.isNotEmpty()) "PASS" else "FAIL (empty reply)"}")
        } catch (e: Throwable) {
            logError("LONG 3500-token input", e)
            log("LONG 3500-token input FAIL")
        }
        refreshButtons()
    }

    private fun statusName(s: Int) = when (s) {
        FeatureStatus.UNAVAILABLE -> "UNAVAILABLE"
        FeatureStatus.DOWNLOADABLE -> "DOWNLOADABLE"
        FeatureStatus.DOWNLOADING -> "DOWNLOADING"
        FeatureStatus.AVAILABLE -> "AVAILABLE"
        else -> "UNKNOWN"
    }

    companion object {
        const val TAG = "NANOCHECK"
        const val MICROWAVE =
            "Microwave panel controls: [Time Cook, Power, Start, Stop, +30 Sec]. Goal: heat for 1:30. " +
                "Reply with the button presses only, one per line."
        const val LONG_TAIL = "\nHow many lines are above? Reply with one number only."
    }
}
