package com.heartlinmachado.panel.ai

import com.google.firebase.ai.type.JsonSchema
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonPrimitive

/**
 * panel-core's schemas are plain JSON Schema objects (type, properties, required, items, enum,
 * minItems, maxItems). Firebase AI Logic for Android takes a typed JsonSchema; this builds one.
 * Used for cloud calls (responseJsonSchema). On device the schema can't be enforced (ML Kit only
 * constrains compile-time @Generable types), so it is also written into the prompt (devicePrompt).
 */
fun toJsonSchema(o: JsonObject): JsonSchema<*> {
    val type = o["type"]?.jsonPrimitive?.contentOrNull
    val enum = (o["enum"] as? JsonArray)?.map { it.jsonPrimitive.content }
    return when (type) {
        "object" -> {
            val props = (o["properties"] as? JsonObject).orEmpty().mapValues { (_, v) -> toJsonSchema(v as JsonObject) }
            val required = (o["required"] as? JsonArray)?.map { it.jsonPrimitive.content }.orEmpty()
            JsonSchema.obj(props, props.keys.filter { it !in required })
        }
        "array" ->
            JsonSchema.array(
                toJsonSchema(o["items"] as JsonObject),
                null,
                false,
                null,
                (o["minItems"] as? JsonPrimitive)?.intOrNull,
                (o["maxItems"] as? JsonPrimitive)?.intOrNull,
            )
        "string" -> if (enum != null) JsonSchema.enumeration(enum) else JsonSchema.string()
        "integer" -> JsonSchema.integer()
        "number" -> JsonSchema.double()
        "boolean" -> JsonSchema.boolean()
        else -> throw IllegalArgumentException("unsupported schema type $type")
    }
}

/**
 * The on-device prompt: the system text, then panel-core's prompt unchanged, then the reply format
 * (the schema as JSON), since nano can't be given a schema at run time.
 */
fun devicePrompt(system: String, prompt: String, schema: JsonObject): String =
    "$system\n\n$prompt\n\nReply with one JSON object only, no other text, matching this JSON Schema:\n$schema"
