package com.heartlinmachado.panel

import com.heartlinmachado.panel.data.NotAPanelFile
import com.heartlinmachado.panel.data.parsePanelExport
import java.util.Base64
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Test

class ImportTest {
    private val bytes = byteArrayOf(0xff.toByte(), 0xd8.toByte(), 0, 0x10, 0x80.toByte())

    private fun file(format: String = "panel.export", version: Int = 1) =
        """{"format":"$format","version":$version,"name":"Kitchen microwave",
        "map":{"appliance":"microwave","controls":[],"recipes":[]},"tasks":["reheat coffee"],
        "recipes":"ready","createdAt":1,"updatedAt":2,
        "photo":{"type":"image/jpeg","base64":"${Base64.getEncoder().encodeToString(bytes)}"}}"""

    @Test
    fun readsTheWebExport() {
        val e = parsePanelExport(file())
        assertEquals("Kitchen microwave", e.name)
        assertEquals("microwave", e.map["appliance"].toString().trim('"'))
        assertEquals(1, e.tasks.size)
        assertEquals("ready", e.recipes)
        assertArrayEquals(bytes, e.photo)
    }

    @Test
    fun keepsTheNote() {
        assertEquals(null, parsePanelExport(file()).note)
        val note = "Simulated foreign-language panel (labels added digitally)"
        val withNote = file().replaceFirst("{", "{\"note\":\"$note\",")
        assertEquals(note, parsePanelExport(withNote).note)
    }

    @Test(expected = NotAPanelFile::class)
    fun rejectsOtherFormats() {
        parsePanelExport(file(format = "x"))
    }

    @Test(expected = NotAPanelFile::class)
    fun rejectsOtherVersions() {
        parsePanelExport(file(version = 2))
    }

    @Test(expected = NotAPanelFile::class)
    fun rejectsNonJson() {
        parsePanelExport("not json")
    }
}
