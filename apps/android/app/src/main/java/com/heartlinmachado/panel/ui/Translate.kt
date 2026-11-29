package com.heartlinmachado.panel.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.google.android.gms.tasks.Task
import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.common.model.RemoteModelManager
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.TranslateRemoteModel
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.TranslatorOptions
import com.heartlinmachado.panel.core.ENGLISH
import com.heartlinmachado.panel.core.LANG_INFO
import com.heartlinmachado.panel.core.Voice
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine

/**
 * Button meanings in the answer language, translated on the phone only (ML Kit on-device
 * translation). Never a cloud call. Until the language is downloaded, or where it can't be, the
 * English meaning is shown. The download starts when the person chooses the language.
 */
enum class TrStatus { AVAILABLE, DOWNLOADABLE, UNAVAILABLE }

/** The translator, behind a small interface so tests can fake it. English is the source. */
interface Translator {
    /** English → [lang] on the phone: ready now, after a download, or not at all. */
    suspend fun status(lang: String): TrStatus
    /** Download [lang] (from a tap only); true when it's ready. */
    suspend fun download(lang: String): Boolean
    /** The [words] in [lang], as english → translated; words that couldn't be translated are left out. */
    suspend fun translate(lang: String, words: List<String>): Map<String, String>
}

/**
 * What the language bar shows about meanings: nothing, the download button, downloading, failed, or
 * NONE: this phone can't translate into the language (English is shown, and said under the chips).
 */
enum class TrState { OK, DOWNLOADABLE, GETTING, FAILED, NONE }

/** The meanings for the answer language, and the [Voice] that words an answer with them. */
class Meanings(private val tr: Translator) {
    var state by mutableStateOf(TrState.OK)
        private set
    /** lang → (English → translated). */
    var dict by mutableStateOf<Map<String, Map<String, String>>>(emptyMap())
        private set

    /** The language being downloaded (a switch to another language shows that one's state). */
    private var getting: String? = null
    private var lastLang: String? = null

    private fun add(lang: String, got: Map<String, String>) {
        if (got.isEmpty()) return
        dict = dict + (lang to (dict[lang].orEmpty() + got))
    }

    /**
     * Check the language and translate what's needed when it's ready. [auto]: the language was
     * chosen and needs words (chips or meanings), so a downloadable one is downloaded now.
     */
    suspend fun refresh(lang: String, words: List<String>, auto: Boolean = false) {
        lastLang = lang
        if (lang == "en") { state = TrState.OK; return }
        val s = runCatching { tr.status(lang) }.getOrDefault(TrStatus.UNAVAILABLE)
        when (s) {
            TrStatus.DOWNLOADABLE -> when {
                getting == lang -> Unit
                auto && words.isNotEmpty() -> download(lang, words)
                else -> state = TrState.DOWNLOADABLE
            }
            // Unavailable: the English meanings are shown, with nothing to tap.
            TrStatus.UNAVAILABLE -> state = TrState.NONE
            TrStatus.AVAILABLE -> {
                state = TrState.OK
                val todo = words.filter { it !in dict[lang].orEmpty() }
                if (todo.isNotEmpty()) add(lang, runCatching { tr.translate(lang, todo) }.getOrDefault(emptyMap()))
            }
        }
    }

    /** "Show button meanings in …": download, then translate. */
    suspend fun download(lang: String, words: List<String>) {
        if (lang == "en") return
        lastLang = lang
        state = TrState.GETTING
        getting = lang
        val ok = runCatching { tr.download(lang) }.getOrDefault(false)
        if (ok) add(lang, runCatching { tr.translate(lang, words) }.getOrDefault(emptyMap()))
        getting = null
        // Only the language still shown gets the result (the person may have switched).
        if (lastLang == lang) state = if (ok) TrState.OK else TrState.FAILED
    }

    /** The answer's wording: translated meanings where known, else the English meaning. */
    fun voice(lang: String): Voice {
        if (lang == "en") return ENGLISH
        val d = dict[lang].orEmpty()
        return Voice(lang) { d[it] ?: it }
    }
}

private suspend fun <T> Task<T>.await(): T = suspendCancellableCoroutine { c ->
    addOnSuccessListener { c.resume(it) }
    addOnFailureListener { c.resumeWithException(it) }
    addOnCanceledListener { c.cancel() }
}

/** ML Kit on-device translation (models are downloaded once, then work offline). */
object MlKitTranslator : Translator {
    private fun code(lang: String): String? = LANG_INFO[lang]?.translate?.let { TranslateLanguage.fromLanguageTag(it) }

    private fun client(code: String) =
        Translation.getClient(TranslatorOptions.Builder().setSourceLanguage(TranslateLanguage.ENGLISH).setTargetLanguage(code).build())

    override suspend fun status(lang: String): TrStatus {
        val code = code(lang) ?: return TrStatus.UNAVAILABLE
        if (code == TranslateLanguage.ENGLISH) return TrStatus.AVAILABLE
        val have = RemoteModelManager.getInstance().getDownloadedModels(TranslateRemoteModel::class.java).await()
        return if (have.any { it.language == code }) TrStatus.AVAILABLE else TrStatus.DOWNLOADABLE
    }

    override suspend fun download(lang: String): Boolean {
        val code = code(lang) ?: return false
        val t = client(code)
        return try {
            // No Wi-Fi requirement: the person asked for it, on whatever network they have.
            t.downloadModelIfNeeded(DownloadConditions.Builder().build()).await()
            true
        } catch (e: Exception) {
            false
        } finally {
            t.close()
        }
    }

    override suspend fun translate(lang: String, words: List<String>): Map<String, String> {
        val code = code(lang) ?: return emptyMap()
        if (status(lang) != TrStatus.AVAILABLE) return emptyMap()
        val t = client(code)
        try {
            val out = LinkedHashMap<String, String>()
            for (w in words) {
                val v = runCatching { t.translate(w).await().trim() }.getOrDefault("")
                if (v.isNotEmpty()) out[w] = v
            }
            return out
        } finally {
            t.close()
        }
    }
}
