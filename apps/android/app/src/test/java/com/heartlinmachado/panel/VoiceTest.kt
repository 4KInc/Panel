package com.heartlinmachado.panel

import com.heartlinmachado.panel.ui.Recognizer
import com.heartlinmachado.panel.ui.VoiceInput
import com.heartlinmachado.panel.ui.VoiceStatus
import com.heartlinmachado.panel.ui.speechTag
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Voice input with a fake recognizer: available, downloadable, unavailable; live words; a pause asks. */
class VoiceTest {
    private class FakeRecognizer(var state: VoiceStatus, val downloads: Boolean = true) : Recognizer {
        val asked = mutableListOf<String>()
        var words: ((String) -> Unit)? = null
        var done: ((String) -> Unit)? = null
        var heard = ""
        var stopped = 0
        override fun status(lang: String, done: (VoiceStatus) -> Unit) { asked += lang; done(state) }
        override fun download(lang: String, done: (Boolean) -> Unit) {
            if (downloads) state = VoiceStatus.AVAILABLE
            done(downloads)
        }
        override fun listen(lang: String, onWords: (String) -> Unit, onDone: (String) -> Unit) { asked += "listen:$lang"; heard = ""; words = onWords; done = onDone }
        override fun stop() { stopped++; done?.invoke(heard) }
        fun hear(w: String) { heard = w; words?.invoke(w) }
        fun pause() = done?.invoke(heard)
    }

    @Test fun recognitionLanguageFollowsTheAnswerLanguage() {
        assertEquals("en-US", speechTag("en"))
        assertEquals("nl-NL", speechTag("nl"))
        assertEquals("zh-CN", speechTag("zh"))
        assertEquals("en-US", speechTag("xx"))
    }

    @Test fun statusForTheLanguage() {
        for (s in VoiceStatus.values()) {
            val rec = FakeRecognizer(s)
            val v = VoiceInput(rec)
            v.refresh("nl")
            assertEquals(s, v.status)
            assertEquals(listOf("nl"), rec.asked)
        }
    }

    @Test fun downloadThenTheMicShows() {
        val v = VoiceInput(FakeRecognizer(VoiceStatus.DOWNLOADABLE))
        v.refresh("en")
        v.download()
        assertEquals(VoiceStatus.AVAILABLE, v.status)
        assertFalse(v.downloadFailed)
        val bad = VoiceInput(FakeRecognizer(VoiceStatus.DOWNLOADABLE, downloads = false))
        bad.refresh("en")
        bad.download()
        assertTrue(bad.downloadFailed)
        assertEquals(VoiceStatus.DOWNLOADABLE, bad.status)
    }

    @Test fun wordsLiveThenAPauseAsks() {
        val rec = FakeRecognizer(VoiceStatus.AVAILABLE)
        val v = VoiceInput(rec)
        v.refresh("en")
        val box = mutableListOf<String>()
        val asked = mutableListOf<String>()
        v.tap({ box += it }) { asked += it }
        assertTrue(v.listening)
        assertEquals(VoiceInput.Said.LISTENING, v.said)
        rec.hear("heat for")
        rec.hear("heat for 1:30")
        rec.pause()
        assertFalse(v.listening)
        assertEquals(VoiceInput.Said.STOPPED, v.said)
        assertEquals(listOf("", "heat for", "heat for 1:30"), box)
        assertEquals(listOf("heat for 1:30"), asked)
        assertEquals("listen:en", rec.asked.last())
    }

    @Test fun secondTapStopsAndAsks_nothingHeardAsksNothing() {
        val rec = FakeRecognizer(VoiceStatus.AVAILABLE)
        val v = VoiceInput(rec)
        val asked = mutableListOf<String>()
        v.tap({}) { asked += it }
        rec.hear("start")
        v.tap({}) { asked += it }
        assertEquals(1, rec.stopped)
        assertEquals(listOf("start"), asked)
        v.tap({}) { asked += it }
        rec.pause() // silence
        assertEquals(listOf("start"), asked)
    }
}
