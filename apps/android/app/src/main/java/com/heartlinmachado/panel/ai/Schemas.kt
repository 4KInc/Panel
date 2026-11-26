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
    // A union with null (`["number", "null"]`) is the other type, nullable.
    val types = when (val t = o["type"]) {
        is JsonArray -> t.map { it.jsonPrimitive.content }
        is JsonPrimitive -> listOf(t.content)
        else -> emptyList()
    }
    val nullable = "null" in types
    val type = types.firstOrNull { it != "null" }
    val enum = (o["enum"] as? JsonArray)?.map { it.jsonPrimitive.content }
    return when (type) {
        "object" -> {
            val props = (o["properties"] as? JsonObject).orEmpty().mapValues { (_, v) -> toJsonSchema(v as JsonObject) }
            val required = (o["required"] as? JsonArray)?.map { it.jsonPrimitive.content }.orEmpty()
            JsonSchema.obj(props, props.keys.filter { it !in required }, null, nullable)
        }
        "array" ->
            JsonSchema.array(
                toJsonSchema(o["items"] as JsonObject),
                null,
                nullable,
                null,
                (o["minItems"] as? JsonPrimitive)?.intOrNull,
                (o["maxItems"] as? JsonPrimitive)?.intOrNull,
            )
        "string" -> if (enum != null) JsonSchema.enumeration(enum, null, nullable) else JsonSchema.string(null, nullable)
        "integer" -> JsonSchema.integer(null, nullable)
        "number" -> JsonSchema.double(null, nullable)
        "boolean" -> JsonSchema.boolean(null, nullable)
        else -> throw IllegalArgumentException("unsupported schema type $type")
    }
}

/**
 * The on-device prompt: the system text, then panel-core's prompt unchanged, then the reply format
 * (the schema as JSON), since nano can't be given a schema at run time.
 */
fun devicePrompt(system: String, prompt: String, schema: JsonObject): String =
    "$system\n\n$prompt\n\nReply with one JSON object only, no other text, matching this JSON Schema:\n$schema"
