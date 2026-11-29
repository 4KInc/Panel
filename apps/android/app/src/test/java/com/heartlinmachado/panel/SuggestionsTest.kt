package com.heartlinmachado.panel

import com.heartlinmachado.panel.core.Display
import com.heartlinmachado.panel.core.PanelMap
import com.heartlinmachado.panel.core.Recipe
import com.heartlinmachado.panel.ui.Suggestion
import com.heartlinmachado.panel.ui.chipLabel
import com.heartlinmachado.panel.ui.choiceParts
import com.heartlinmachado.panel.ui.echoGoal
import com.heartlinmachado.panel.ui.goalFor
import com.heartlinmachado.panel.ui.suggestionChips
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import com.heartlinmachado.panel.core.panelMapFromJson
import com.heartlinmachado.panel.core.parseJson
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** Display words only: chips in plain words, the goal echoed in the person's words (as web suggest.test.ts). */
class SuggestionsTest {
    private fun map(vararg goals: String) =
        PanelMap("dryer", Display(null, null), emptyList(), goals.mapIndexed { i, g -> Recipe("r$i", g, emptyList(), emptyList(), emptyList()) })

    @Test
    fun chipsAreTheWordsAPersonWouldSay() {
        assertEquals("Gentle drying", chipLabel("toggle gentle drying"))
        assertEquals("Gentle drying", chipLabel("enable gentle drying"))
        assertEquals("Lock the buttons", chipLabel("lock or unlock controls"))
        assertEquals("Reset water filter", chipLabel("reset water filter indicator"))
        assertEquals("Door alarm", chipLabel("toggle door alarm"))
        assertEquals("Dispenser light", chipLabel("turn dispenser light on or off"))
        assertEquals("Pause drying", chipLabel("pause drying"))
        assertEquals("Quick dry, 40 min", chipLabel("Quick dry, 40 min"))
    }

    @Test
    fun noNearDuplicatesNoMachineVerbsAtMostFour() {
        val chips = suggestionChips(map("pause drying", "resume drying", "toggle gentle drying", "enable gentle drying", "dry for {minutes} min", "lock or unlock controls", "reset filter indicator"), emptyList())
        assertEquals(listOf("Pause drying", "Resume drying", "Gentle drying", "Lock the buttons"), chips.map { it.label })
        assertTrue(chips.none { c -> listOf("toggle", "indicator", "enable").any { it in c.label.lowercase() } })
        // A chip still asks with the saved how-to's own goal, so the answer is unchanged.
        assertEquals("toggle gentle drying", chips[2].goal)
    }

    @Test
    fun thePersonsOwnTasksComeFirstAsTyped() {
        val chips = suggestionChips(map("toggle door alarm"), listOf("reheat a cup of coffee"))
        assertEquals(Suggestion("Reheat a cup of coffee", "reheat a cup of coffee"), chips[0])
    }

    @Test
    fun theEchoUsesThePersonsWords() {
        assertEquals("To set the fridge to 36 degrees", echoGoal("Set the fridge to 36 degrees", "Set the fridge to 36 degrees", "To {goal}"))
        assertEquals("Door alarm", echoGoal("toggle door alarm", "Door alarm", "To {goal}"))
        assertFalse(echoGoal("toggle door alarm", "Door alarm", "To {goal}").contains("toggle"))
        // Not an instruction: shown as typed, capitalised, without "To …".
        assertEquals("TV volume", echoGoal("TV volume", "TV volume", "To set {goal}"))
        assertEquals("Highest fan speed", echoGoal("highest fan speed", "highest fan speed", "To {goal}"))
        assertEquals("To dry my clothes, Easy-Care Extra Dry", echoGoal("dry my clothes, kastdroog extra (Easy-Care Extra Dry)", "dry my clothes, Easy-Care Extra Dry", "To {goal}"))
    }

    @Test
    fun wordsFromHomeAskTheChipsGoal() {
        val chips = suggestionChips(map("toggle door alarm"), emptyList())
        assertEquals("toggle door alarm", goalFor("Door alarm", chips))
        assertEquals("dry my clothes", goalFor("dry my clothes", chips))
    }

    @Test
    fun choicesShowTheEnglishFirst() {
        assertEquals("Easy-Care Extra Dry" to "Kreukherstellend kastdroog extra", choiceParts("Kreukherstellend kastdroog extra (Easy-Care Extra Dry)"))
        assertEquals("Sport" to null, choiceParts("Sport"))
        assertEquals("Cottons" to null, choiceParts("Cottons (cottons)"))
    }

    /** shared/panel-vectors/chips.json: a tapped localized chip asks the English chip's goal (same steps). */
    @Test
    fun localizedChipsAskTheEnglishGoal() {
        val root = parseJson(java.io.File("../../../shared/panel-vectors/chips.json").readText()).jsonObject
        val maps = root["maps"]!!.jsonObject.mapValues { panelMapFromJson(it.value) }
        for (e in root["cases"]!!.jsonArray) {
            val o = e.jsonObject
            val label = o["label"]!!.jsonPrimitive.content
            val goal = o["goal"]!!.jsonPrimitive.content
            val chips = suggestionChips(maps.getValue(o["map"]!!.jsonPrimitive.content), emptyList())
            assertTrue("$label in $chips", Suggestion(label, goal) in chips)
            assertEquals(goal, goalFor(label, chips))
            for ((lang, w) in o["byLang"]!!.jsonObject) {
                val shown = w.jsonObject["shown"]!!.jsonPrimitive.content
                val local = chips.map { if (it.label == label) it.copy(label = shown) else it }
                assertEquals("$lang $shown", goal, goalFor(shown, chips + local))
            }
        }
    }
}
