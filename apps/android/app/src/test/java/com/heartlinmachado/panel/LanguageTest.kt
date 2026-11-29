package com.heartlinmachado.panel

import com.heartlinmachado.panel.core.ENGLISH
import com.heartlinmachado.panel.core.localeKeys
import com.heartlinmachado.panel.core.say
import com.heartlinmachado.panel.data.AnswerLangs
import com.heartlinmachado.panel.data.Prefs
import com.heartlinmachado.panel.ui.Meanings
import com.heartlinmachado.panel.ui.TrState
import com.heartlinmachado.panel.ui.TrStatus
import com.heartlinmachado.panel.ui.Translator
import com.heartlinmachado.panel.ui.TtsVoice
import com.heartlinmachado.panel.ui.VoiceLookup
import com.heartlinmachado.panel.ui.answerText
import com.heartlinmachado.panel.ui.fill
import com.heartlinmachado.panel.ui.noVoiceNote
import com.heartlinmachado.panel.ui.offlineVoice
import com.heartlinmachado.panel.ui.readLangFor
import java.io.File
import java.util.Locale
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

/** Answers in the person's language: meanings translated on the phone, read-aloud voices, the remembered choice. */
class LanguageTest {
    private class FakeTranslator(var state: TrStatus, val downloads: Boolean = true) : Translator {
        val dict = mapOf("Start" to "Starten", "Heat" to "Verwarmen")
        var downloaded = 0
        var translated = 0
        override suspend fun status(lang: String) = state
        override suspend fun download(lang: String): Boolean {
            downloaded++
            if (downloads) state = TrStatus.AVAILABLE
            return downloads
        }
        override suspend fun translate(lang: String, words: List<String>): Map<String, String> {
            translated++
            check(state == TrStatus.AVAILABLE) { "translated before the download" }
            return words.mapNotNull { w -> dict[w]?.let { w to it } }.toMap()
        }
    }

    private val words = listOf("Start", "Heat", "Defrost")

    @Test fun availableTranslatesTheMeanings() = runTest {
        val tr = FakeTranslator(TrStatus.AVAILABLE)
        val m = Meanings(tr)
        m.refresh("nl", words)
        assertEquals(TrState.OK, m.state)
        val v = m.voice("nl")
        assertEquals("nl", v.lang)
        assertEquals("Starten", v.tr("Start"))
        // No translation for it: the English meaning.
        assertEquals("Defrost", v.tr("Defrost"))
        // Words already translated aren't asked again.
        m.refresh("nl", listOf("Start"))
        assertEquals(1, tr.translated)
        assertEquals(0, tr.downloaded)
    }

    @Test fun downloadableOffersTheDownloadThenShowsMeanings() = runTest {
        val tr = FakeTranslator(TrStatus.DOWNLOADABLE)
        val m = Meanings(tr)
        m.refresh("nl", words)
        assertEquals(TrState.DOWNLOADABLE, m.state)
        // Until downloaded: English meanings, and nothing is downloaded without a tap.
        assertEquals("Start", m.voice("nl").tr("Start"))
        assertEquals(0, tr.downloaded)
        m.download("nl", words)
        assertEquals(TrState.OK, m.state)
        assertEquals(1, tr.downloaded)
        assertEquals("Verwarmen", m.voice("nl").tr("Heat"))
    }

    @Test fun choosingALanguageThatNeedsWordsDownloadsItAtOnce() = runTest {
        val tr = FakeTranslator(TrStatus.DOWNLOADABLE)
        val m = Meanings(tr)
        // Chosen, with chips or meanings to show: no offer to tap, it's fetched and translated.
        m.refresh("nl", words, auto = true)
        assertEquals(1, tr.downloaded)
        assertEquals(TrState.OK, m.state)
        assertEquals("Starten", m.voice("nl").tr("Start"))
    }

    @Test fun aPhoneThatCantTranslateSaysSo() = runTest {
        val tr = FakeTranslator(TrStatus.UNAVAILABLE)
        val m = Meanings(tr)
        m.refresh("hi", words, auto = true)
        assertEquals(TrState.NONE, m.state)
        assertEquals(0, tr.downloaded)
        assertEquals("Start", m.voice("hi").tr("Start"))
    }

    @Test fun aFailedDownloadKeepsEnglishMeanings() = runTest {
        val m = Meanings(FakeTranslator(TrStatus.DOWNLOADABLE, downloads = false))
        m.refresh("nl", words)
        m.download("nl", words)
        assertEquals(TrState.FAILED, m.state)
        assertEquals("Start", m.voice("nl").tr("Start"))
    }

    @Test fun switchingLanguageShowsThatLanguagesState() = runTest {
        val m = Meanings(FakeTranslator(TrStatus.DOWNLOADABLE))
        m.refresh("nl", words)
        assertEquals(TrState.DOWNLOADABLE, m.state)
        m.refresh("en", words)
        assertEquals(TrState.OK, m.state)
        assertEquals("Start", m.voice("nl").tr("Start"))
    }

    @Test fun unavailableShowsEnglishMeaningsAndNoButton() = runTest {
        val tr = FakeTranslator(TrStatus.UNAVAILABLE)
        val m = Meanings(tr)
        m.refresh("ja", words)
        // NONE: no download button (MeaningsNote shows nothing); the chips say they're English.
        assertEquals(TrState.NONE, m.state)
        assertEquals("Start", m.voice("ja").tr("Start"))
        assertEquals(0, tr.translated)
    }

    @Test fun englishNeedsNoTranslator() = runTest {
        val tr = FakeTranslator(TrStatus.UNAVAILABLE)
        val m = Meanings(tr)
        m.refresh("en", words)
        assertEquals(TrState.OK, m.state)
        assertSame(ENGLISH, m.voice("en"))
        assertEquals(0, tr.translated)
    }

    private class FakeVoices(vararg val langs: String) : VoiceLookup {
        override fun hasVoice(lang: String) = lang in langs
    }

    @Test fun readsInTheAnswerLanguageWhenThereIsAnOfflineVoice() {
        val v = FakeVoices("en", "nl")
        assertEquals("nl", readLangFor("nl", v))
        assertFalse(noVoiceNote("nl", v))
        assertEquals("en", readLangFor("en", v))
        assertFalse(noVoiceNote("en", v))
    }

    @Test fun noOfflineVoiceReadsEnglishWithANote() {
        val v = FakeVoices("en")
        assertEquals("en", readLangFor("hi", v))
        assertTrue(noVoiceNote("hi", v))
        // No voice at all: read-aloud is hidden.
        assertNull(readLangFor("hi", FakeVoices()))
        assertFalse(noVoiceNote("hi", FakeVoices()))
    }

    @Test fun offlineVoiceSkipsNetworkVoices() {
        val voices = listOf(
            TtsVoice("nl-net", Locale.forLanguageTag("nl-NL"), networkRequired = true, latency = 100),
            TtsVoice("nl-local-slow", Locale.forLanguageTag("nl-NL"), networkRequired = false, latency = 400),
            TtsVoice("nl-local", Locale.forLanguageTag("nl-BE"), networkRequired = false, latency = 300),
            TtsVoice("en-local", Locale.US, networkRequired = false),
        )
        assertEquals("nl-local", offlineVoice(voices, "nl")?.name)
        assertEquals("en-local", offlineVoice(voices, "en")?.name)
        assertNull(offlineVoice(voices, "ja"))
        assertNull(offlineVoice(voices.filter { it.networkRequired }, "nl"))
    }

    private class MapPrefs : Prefs {
        val m = HashMap<String, String>()
        override fun get(key: String) = m[key]
        override fun put(key: String, value: String) { m[key] = value }
    }

    @Test fun theLanguageIsRememberedPerAppliance() {
        val prefs = MapPrefs()
        val langs = AnswerLangs(prefs)
        assertEquals("en", langs.load("dryer"))
        langs.save("dryer", "nl")
        assertEquals("nl", langs.load("dryer"))
        assertEquals("en", langs.load("microwave"))
        langs.save("microwave", "zh")
        assertEquals("nl", langs.load("dryer"))
        assertEquals("zh", AnswerLangs(prefs).load("microwave"))
        // Not an answer language: ignored.
        langs.save("dryer", "xx")
        assertEquals("nl", langs.load("dryer"))
        prefs.m["answerLang.oven"] = "klingon"
        assertEquals("en", langs.load("oven"))
    }

    @Test fun aNewScanStartsInTheLanguageLastChosen() {
        val langs = AnswerLangs(MapPrefs())
        assertEquals("en", langs.last())
        langs.saveLast("ja")
        assertEquals("ja", langs.last())
        langs.saveLast("xx")
        assertEquals("ja", langs.last())
    }

    private val xml: Map<String, String> by lazy {
        Regex("<string name=\"([^\"]+)\">(.*)</string>").findAll(File("src/main/res/values/strings.xml").readText())
            .associate { it.groupValues[1] to it.groupValues[2].replace("\\'", "'").replace("\\\"", "\"").replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&") }
    }

    @Test fun englishIsStringsXmlExactly() {
        val params = arrayOf<Pair<String, Any?>>("goal" to "make toast", "i" to 2, "n" to 5, "s" to "0.4", "words" to "Press Start", "language" to "English")
        for (k in listOf("ask_youAsked", "guided_stepOf", "read_step", "where_device_detail", "guided_to", "cant_verb", "translate_get", "read_noVoice", "spot_check"))
            assertEquals(k, xml.getValue(k).fill(*params), answerText("en", xml.getValue(k), k, *params))
        assertEquals("You asked: “make toast”", answerText("en", xml.getValue("ask_youAsked"), "ask_youAsked", "goal" to "make toast"))
        // Every Android key in the language table says in English what strings.xml says.
        val androidKeys = localeKeys().filter { '_' in it }
        assertTrue(androidKeys.size > 30)
        for (k in androidKeys) assertEquals(k, xml.getValue(k), say("en", k))
    }

    @Test fun otherLanguagesComeFromTheTemplates() {
        assertEquals("Je vroeg: “make toast”", answerText("nl", xml.getValue("ask_youAsked"), "ask_youAsked", "goal" to "make toast"))
        assertEquals(say("de", "guided_stepOf", "i" to 2, "n" to 5), answerText("de", xml.getValue("guided_stepOf"), "guided_stepOf", "i" to 2, "n" to 5))
        assertEquals(say("nl", "translate.get", "language" to "Nederlands"), answerText("nl", xml.getValue("translate_get"), "translate.get", "language" to "Nederlands"))
        // A key the language table doesn't have stays English (the chrome).
        assertEquals(xml.getValue("ask_rename"), answerText("nl", xml.getValue("ask_rename"), "ask_rename"))
    }
}
