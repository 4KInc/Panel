package com.heartlinmachado.panel

import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.heartlinmachado.panel.ai.AskCall
import com.heartlinmachado.panel.ai.CallReply
import com.heartlinmachado.panel.ai.RanOn
import com.heartlinmachado.panel.ask.AskEnv
import com.heartlinmachado.panel.ask.AskPath
import com.heartlinmachado.panel.ask.AskUi
import com.heartlinmachado.panel.ask.askPanel
import com.heartlinmachado.panel.core.answerGoal
import com.heartlinmachado.panel.core.parsePanelMap
import com.heartlinmachado.panel.ui.AnswerView
import com.heartlinmachado.panel.ui.PanelTheme
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * The label comes from the response's inferenceSource, never the requested mode: the PREFER_ON_DEVICE
 * call (env.call, the device path) reports IN_CLOUD, so the screen says "Answered online".
 */
@RunWith(AndroidJUnit4::class)
class AnsweredWhereUiTest {
    @get:Rule val compose = createComposeRule()

    private val map =
        parsePanelMap(
            """{"appliance":"microwave","display":{"currentValue":null,"unit":null},
            "controls":[
              {"id":"cook_time","label":"Cook Time","kind":"button","group":"time","function":"set cook time","box":{"x":0.1,"y":0.1,"w":0.2,"h":0.1}},
              {"id":"start","label":"Start","kind":"button","group":"start","function":"start","box":{"x":0.1,"y":0.5,"w":0.2,"h":0.1}}],
            "recipes":[{"id":"quick","goal":"start cooking","params":[],"options":[],
              "steps":[{"action":"press","controlId":"start"}]}]}""",
        )

    private fun env(source: RanOn) =
        object : AskEnv {
            // PREFER_ON_DEVICE: what the SDK reports is the only thing that sets the label.
            override val call = AskCall { _, _, _ -> CallReply("""{"recipeId":"quick"}""", source, 50) }
            override val cloudCall: AskCall? = null
            override fun deviceOnly() = false
            override fun deviceReady() = true
            override fun deviceLoading() = false
            override fun online() = true
            override suspend fun cloudEnabled() = true
        }

    private fun show(source: RanOn) {
        val r = runBlocking { askPanel(env(source)) { json -> answerGoal(map, "start cooking", json) } }
        assertEquals(AskPath.DEVICE, r.path)
        compose.setContent { PanelTheme { AnswerView("Test microwave", map, null, AskUi.Done("start cooking", r), onChoose = { _, _ -> }) } }
    }

    @Test
    fun preferOnDeviceAnsweredInTheCloudShowsAnsweredOnline() {
        show(RanOn.CLOUD)
        compose.onNodeWithTag("where").assertTextContains("Answered online", substring = true)
        compose.onNodeWithText("Press Start", substring = true).assertExists()
    }

    @Test
    fun onDeviceShowsOnThisDevice() {
        show(RanOn.DEVICE)
        compose.onNodeWithTag("where").assertTextContains("Instant · offline-ready", substring = true)
    }
}
