package com.heartlinmachado.panel

import com.heartlinmachado.panel.ai.toJsonSchema
import com.heartlinmachado.panel.core.AskJson
import com.heartlinmachado.panel.core.MAP_SCHEMA
import com.heartlinmachado.panel.core.PanelMap
import com.heartlinmachado.panel.core.composeSchema
import com.heartlinmachado.panel.core.matchSchema
import com.heartlinmachado.panel.core.recipesSchema
import com.heartlinmachado.panel.teach.ProblemKind
import com.heartlinmachado.panel.teach.TeachProblem
import com.heartlinmachado.panel.teach.TeachServices
import com.heartlinmachado.panel.teach.learnPanel
import com.heartlinmachado.panel.teach.learnRecipes
import org.junit.Assert.assertFalse
import com.heartlinmachado.panel.core.needsSemantics
import com.heartlinmachado.panel.teach.learnSemantics
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class TeachTest {
    private val raw =
        """{"appliance":"microwave","display":{"currentValue":null,"unit":null},"controls":[
        {"id":"start","label":"Start","kind":"button","group":"start","function":"start","pressMode":"press",
         "holdSeconds":null,"holdFunction":null,"options":[],"isIconOnly":false,"confidence":0.9,
         "mergedOrUncertain":false,"box_2d":[100,100,200,300]}]}"""

    private fun services(
        map: suspend () -> String = { raw },
        recipes: AskJson = { _, _, _ -> """{"recipes":[]}""" },
        cloud: Boolean = true,
    ) = object : TeachServices {
        override suspend fun cloudEnabled() = cloud
        override fun online() = true
        override suspend fun mapPhoto(jpeg: ByteArray, prompt: String, schema: JsonObject) = map()
        override val recipesCall = recipes
    }

    private fun problem(f: suspend () -> Unit): ProblemKind =
        try {
            runBlocking { f() }
            fail("no problem thrown")
            throw Error()
        } catch (p: TeachProblem) {
            p.kind
        }

    @Test
    fun everyCoreSchemaConvertsIncludingNullableUnions() {
        val m = runBlocking { learnPanel(services(), ByteArray(1)) }
        for (s in listOf(MAP_SCHEMA, matchSchema(m), composeSchema(m), recipesSchema(m))) toJsonSchema(s as JsonObject)
    }

    private fun iconCtl(id: String, x: Int, kind: String = "button") =
        """{"id":"$id","printedText":"","language":"","meaning":"$id","icon":"$id icon","kind":"$kind","group":"time",
        "function":"$id","pressMode":"press","holdSeconds":null,"holdFunction":null,"options":[],"printedOptions":[],
        "isIconOnly":true,"confidence":0.9,"mergedOrUncertain":false,"box_2d":[100,$x,200,${x + 100}]}"""
    private val iconRaw = """{"appliance":"air fryer","display":null,"controls":[${iconCtl("up", 100, "arrow_up")},${iconCtl("down", 300, "arrow_down")},${iconCtl("go", 500)}]}"""

    @Test
    fun aSecondLookAddsMissedControlsOnIconPanels() {
        val extra = """{"appliance":"air fryer","display":null,"controls":[${iconCtl("again", 100)},${iconCtl("keep_warm", 700)}]}"""
        val prompts = ArrayList<String>()
        var added = -1
        val s = object : TeachServices {
            override suspend fun cloudEnabled() = true
            override fun online() = true
            override suspend fun mapPhoto(jpeg: ByteArray, prompt: String, schema: JsonObject): String {
                prompts.add(prompt)
                return if (prompts.size == 1) iconRaw else extra
            }
            override val recipesCall: AskJson = { _, _, _ -> """{"recipes":[]}""" }
        }
        val m = runBlocking { learnPanel(s, ByteArray(1), onAdded = { added = it }) }
        assertEquals(listOf("up", "down", "go", "keep_warm"), m.controls.map { it.id })
        assertEquals(1, added)
        assertTrue(prompts[1].contains("NOT in that list"))
        // A failing second look keeps the first map.
        var n = 0
        val failing = object : TeachServices {
            override suspend fun cloudEnabled() = true
            override fun online() = true
            override suspend fun mapPhoto(jpeg: ByteArray, prompt: String, schema: JsonObject): String =
                if (n++ == 0) iconRaw else throw IllegalStateException("503")
            override val recipesCall: AskJson = { _, _, _ -> """{"recipes":[]}""" }
        }
        assertEquals(3, runBlocking { learnPanel(failing, ByteArray(1)) }.controls.size)
    }

    @Test
    fun aSidewaysPhotoIsTurnedUprightWithItsBoxes() {
        val side = raw.replace("\"appliance\":\"microwave\"", "\"appliance\":\"microwave\",\"upright\":90")
        val up = byteArrayOf(9, 9)
        var shown: ByteArray? = null
        val turned = ArrayList<Int>()
        val m = runBlocking {
            learnPanel(services(map = { side }), ByteArray(1), onRotated = { shown = it }, rotate = { _, d -> turned.add(d); up })
        }
        assertEquals(listOf(90), turned)
        assertTrue(shown === up)
        assertEquals(null, m.upright)
        // box_2d [100,100,200,300] → x 0.1 y 0.1 w 0.2 h 0.1; turned clockwise → x 0.8 y 0.1 w 0.1 h 0.2.
        assertEquals(com.heartlinmachado.panel.core.Box(0.8, 0.1, 0.1, 0.2), m.controls[0].box)
        // An upright photo is left alone.
        runBlocking { learnPanel(services(), ByteArray(1), rotate = { _, _ -> fail(); up }) }
    }

    @Test
    fun aSidewaysPhotoIsTurnedTheWayThePickSays() {
        val side = raw.replace("\"appliance\":\"microwave\"", "\"appliance\":\"microwave\",\"textTop\":\"left\"")
        val small = byteArrayOf(7)
        fun run(pick: suspend () -> String?): List<Int> {
            val turned = ArrayList<Int>()
            val s = object : TeachServices {
                override suspend fun cloudEnabled() = true
                override fun online() = true
                override suspend fun mapPhoto(jpeg: ByteArray, prompt: String, schema: JsonObject) = side
                override val recipesCall: AskJson = { _, _, _ -> """{"recipes":[]}""" }
                override suspend fun pickUpright(a: ByteArray, b: ByteArray, prompt: String, schema: JsonObject) = pick()
            }
            val m = runBlocking {
                learnPanel(s, ByteArray(1), shrink = { small }, rotate = { p, d -> if (p !== small) turned.add(d); p })
            }
            if (turned == listOf(270)) {
                // box_2d [100,100,200,300] → x 0.1 y 0.1 w 0.2 h 0.1; turned 270° → x 0.1 y 0.7 w 0.1 h 0.2.
                assertEquals(com.heartlinmachado.panel.core.Box(0.1, 0.7, 0.1, 0.2), m.controls[0].box)
            }
            return turned
        }
        // textTop "left" says 90; the pick says B (270) and wins.
        assertEquals(listOf(270), run { """{"upright":"B"}""" })
        // A failed or unreadable pick keeps the Scan's turn.
        assertEquals(listOf(90), run { throw IllegalStateException("503") })
        assertEquals(listOf(90), run { "nonsense" })
        assertEquals(listOf(90), run { null })
    }

    @Test
    fun mapReadsTheRawMap() {
        val m = runBlocking { learnPanel(services(), ByteArray(1)) }
        assertEquals(listOf("start"), m.controls.map { it.id })
        assertEquals(0.1, m.controls[0].box.y, 1e-9) // box_2d [ymin, xmin, ymax, xmax] → fractions
    }

    @Test
    fun killSwitchOffPausesWithoutACall() {
        assertEquals(ProblemKind.PAUSED, problem { learnPanel(services(map = { fail(); "" }, cloud = false), ByteArray(1)) })
    }

    @Test
    fun aSlowMapIsRetriedOnceThenSaysTimeout() {
        val calls = AtomicInteger()
        var retried = false
        val kind = problem { learnPanel(services(map = { calls.incrementAndGet(); delay(5_000); raw }), ByteArray(1), timeoutMs = 100, onRetry = { retried = true }) }
        assertEquals(ProblemKind.TIMEOUT, kind)
        assertEquals(2, calls.get())
        assertTrue(retried)
    }

    @Test
    fun noButtonsIsUnclear() {
        val empty = """{"appliance":"x","display":{"currentValue":null,"unit":null},"controls":[]}"""
        assertEquals(ProblemKind.UNCLEAR, problem { learnPanel(services(map = { empty }), ByteArray(1)) })
    }

    private val map: PanelMap by lazy { runBlocking { learnPanel(services(), ByteArray(1)) } }

    private fun recipe(id: String) =
        """{"recipes":[{"id":"$id","goal":"start $id","params":[],"options":[],"steps":[{"action":"press","controlId":"start"}]}]}"""

    @Test
    fun recipesRunInThreePartsInParallelAndEachPartIsSaved() = runBlocking {
        val inFlight = AtomicInteger()
        var most = 0
        val parts = mutableListOf<Int>()
        val n = AtomicInteger()
        val r = learnRecipes(services(recipes = { _, _, _ ->
            val now = inFlight.incrementAndGet()
            synchronized(this@TeachTest) { most = maxOf(most, now) }
            delay(200)
            inFlight.decrementAndGet()
            recipe("r${n.incrementAndGet()}")
        }), map, emptyList()) { m -> parts.add(m.recipes.size) }
        assertEquals(3, most)
        assertEquals(3, parts.size)
        assertEquals(3, r.recipes.count { it.id.startsWith("r") })
    }

    @Test
    fun oneFailingPartKeepsTheOthers() = runBlocking {
        val n = AtomicInteger()
        val r = learnRecipes(services(recipes = { _, prompt, _ ->
            if (prompt.contains("programs", ignoreCase = true) && prompt.contains("This part covers")) throw RuntimeException("503")
            recipe("r${n.incrementAndGet()}")
        }), map, emptyList(), timeoutMs = 500)
        assertTrue(r.recipes.isNotEmpty())
    }

    @Test
    fun everyPartFailingIsAProblem() {
        val kind = problem { learnRecipes(services(recipes = { _, _, _ -> throw RuntimeException("503 deadline") }), map, emptyList(), timeoutMs = 200) }
        assertEquals(ProblemKind.TIMEOUT, kind)
    }

    /** web semantics.test.ts: one text-only call, never past the kill switch, failure keeps the map. */
    @Test
    fun semanticsAreOneTextCallAndNeverBlockTheRecipes() = runBlocking {
        val old = map.copy(semantics = null)
        val id = old.controls.first().id
        val prompts = mutableListOf<String>()
        val reply = """{"programWord":"program","usualJobs":[{"job":"keep warm","kind":"action"},{"job":"bake","kind":"action"},{"job":"delay start","kind":"action"}],"genericGoals":["bake some bread"],"controls":[{"id":"$id","target":"baking","aliases":["start it","bake now"],"roles":["start"],"offOptions":[],"optionAliases":[],"noun":"button"}]}"""
        val m = learnSemantics(services(recipes = { system, prompt, _ -> prompts.add(system + prompt); reply }), old)
        // Three runs, one at a time, merged two of three.
        assertEquals(3, prompts.size)
        assertTrue(prompts[0].contains("For each control above"))
        assertEquals(listOf("start it", "bake now"), m.controls.first().aliases)
        assertEquals(listOf("keep warm", "bake", "delay start"), m.usualJobs)
        assertFalse(needsSemantics(m))
        // Already learned: never again, unless the person asks.
        learnSemantics(services(recipes = { _, _, _ -> fail("no call expected"); "" }), m)
        var again = 0
        learnSemantics(services(recipes = { _, _, _ -> again++; reply }), m, force = true)
        assertEquals(3, again)
        // A run with a food as a usual job is asked again once.
        val food = reply.replace("""{"job":"bake","kind":"action"}""", """{"job":"bread","kind":"food"}""")
        val replies = mutableListOf(food, reply, reply, reply)
        var asked = 0
        val f = learnSemantics(services(recipes = { _, _, _ -> asked++; replies.removeAt(0) }), old)
        assertEquals(4, asked)
        assertEquals(listOf("keep warm", "bake", "delay start"), f.usualJobs)
        // Kill switch off: nothing sent.
        assertEquals(ProblemKind.PAUSED, problem { learnSemantics(services(cloud = false, recipes = { _, _, _ -> fail("no call expected"); "" }), old) })
        // A failed call never stops the recipes, and the map keeps its meanings.
        val r = learnRecipes(services(recipes = { _, p, _ -> if (p.contains("For each control above")) throw RuntimeException("503") else recipe("r1") }), old, emptyList())
        assertTrue(needsSemantics(r))
        assertTrue(r.recipes.isNotEmpty())
    }
}
