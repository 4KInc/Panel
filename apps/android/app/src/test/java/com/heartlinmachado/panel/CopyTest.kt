package com.heartlinmachado.panel

import com.heartlinmachado.panel.ui.cantLine
import com.heartlinmachado.panel.ui.fill
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The words on screen: placeholders, the can't-do line, and strings.xml kept to docs/COPY.md. */
class CopyTest {
    @Test
    fun placeholdersAreFilledByName() {
        assertEquals("Last time: “make toast”", "Last time: “{goal}”".fill("goal" to "make toast"))
        assertEquals("Step 2 of 5", "Step {i} of {n}".fill("i" to 2, "n" to 5))
    }

    @Test
    fun cantLineNamesTheApplianceAndTheGoal() {
        val verb = cantLine("Dryer (Dutch labels)", "make toast.")
        assertEquals(R.string.cant_verb, verb.id)
        assertEquals("dryer", verb.appliance)
        assertEquals("make toast", verb.goal)
        // A goal that doesn't start with a verb reads as "can't do “…”".
        assertEquals(R.string.cant_do, cantLine("Washer (EU)", "the 15 minute wash").id)
        assertEquals(R.string.cant_do, cantLine("Microwave", "30 seconds").id)
        assertEquals("air fryer", cantLine("Air fryer (EU, 2nd look)", "keep warm").appliance)
        // A long or empty name falls back to "appliance".
        assertNull(cantLine("My big kitchen thing here", "x").appliance)
        assertNull(cantLine("(sample)", "x").appliance)
    }

    private val banned = Regex("on-device|cloud|\\bmodels?\\b|\\bmaps?\\b|recipes?|\\bcontrols?\\b|inference|\\bpanels?\\b", RegexOption.IGNORE_CASE)

    @Test
    fun stringsXmlHasNoBannedWordOutsideHowItWorks() {
        val xml = File("src/main/res/values/strings.xml").readText()
        val rows = Regex("<string name=\"([^\"]+)\">(.*)</string>").findAll(xml).map { it.groupValues[1] to it.groupValues[2] }.toList()
        assertTrue(rows.size > 100)
        val bad = rows.filter { (k, v) -> k != "app_name" && !k.startsWith("how_") && banned.containsMatchIn(v) }
        assertTrue("banned words: $bad", bad.isEmpty())
    }
}
