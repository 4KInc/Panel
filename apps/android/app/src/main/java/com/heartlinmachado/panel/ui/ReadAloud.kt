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
import com.heartlinmachado.panel.core.LANG_INFO
import java.util.Locale

/** A TextToSpeech voice, as far as choosing one goes. */
data class TtsVoice(val name: String, val locale: Locale, val networkRequired: Boolean, val latency: Int = 0)

/** The offline voice for [lang] ("nl" → a Dutch voice that needs no network), or null. */
fun offlineVoice(voices: List<TtsVoice>, lang: String): TtsVoice? =
    voices.filter { it.locale.language == lang && !it.networkRequired }.minByOrNull { it.latency }

/** Which voices the phone has, behind a small interface so tests can fake it. */
interface VoiceLookup {
    /** Whether [lang] can be read aloud on the phone, without the network. */
    fun hasVoice(lang: String): Boolean
}

/**
 * The language to read in: the answer language when the phone has an offline voice for it, else
 * English (with a note and "Read in English"), else nothing (read-aloud hidden).
 */
fun readLangFor(answerLang: String, voices: VoiceLookup): String? = when {
    voices.hasVoice(answerLang) -> answerLang
    voices.hasVoice("en") -> "en"
    else -> null
}

/** "There's no offline … voice": the answer language has none, English is read instead. */
fun noVoiceNote(answerLang: String, voices: VoiceLookup): Boolean =
    answerLang != "en" && readLangFor(answerLang, voices) == "en"

/**
 * Read-aloud with the phone's TextToSpeech. English prefers a voice that needs no network; another
 * answer language is read only with an offline voice (the answer text never leaves the phone for
 * this). [ready] is false until the engine is up, or if the phone has no English voice.
 */
class ReadAloud(context: Context) : VoiceLookup {
    var ready by mutableStateOf(false)
        private set
    var speaking by mutableStateOf(false)
        private set
    private var voices by mutableStateOf<List<TtsVoice>>(emptyList())
    private var up by mutableStateOf(false)
    private var tts: TextToSpeech? = null

    init {
        tts = TextToSpeech(context.applicationContext) { status ->
            val t = tts ?: return@TextToSpeech
            if (status != TextToSpeech.SUCCESS) return@TextToSpeech
            voices = runCatching {
                t.voices.orEmpty().map { TtsVoice(it.name, it.locale, it.isNetworkConnectionRequired, it.latency) }
            }.getOrDefault(emptyList())
            t.setOnUtteranceProgressListener(object : android.speech.tts.UtteranceProgressListener() {
                override fun onStart(id: String?) { speaking = true }
                override fun onDone(id: String?) { if (id == "last") speaking = false }
                @Deprecated("Required override") override fun onError(id: String?) { speaking = false }
            })
            ready = useLang(t, "en")
            up = true
        }
    }

    override fun hasVoice(lang: String): Boolean =
        if (lang == "en") ready else up && offlineVoice(voices, lang) != null

    /** Sets the engine to [lang]; false when it can't speak it (offline). */
    private fun useLang(t: TextToSpeech, lang: String): Boolean {
        if (lang == "en") {
            val r = t.setLanguage(Locale.US)
            if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) return false
            runCatching { t.voices?.filter { it.locale.language == "en" && !it.isNetworkConnectionRequired }?.minByOrNull { it.latency }?.let { t.voice = it } }
            return true
        }
        val v = offlineVoice(voices, lang) ?: return false
        val tag = LANG_INFO[lang]?.speech
        return runCatching {
            if (tag != null) t.setLanguage(Locale.forLanguageTag(tag))
            val voice = t.voices?.firstOrNull { it.name == v.name } ?: return@runCatching false
            t.setVoice(voice) == TextToSpeech.SUCCESS
        }.getOrDefault(false)
    }

    /** Speaks each line in turn in [lang] (QUEUE_FLUSH on the first, so a new answer replaces the old one). */
    fun say(lines: List<String>, lang: String = "en") {
        val t = tts ?: return
        if (!useLang(t, lang)) return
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
