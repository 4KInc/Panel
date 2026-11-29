package com.heartlinmachado.panel

import com.heartlinmachado.panel.core.Voice
import com.heartlinmachado.panel.core.chipParts
import com.heartlinmachado.panel.core.chipWords
import com.heartlinmachado.panel.core.panelMapFromJson
import com.heartlinmachado.panel.data.parsePanelExport
import com.heartlinmachado.panel.ui.suggestionChips
import java.io.File
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assume.assumeTrue
import org.junit.Test

/**
 * The judge APK's samples (src/judge/assets/panels, git-ignored; skipped without them): their chips
 * in every answer language with no translator on the phone (airplane mode), as the web checks in
 * apps/web/test/sample-chips.test.ts. A chip still asks its English goal.
 */
class SampleChipsTest {
    private val dir = File("src/judge/assets/panels")
    private val langs = listOf("nl", "es", "de", "fr", "zh", "ja", "hi")

    @Test fun everySampleChipIsInEveryLanguageOffline() {
        val files = dir.listFiles { f -> f.name.endsWith(".panel.json") }.orEmpty()
        assumeTrue("no bundled samples", files.isNotEmpty())
        var n = 0
        for (f in files) {
            val e = parsePanelExport(f.readText())
            val map = panelMapFromJson(e.map)
            val tasks = e.tasks.map { it.jsonPrimitive.content }
            for (c in suggestionChips(map, tasks)) for (lang in langs) {
                val none = Voice(lang) { it }
                val shown = chipWords(map, c.label, none) { false }
                assertNotEquals("${f.name} $lang ${c.label}", c.label, shown)
                assertEquals("${f.name} $lang ${c.label}: nothing to download", emptyList<String>(), chipParts(map, c.label, lang))
                n++
            }
        }
        assertEquals(true, n > 200)
    }
}
