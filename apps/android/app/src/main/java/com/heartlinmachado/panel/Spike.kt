package com.heartlinmachado.panel

import android.util.Log
import com.google.firebase.Firebase
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.ai
import com.google.firebase.ai.ondevice.FirebaseAIOnDevice
import com.google.firebase.ai.ondevice.OnDeviceModelStatus
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.PublicPreviewAPI
import com.google.mlkit.genai.prompt.Generation

const val TAG = "PANEL"

/** The cloud model behind every Firebase AI Logic call (same as the web app). */
const val CLOUD_MODEL = "gemini-3.8-flash"

/**
 * 6a compatibility spike: does firebase-ai-ondevice (16.0.0-beta08, which pulls ML Kit genai-prompt
 * 1.0.0-beta5) answer on device on this phone? One prompt per mode; logs inferenceSource.
 */
@OptIn(PublicPreviewAPI::class)
suspend fun runSpike(log: (String) -> Unit) {
    fun out(s: String) {
        Log.i(TAG, s)
        log(s)
    }
    out("SPIKE start")
    try {
        val st = FirebaseAIOnDevice.checkStatus()
        val name =
            when (st) {
                OnDeviceModelStatus.AVAILABLE -> "AVAILABLE"
                OnDeviceModelStatus.DOWNLOADABLE -> "DOWNLOADABLE"
                OnDeviceModelStatus.DOWNLOADING -> "DOWNLOADING"
                OnDeviceModelStatus.UNAVAILABLE -> "UNAVAILABLE"
                else -> st.toString()
            }
        out("SPIKE firebase on-device status=$name")
    } catch (e: Throwable) {
        out("SPIKE firebase on-device status ERROR ${e.javaClass.simpleName}: ${e.message}")
    }
    try {
        val ml = Generation.getClient()
        out("SPIKE mlkit status=${ml.checkStatus()} baseModel=${ml.getBaseModelName()}")
    } catch (e: Throwable) {
        out("SPIKE mlkit ERROR ${e.javaClass.simpleName}: ${e.message}")
    }
    val prompt =
        "A microwave has these buttons: Cook Time, 1, 3, 0, Start. " +
            "List the buttons to press, in order, to cook for 1 minute 30 seconds. Answer briefly."
    for ((label, mode) in listOf(
        "PREFER_ON_DEVICE" to InferenceMode.PREFER_ON_DEVICE,
        "ONLY_ON_DEVICE" to InferenceMode.ONLY_ON_DEVICE,
        "ONLY_IN_CLOUD" to InferenceMode.ONLY_IN_CLOUD,
    )) {
        val t = System.nanoTime()
        try {
            val model =
                Firebase.ai(backend = GenerativeBackend.googleAI())
                    .generativeModel(
                        modelName = CLOUD_MODEL,
                        onDeviceConfig = OnDeviceConfig(mode = mode),
                    )
            val r = model.generateContent(prompt)
            val ms = (System.nanoTime() - t) / 1_000_000
            out("SPIKE mode=$label inferenceSource=${r.inferenceSource} ms=$ms text=${r.text?.take(120)?.replace('\n', ' ')}")
        } catch (e: Throwable) {
            val ms = (System.nanoTime() - t) / 1_000_000
            out("SPIKE mode=$label ERROR after ${ms}ms ${e.javaClass.name}: ${e.message?.take(300)}")
        }
    }
    out("SPIKE done")
}
