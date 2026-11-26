package com.heartlinmachado.panel.ai

import com.heartlinmachado.panel.R
import kotlinx.serialization.json.JsonObject

/** Where one model call actually ran: always taken from the response's inferenceSource. */
enum class RanOn { DEVICE, CLOUD }

/** One model call's reply: the text, where it really ran, and how long it took. */
data class CallReply(val text: String, val ranOn: RanOn, val ms: Long)

/** One JSON model call (system, prompt, schema) → reply. */
fun interface AskCall {
    suspend fun call(system: String, prompt: String, schema: JsonObject): CallReply
}

/** The label under every answer (a string id). Only a call that really ran in the cloud makes it "online". */
fun answeredWhere(ranOn: RanOn?): Int =
    if (ranOn == RanOn.CLOUD) R.string.where_online else R.string.where_device
