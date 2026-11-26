package com.heartlinmachado.panel

import com.heartlinmachado.panel.core.Box
import com.heartlinmachado.panel.core.Control
import com.heartlinmachado.panel.ui.BoxMark
import com.heartlinmachado.panel.ui.cropOf
import com.heartlinmachado.panel.ui.focusFrame
import com.heartlinmachado.panel.ui.tidyMarks
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Display-only helpers of the redesign (same behaviour as web's tidy/focusFrame/cropStyle). */
class DesignTest {
    private fun c(id: String, group: String, x: Double, y: Double, w: Double, h: Double) =
        Control(id = id, label = id, kind = "button", group = group, function = "", box = Box(x, y, w, h))

    @Test fun tidyGivesOneGroupOneSizeWithoutOverlap() {
        val ms = tidyMarks(listOf(c("a", "pad", 0.10, 0.10, 0.12, 0.10), c("b", "pad", 0.20, 0.10, 0.08, 0.06), c("c", "pad", 0.30, 0.10, 0.10, 0.08)))
        assertEquals(listOf("1", "2", "3"), ms.map { it.badge })
        assertTrue(ms.all { it.w == ms[0].w && it.h == ms[0].h })
        for (i in ms.indices) for (j in i + 1 until ms.size) assertFalse(ms[i].x + ms[i].w > ms[j].x && ms[j].x + ms[j].w > ms[i].x)
    }

    @Test fun tidyKeepsASingletonsOwnBox() {
        val m = tidyMarks(listOf(c("solo", "start", 0.5, 0.6, 0.2, 0.1)))[0]
        assertEquals(0.5f, m.x, 1e-6f); assertEquals(0.2f, m.w, 1e-6f)
    }

    @Test fun focusZoomsSmallControlsMoreAndStaysInsideThePhoto() {
        val small = focusFrame(BoxMark(0.9f, 0.9f, 0.05f, 0.05f, "1"))
        assertEquals(3.2f, small.scale, 1e-6f)
        assertEquals(1f - 3.2f, small.left, 1e-6f) // pinned to the right edge, never past it
        val big = focusFrame(BoxMark(0.0f, 0.0f, 0.5f, 0.3f, "1"))
        assertEquals(1.5f, big.scale, 1e-6f)
        assertEquals(0f, big.left, 1e-6f)
    }

    @Test fun cardCropCentresOnTheButtons() {
        val map = """{"controls":[{"id":"a","label":"A","kind":"button","group":"g","function":"","box":{"x":0.2,"y":0.4,"w":0.1,"h":0.1}},{"id":"b","label":"B","kind":"button","group":"g","function":"","box":{"x":0.5,"y":0.6,"w":0.1,"h":0.1}}],"recipes":[]}"""
        val crop = cropOf(map)
        assertEquals(0.4f, crop.cx, 1e-4f); assertEquals(0.55f, crop.cy, 1e-4f)
        assertEquals(2.125f, crop.zoom, 1e-3f)
        assertEquals(1f, cropOf("not json").zoom, 0f)
    }
}
