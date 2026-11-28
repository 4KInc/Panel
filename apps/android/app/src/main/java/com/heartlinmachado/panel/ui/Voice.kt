package com.heartlinmachado.panel.ui

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.speech.ModelDownloadListener
import android.speech.RecognitionListener
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.util.concurrent.Executor

/**
 * Voice input, on the phone only: Android's on-device recognizer, asked to stay offline
 * (`EXTRA_PREFER_OFFLINE`). The mic shows only when the recognizer for the language is installed;
 * when it can be downloaded, a one-tap prompt downloads it. Audio never goes to a server.
 */
enum class VoiceStatus { AVAILABLE, DOWNLOADABLE, UNAVAILABLE }

/** The recognizer, behind a small interface so tests can fake it. */
interface Recognizer {
    /** Whether [lang] can be recognised on the phone now, after a download, or not at all. */
    fun status(lang: String, done: (VoiceStatus) -> Unit)
    /** Download the offline recognizer for [lang]; `done(true)` when it's ready. */
    fun download(lang: String, done: (Boolean) -> Unit)
    /** Listen in [lang]: words so far as they're heard, then the final words ("" if nothing). */
    fun listen(lang: String, onWords: (String) -> Unit, onDone: (String) -> Unit)
    fun stop()
}

/** Recognition language for an answer language ("nl" → "nl-NL"); English by default. */
fun speechTag(lang: String): String = when (lang) {
    "nl" -> "nl-NL"
    "es" -> "es-ES"
    "de" -> "de-DE"
    "fr" -> "fr-FR"
    "zh" -> "zh-CN"
    "ja" -> "ja-JP"
    "hi" -> "hi-IN"
    else -> "en-US"
}

/**
 * The mic's state for the Ask screen: status for the answer language, listening, and the live
 * words. Tap to listen; a pause (the recognizer ends) or a second tap asks with the words heard.
 */
class VoiceInput(private val rec: Recognizer) {
    var status by mutableStateOf(VoiceStatus.UNAVAILABLE)
        private set
    var downloading by mutableStateOf(false)
        private set
    var downloadFailed by mutableStateOf(false)
        private set
    var listening by mutableStateOf(false)
        private set
    /** "Listening" / "Stopped" for screen readers (empty before the first use). */
    var said by mutableStateOf<Said?>(null)
        private set
    private var lang = "en"

    enum class Said { LISTENING, STOPPED }

    fun refresh(lang: String) {
        this.lang = lang
        rec.status(lang) { status = it }
    }

    fun download() {
        downloading = true
        downloadFailed = false
        rec.download(lang) { ok ->
            downloading = false
            downloadFailed = !ok
            if (ok) rec.status(lang) { status = it } else status = VoiceStatus.DOWNLOADABLE
        }
    }

    /** Tap the mic: start listening; tap again to stop (the words heard so far are asked). */
    fun tap(onWords: (String) -> Unit, onAsk: (String) -> Unit) {
        if (listening) {
            rec.stop()
            return
        }
        listening = true
        said = Said.LISTENING
        onWords("")
        rec.listen(lang, onWords) { heard ->
            listening = false
            said = Said.STOPPED
            if (heard.isNotBlank()) onAsk(heard.trim())
        }
    }

    fun close() {
        if (listening) rec.stop()
    }
}

/** The phone's on-device recognizer (Android 13+; older phones hide the mic). */
class DeviceRecognizer(private val ctx: Context) : Recognizer {
    private val main: Executor = Executor { r -> android.os.Handler(ctx.mainLooper).post(r) }
    private var live: SpeechRecognizer? = null

    private fun intent(lang: String) = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        putExtra(RecognizerIntent.EXTRA_LANGUAGE, speechTag(lang))
        putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1200L)
    }

    private fun onDevice(): Boolean =
        Build.VERSION.SDK_INT >= 33 && SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx)

    override fun status(lang: String, done: (VoiceStatus) -> Unit) {
        if (!onDevice() || Build.VERSION.SDK_INT < 33) return done(VoiceStatus.UNAVAILABLE)
        val tag = speechTag(lang)
        val r = runCatching { SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx) }.getOrNull()
            ?: return done(VoiceStatus.UNAVAILABLE)
        r.checkRecognitionSupport(intent(lang), main, object : RecognitionSupportCallback {
            override fun onSupportResult(s: RecognitionSupport) {
                r.destroy()
                // "nl-NL", or the same language under another region ("nl-BE").
                val has = { l: List<String> -> l.any { it.equals(tag, true) || it.substringBefore('-').equals(tag.substringBefore('-'), true) } }
                done(
                    when {
                        has(s.installedOnDeviceLanguages) -> VoiceStatus.AVAILABLE
                        has(s.supportedOnDeviceLanguages) || has(s.pendingOnDeviceLanguages) -> VoiceStatus.DOWNLOADABLE
                        else -> VoiceStatus.UNAVAILABLE
                    },
                )
            }

            override fun onError(error: Int) {
                r.destroy()
                done(VoiceStatus.UNAVAILABLE)
            }
        })
    }

    override fun download(lang: String, done: (Boolean) -> Unit) {
        if (!onDevice() || Build.VERSION.SDK_INT < 34) {
            // Android 13: the download starts; the status is checked again afterwards.
            if (Build.VERSION.SDK_INT == 33) runCatching {
                SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx).apply { triggerModelDownload(intent(lang)); destroy() }
            }
            return done(false)
        }
        val r = SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx)
        r.triggerModelDownload(intent(lang), main, object : ModelDownloadListener {
            override fun onProgress(completedPercent: Int) {}
            override fun onSuccess() { r.destroy(); done(true) }
            override fun onScheduled() { r.destroy(); done(false) }
            override fun onError(error: Int) { r.destroy(); done(false) }
        })
    }

    override fun listen(lang: String, onWords: (String) -> Unit, onDone: (String) -> Unit) {
        if (!onDevice() || Build.VERSION.SDK_INT < 33) return onDone("")
        val r = SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx)
        live = r
        var heard = ""
        var finished = false
        fun finish() {
            if (finished) return
            finished = true
            live = null
            r.destroy()
            onDone(heard)
        }
        fun words(b: Bundle?) = b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim().orEmpty()
        r.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onEvent(eventType: Int, params: Bundle?) {}
            override fun onPartialResults(partialResults: Bundle?) {
                val w = words(partialResults)
                if (w.isNotEmpty()) { heard = w; onWords(w) }
            }
            override fun onResults(results: Bundle?) {
                val w = words(results)
                if (w.isNotEmpty()) { heard = w; onWords(w) }
                finish()
            }
            override fun onError(error: Int) = finish()
        })
        r.startListening(intent(lang))
    }

    override fun stop() {
        // Ends listening now; onResults (or onError) follows with the words so far.
        live?.stopListening()
    }
}
