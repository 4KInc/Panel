package com.heartlinmachado.panel.ui

import android.content.Context
import android.speech.tts.TextToSpeech
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import java.util.Locale

/**
 * Read-aloud with the phone's TextToSpeech, preferring a voice that needs no network (the answer
 * text never leaves the phone for this). [ready] is false until the engine is up, or if the phone
 * has no English voice; then the button is hidden.
 */
class ReadAloud(context: Context) {
    var ready by mutableStateOf(false)
        private set
    var speaking by mutableStateOf(false)
        private set
    private var tts: TextToSpeech? = null

    init {
        tts = TextToSpeech(context.applicationContext) { status ->
            val t = tts ?: return@TextToSpeech
            if (status != TextToSpeech.SUCCESS) return@TextToSpeech
            val lang = t.setLanguage(Locale.US)
            if (lang == TextToSpeech.LANG_MISSING_DATA || lang == TextToSpeech.LANG_NOT_SUPPORTED) return@TextToSpeech
            runCatching {
                t.voices?.filter { it.locale.language == "en" && !it.isNetworkConnectionRequired }
                    ?.minByOrNull { it.latency }?.let { t.voice = it }
            }
            t.setOnUtteranceProgressListener(object : android.speech.tts.UtteranceProgressListener() {
                override fun onStart(id: String?) { speaking = true }
                override fun onDone(id: String?) { if (id == "last") speaking = false }
                @Deprecated("Required override") override fun onError(id: String?) { speaking = false }
            })
            ready = true
        }
    }

    /** Speaks each line in turn (QUEUE_FLUSH on the first, so a new answer replaces the old one). */
    fun say(lines: List<String>) {
        val t = tts ?: return
        lines.forEachIndexed { i, l ->
            t.speak(l, if (i == 0) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD, null, if (i == lines.lastIndex) "last" else "l$i")
        }
    }

    fun stop() {
        tts?.stop()
        speaking = false
    }

    fun shutdown() {
        tts?.shutdown()
        tts = null
    }
}

@Composable
fun rememberReadAloud(): ReadAloud {
    val ctx = LocalContext.current
    val r = remember { ReadAloud(ctx) }
    DisposableEffect(r) { onDispose { r.shutdown() } }
    return r
}
