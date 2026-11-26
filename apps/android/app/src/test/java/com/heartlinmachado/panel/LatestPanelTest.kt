package com.heartlinmachado.panel

import com.heartlinmachado.panel.data.PanelEntity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** After a Scan, the open panel must pick up recipes written in the background. */
class LatestPanelTest {
    private fun panel(id: String, recipes: String, updatedAt: Long) =
        PanelEntity(id, "Microwave", "{}", "p.jpg", "image/jpeg", "[]", recipes, null, 1L, updatedAt)

    @Test fun openPanelTakesTheNewestSavedCopy() {
        val opened = panel("a", "writing", 1)
        val saved = panel("a", "ready", 2)
        assertEquals(saved, latestOf(opened, listOf(panel("b", "ready", 3), saved)))
    }

    @Test fun keepsTheOpenCopyWhenNotListedYet() {
        val opened = panel("a", "writing", 1)
        assertEquals(opened, latestOf(opened, emptyList()))
    }

    @Test fun nothingOpen() = assertNull(latestOf(null, listOf(panel("a", "ready", 1))))
}
