@file:OptIn(com.google.firebase.ai.type.PublicPreviewAPI::class)

package com.heartlinmachado.panel.ai

import android.util.Log
import com.google.firebase.Firebase
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.InferenceSource
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.ai
import com.google.firebase.ai.ondevice.FirebaseAIOnDevice
import com.google.firebase.ai.ondevice.OnDeviceModelStatus
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.PublicPreviewAPI
import com.google.firebase.ai.type.ThinkingLevel
import com.google.firebase.ai.type.thinkingConfig
import com.google.firebase.ai.type.content
import com.google.firebase.ai.type.generationConfig
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.json.JsonObject

const val TAG = "PANEL"

/** The cloud model behind every Firebase AI Logic call (the same as the web app). */
const val CLOUD_MODEL = "gemini-3.8-flash"

/** On-device AI, as the Ask screen shows it. */
enum class DeviceState { CHECKING, DOWNLOADABLE, DOWNLOADING, WARMING, READY, UNAVAILABLE }

fun ranOnOf(source: InferenceSource?): RanOn =
    if (source == InferenceSource.ON_DEVICE) RanOn.DEVICE else RanOn.CLOUD

/**
 * Firebase AI Logic. Ask: PREFER_ON_DEVICE (nano on this phone); the cloud fallback and Teach:
 * ONLY_IN_CLOUD. Every reply's RanOn comes from response.inferenceSource.
 */
@OptIn(PublicPreviewAPI::class)
class PanelAi {
    private val ai = Firebase.ai(backend = GenerativeBackend.googleAI())
    private val _state = MutableStateFlow(DeviceState.CHECKING)
    val state: StateFlow<DeviceState> = _state
    @Volatile var warmUpMs: Long? = null
        private set

    private fun model(mode: InferenceMode, system: String?, schema: JsonObject?): GenerativeModel =
        ai.generativeModel(
            modelName = CLOUD_MODEL,
            generationConfig =
                generationConfig {
                    temperature = 0f
                    if (schema != null) {
                        responseMimeType = "application/json"
                        responseJsonSchema = toJsonSchema(schema)
                    }
                },
            systemInstruction = system?.let { content { text(it) } },
            onDeviceConfig = OnDeviceConfig(mode = mode, temperature = 0f),
        )

    /** Ask on the device (PREFER_ON_DEVICE): system and schema go in the prompt for nano. */
    val deviceCall = AskCall { system, prompt, schema ->
        val t = System.nanoTime()
        val r = model(InferenceMode.PREFER_ON_DEVICE, null, schema).generateContent(devicePrompt(system, prompt, schema))
        CallReply(r.text.orEmpty(), ranOnOf(r.inferenceSource), (System.nanoTime() - t) / 1_000_000)
    }

    /** Ask in the cloud: panel-core's system text and prompt unchanged, the schema enforced. */
    val cloudCall = AskCall { system, prompt, schema ->
        val t = System.nanoTime()
        val r = model(InferenceMode.ONLY_IN_CLOUD, system, schema).generateContent(prompt)
        CallReply(r.text.orEmpty(), ranOnOf(r.inferenceSource), (System.nanoTime() - t) / 1_000_000)
    }

    /**
     * Teach 1: photo (JPEG) → raw map JSON text. ONLY_IN_CLOUD, panel-core's MAP_PROMPT and
     * MAP_SCHEMA, thinking LOW, no sampling: the same call as the web app.
     */
    suspend fun mapPhoto(jpeg: ByteArray, prompt: String, schema: JsonObject): String {
        val model =
            ai.generativeModel(
                modelName = CLOUD_MODEL,
                generationConfig =
                    generationConfig {
                        temperature = 0f
                        topK = 1
                        responseMimeType = "application/json"
                        responseJsonSchema = toJsonSchema(schema)
                        thinkingConfig = thinkingConfig { thinkingLevel = ThinkingLevel.LOW }
                    },
                onDeviceConfig = OnDeviceConfig(mode = InferenceMode.ONLY_IN_CLOUD),
            )
        val r = model.generateContent(content { text(prompt); inlineData(jpeg, "image/jpeg") })
        return r.text.orEmpty()
    }

    /** Sideways photos: two small turned copies → which reads normally (JSON text), ONLY_IN_CLOUD. */
    suspend fun pickUpright(a: ByteArray, b: ByteArray, prompt: String, schema: JsonObject): String {
        val model =
            ai.generativeModel(
                modelName = CLOUD_MODEL,
                generationConfig =
                    generationConfig {
                        temperature = 0f
                        topK = 1
                        responseMimeType = "application/json"
                        responseJsonSchema = toJsonSchema(schema)
                        thinkingConfig = thinkingConfig { thinkingLevel = ThinkingLevel.LOW }
                    },
                onDeviceConfig = OnDeviceConfig(mode = InferenceMode.ONLY_IN_CLOUD),
            )
        val r = model.generateContent(content { text(prompt); text("A:"); inlineData(a, "image/jpeg"); text("B:"); inlineData(b, "image/jpeg") })
        return r.text.orEmpty()
    }

    /** Teach 3: the corrected map (text) → recipes, ONLY_IN_CLOUD, schema enforced (as on web). */
    val recipesCall: suspend (String, String, JsonObject) -> String = { system, prompt, schema ->
        model(InferenceMode.ONLY_IN_CLOUD, null, schema).generateContent("$system\n\n$prompt").text.orEmpty()
    }

    /** Check the model; load it into memory when available (a panel is open). */
    suspend fun refresh(warm: Boolean) {
        val st =
            try {
                FirebaseAIOnDevice.checkStatus()
            } catch (e: Throwable) {
                Log.w(TAG, "on-device status failed: ${e.javaClass.simpleName}")
                _state.value = DeviceState.UNAVAILABLE
                return
            }
        _state.value =
            when (st) {
                OnDeviceModelStatus.AVAILABLE -> if (warmUpMs != null) DeviceState.READY else DeviceState.WARMING
                OnDeviceModelStatus.DOWNLOADABLE -> DeviceState.DOWNLOADABLE
                OnDeviceModelStatus.DOWNLOADING -> DeviceState.DOWNLOADING
                else -> DeviceState.UNAVAILABLE
            }
        if (st == OnDeviceModelStatus.AVAILABLE && warm && warmUpMs == null) warmUp()
    }

    /** Pre-warm: load nano so the first Ask doesn't pay for it. Called when a panel opens. */
    suspend fun warmUp() {
        val t = System.nanoTime()
        try {
            model(InferenceMode.PREFER_ON_DEVICE, null, null).onDeviceExtension?.warmUp()
            warmUpMs = (System.nanoTime() - t) / 1_000_000
            Log.i(TAG, "warmUp ms=$warmUpMs")
            _state.value = DeviceState.READY
        } catch (e: Throwable) {
            Log.w(TAG, "warmUp failed: ${e.javaClass.simpleName}: ${e.message?.take(160)}")
            // Stays WARMING: Ask goes to the cloud (labelled) until nano answers.
        }
    }
}
