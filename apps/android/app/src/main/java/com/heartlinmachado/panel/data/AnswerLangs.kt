package com.heartlinmachado.panel.data

import android.content.SharedPreferences
import androidx.core.content.edit
import com.heartlinmachado.panel.core.isLang

/** A small key-value store (SharedPreferences on the phone, a map in tests). */
interface Prefs {
    fun get(key: String): String?
    fun put(key: String, value: String)
}

class SharedPrefs(private val p: SharedPreferences) : Prefs {
    override fun get(key: String): String? = p.getString(key, null)
    override fun put(key: String, value: String) = p.edit { putString(key, value) }
}

/** The answer language, remembered per appliance on this phone; English until one is chosen. */
class AnswerLangs(private val prefs: Prefs) {
    fun load(panelId: String): String = prefs.get(key(panelId))?.takeIf(::isLang) ?: "en"

    fun save(panelId: String, lang: String) {
        if (isLang(lang)) prefs.put(key(panelId), lang)
    }

    /** The language last chosen on any appliance: a new Scan starts in it. */
    fun last(): String = prefs.get("answerLang.last")?.takeIf(::isLang) ?: "en"

    fun saveLast(lang: String) {
        if (isLang(lang)) prefs.put("answerLang.last", lang)
    }

    private fun key(panelId: String) = "answerLang.$panelId"
}
