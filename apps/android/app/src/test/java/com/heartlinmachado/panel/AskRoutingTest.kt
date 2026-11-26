package com.heartlinmachado.panel

import com.heartlinmachado.panel.ai.AskCall
import com.heartlinmachado.panel.ai.CallReply
import com.heartlinmachado.panel.ai.RanOn
import com.heartlinmachado.panel.ai.answeredWhere
import com.heartlinmachado.panel.ask.AskEnv
import com.heartlinmachado.panel.ask.AskLimits
import com.heartlinmachado.panel.ask.AskPath
import com.heartlinmachado.panel.ask.AskProblem
import com.heartlinmachado.panel.ask.AskProblemKind
import com.heartlinmachado.panel.ask.askPanel
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class AskRoutingTest {
    private val schema = JsonObject(emptyMap())

    private fun env(
        call: AskCall,
        cloud: AskCall? = AskCall { _, _, _ -> CallReply("cloud", RanOn.CLOUD, 5) },
        ready: Boolean = true,
        loading: Boolean = false,
        deviceOnly: Boolean = false,
        online: Boolean = true,
        cloudEnabled: Boolean = true,
    ) = object : AskEnv {
        override val call = call
        override val cloudCall = cloud
        override fun deviceOnly() = deviceOnly
        override fun deviceReady() = ready
        override fun deviceLoading() = loading
        override fun online() = online
        override suspend fun cloudEnabled() = cloudEnabled
    }

    private val fast = AskLimits(callMs = 200, totalMs = 500, cloudCallMs = 200, cloudTotalMs = 500)

    @Test
    fun preferOnDeviceThatRanInTheCloudIsLabelledAnsweredOnline() = runBlocking {
        // The PREFER_ON_DEVICE call (env.call) was routed to the cloud by the SDK: its response
        // says IN_CLOUD, so the label must say online, though the device path was requested.
        val e = env(AskCall { _, _, _ -> CallReply("{}", RanOn.CLOUD, 40) })
        val r = askPanel(e, fast) { ask -> ask("s", "p", schema) }
        assertEquals(AskPath.DEVICE, r.path)
        assertEquals(RanOn.CLOUD, r.ranOn)
        assertEquals(R.string.where_online, answeredWhere(r.ranOn))
    }

    @Test
    fun onDeviceRepliesAreLabelledOnThisDevice() = runBlocking {
        val r = askPanel(env(AskCall { _, _, _ -> CallReply("{}", RanOn.DEVICE, 30) }), fast) { ask ->
            ask("s", "p", schema)
            ask("s", "p2", schema)
        }
        assertEquals(RanOn.DEVICE, r.ranOn)
        assertEquals(R.string.where_device, answeredWhere(r.ranOn))
        assertEquals(60L, r.latencyMs)
    }

    @Test
    fun oneCloudCallAmongDeviceCallsMakesItOnline() = runBlocking {
        var n = 0
        val call = AskCall { _, _, _ -> CallReply("{}", if (n++ == 0) RanOn.DEVICE else RanOn.CLOUD, 10) }
        val r = askPanel(env(call), fast) { ask ->
            ask("s", "a", schema)
            ask("s", "b", schema)
        }
        assertEquals(R.string.where_online, answeredWhere(r.ranOn))
    }

    @Test
    fun noModelCallIsOnThisDevice() = runBlocking {
        val r = askPanel(env(AskCall { _, _, _ -> fail(); throw Error() }), fast) { "rules only" }
        assertNull(r.ranOn)
        assertEquals(R.string.where_device, answeredWhere(r.ranOn))
    }

    @Test
    fun aStalledDeviceCallFallsBackToTheCloudLabelledOnline() = runBlocking {
        val r = askPanel(env(AskCall { _, _, _ -> awaitCancellation() }), fast) { ask -> ask("s", "p", schema) }
        assertEquals(AskPath.CLOUD_AFTER_TIMEOUT, r.path)
        assertEquals("cloud", r.answer)
        assertEquals(R.string.where_online, answeredWhere(r.ranOn))
    }

    @Test
    fun aStallWithDeviceOnlyRetriesOnTheDeviceThenSaysSlow() = runBlocking {
        var calls = 0
        val e = env(AskCall { _, _, _ -> calls++; awaitCancellation() }, deviceOnly = true)
        try {
            askPanel(e, fast) { ask -> ask("s", "p", schema) }
            fail()
        } catch (p: AskProblem) {
            assertEquals(AskProblemKind.SLOW, p.kind)
        }
        assertEquals(2, calls)
    }

    @Test
    fun loadingThatDoesntFinishWaitsThenGoesToTheCloud() = runBlocking {
        var device = 0
        val waits = mutableListOf<Boolean>()
        val t = System.nanoTime()
        val r = askPanel(
            env(AskCall { _, _, _ -> device++; CallReply("d", RanOn.DEVICE, 1) }, ready = false, loading = true),
            fast.copy(readyWaitMs = 300, onWaiting = { waits.add(it) }),
        ) { ask -> ask("s", "p", schema) }
        assertTrue((System.nanoTime() - t) / 1_000_000 >= 280)
        assertEquals(listOf(true, false), waits)
        assertEquals(0, device)
        assertEquals(AskPath.CLOUD, r.path)
        assertEquals(R.string.where_online, answeredWhere(r.ranOn))
    }

    @Test
    fun loadingThatFinishesWithinTheWaitAnswersOnTheDevice() = runBlocking {
        val t0 = System.nanoTime()
        val ready = { (System.nanoTime() - t0) / 1_000_000 > 250 }
        val e = object : AskEnv {
            override val call = AskCall { _, _, _ -> CallReply("d", RanOn.DEVICE, 1) }
            override val cloudCall: AskCall? = AskCall { _, _, _ -> fail(); throw Error() }
            override fun deviceOnly() = false
            override fun deviceReady() = ready()
            override fun deviceLoading() = !ready()
            override fun online() = true
            override suspend fun cloudEnabled() = true
        }
        val r = askPanel(e, fast) { ask -> ask("s", "p", schema) }
        assertEquals(AskPath.DEVICE, r.path)
        assertEquals(R.string.where_device, answeredWhere(r.ranOn))
    }

    @Test
    fun notLoadingGoesStraightToTheCloudWithoutWaiting() = runBlocking {
        val waits = mutableListOf<Boolean>()
        val r = askPanel(env(AskCall { _, _, _ -> fail(); throw Error() }, ready = false, loading = false), fast.copy(onWaiting = { waits.add(it) })) {
            ask -> ask("s", "p", schema)
        }
        assertEquals(emptyList<Boolean>(), waits)
        assertEquals(AskPath.CLOUD, r.path)
    }

    @Test
    fun deviceOnlyWhileLoadingSaysWarming() = runBlocking {
        for ((loading, kind) in listOf(true to AskProblemKind.WARMING, false to AskProblemKind.DEVICE_ONLY)) {
            try {
                askPanel(env(AskCall { _, _, _ -> fail(); throw Error() }, ready = false, loading = loading, deviceOnly = true), fast.copy(readyWaitMs = 50)) { "x" }
                fail()
            } catch (p: AskProblem) {
                assertEquals(kind, p.kind)
            }
        }
    }

    @Test
    fun notReadyOfflineOrPausedIsACalmNote() = runBlocking {
        for ((e, kind) in listOf(
            env(AskCall { _, _, _ -> throw Error() }, ready = false, online = false) to AskProblemKind.NEEDS_AI,
            env(AskCall { _, _, _ -> throw Error() }, ready = false, cloudEnabled = false) to AskProblemKind.PAUSED,
        )) {
            try {
                askPanel(e, fast) { ask -> ask("s", "p", schema) }
                fail()
            } catch (p: AskProblem) {
                assertEquals(kind, p.kind)
            }
        }
    }

    @Test
    fun aKillSwitchOffStallRetriesOnTheDevice() = runBlocking {
        var n = 0
        val call = AskCall { _, _, _ -> if (n++ == 0) awaitCancellation() else CallReply("ok", RanOn.DEVICE, 3) }
        val r = askPanel(env(call, cloudEnabled = false), fast) { ask -> ask("s", "p", schema) }
        assertEquals(AskPath.DEVICE_RETRY, r.path)
        assertEquals(R.string.where_device, answeredWhere(r.ranOn))
    }

    @Test
    fun cloudRefusedBeforeTheDeviceIsReadyIsCalm() = runBlocking {
        val refused = AskCall { _, _, _ -> throw RuntimeException("Firebase App Check token is invalid (403)") }
        try {
            askPanel(env(AskCall { _, _, _ -> throw Error("not used") }, cloud = refused, ready = false), fast) { ask -> ask("s", "p", schema) }
            fail()
        } catch (e: AskProblem) {
            assertEquals(AskProblemKind.CLOUD_REFUSED, e.kind)
        }
    }

    @Test
    fun onDeviceStillAnswersWhenTheCloudWouldRefuse() = runBlocking {
        val refused = AskCall { _, _, _ -> throw RuntimeException("PERMISSION_DENIED") }
        val r = askPanel(env(AskCall { _, _, _ -> CallReply("{}", RanOn.DEVICE, 20) }, cloud = refused), fast) { ask -> ask("s", "p", schema) }
        assertEquals(R.string.where_device, answeredWhere(r.ranOn))
    }
}
