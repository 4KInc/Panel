package com.heartlinmachado.panel.data

import java.io.File
import java.util.Base64
import java.util.UUID
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull

/**
 * The web app's "Export panel" file (apps/web/src/store/exportPanel.ts, format `panel.export` v1):
 * { format, version, name, map, tasks, recipes, corrections?, createdAt, updatedAt,
 *   photo: { type, base64 } }.
 */
const val EXPORT_FORMAT = "panel.export"
const val EXPORT_VERSION = 1

class NotAPanelFile : Exception("Not a Panel export file")

data class PanelExport(
    val name: String,
    val map: JsonObject,
    val tasks: JsonArray,
    val recipes: String,
    val corrections: JsonObject?,
    val createdAt: Long,
    val updatedAt: Long,
    val photoType: String,
    val photo: ByteArray,
    val note: String? = null,
)

fun parsePanelExport(text: String): PanelExport {
    val o = runCatching { Json.parseToJsonElement(text).jsonObject }.getOrElse { throw NotAPanelFile() }
    if (o["format"]?.jsonPrimitive?.contentOrNull != EXPORT_FORMAT ||
        o["version"]?.jsonPrimitive?.contentOrNull != EXPORT_VERSION.toString()
    ) throw NotAPanelFile()
    val photo = o["photo"]?.jsonObject ?: throw NotAPanelFile()
    val map = o["map"] as? JsonObject ?: throw NotAPanelFile()
    if (map["controls"] !is JsonArray) throw NotAPanelFile()
    return PanelExport(
        name = o["name"]?.jsonPrimitive?.contentOrNull ?: "Panel",
        map = map,
        tasks = o["tasks"] as? JsonArray ?: JsonArray(emptyList()),
        recipes = o["recipes"]?.jsonPrimitive?.contentOrNull ?: "ready",
        corrections = o["corrections"] as? JsonObject,
        createdAt = o["createdAt"]?.jsonPrimitive?.longOrNull ?: 0L,
        updatedAt = o["updatedAt"]?.jsonPrimitive?.longOrNull ?: 0L,
        photoType = photo["type"]?.jsonPrimitive?.contentOrNull ?: "image/jpeg",
        photo = Base64.getDecoder().decode(photo["base64"]?.jsonPrimitive?.content ?: throw NotAPanelFile()),
        note = o["note"]?.jsonPrimitive?.contentOrNull?.trim()?.ifEmpty { null },
    )
}

/** Save an imported panel: the photo as a file, the rest in Room, under a new id. */
suspend fun importPanel(dao: PanelDao, photosDir: File, e: PanelExport, now: Long): PanelEntity {
    val id = UUID.randomUUID().toString()
    photosDir.mkdirs()
    val file = File(photosDir, "$id.jpg").apply { writeBytes(e.photo) }
    val p =
        PanelEntity(
            id = id,
            name = e.name,
            mapJson = e.map.toString(),
            photoPath = file.absolutePath,
            photoType = e.photoType,
            tasksJson = e.tasks.toString(),
            // Recipes that failed or were still being written on the web: Ask composes from the
            // buttons (slower). Teach on Android can write them later.
            recipes = e.recipes,
            correctionsJson = e.corrections?.toString(),
            createdAt = if (e.createdAt > 0) e.createdAt else now,
            updatedAt = now,
            note = e.note,
        )
    dao.put(p)
    return p
}

/**
 * "Save as a file", as web `exportPanel`: one saved appliance with its photo embedded, format
 * `panel.export` v1, readable by [parsePanelExport] and by the web app. Written only where the
 * person chooses; nothing is uploaded. "Last time" stays on this phone and is not included.
 */
fun exportPanelJson(p: PanelEntity, photo: ByteArray): String {
    val body = buildMap<String, kotlinx.serialization.json.JsonElement> {
        put("format", JsonPrimitive(EXPORT_FORMAT))
        put("version", JsonPrimitive(EXPORT_VERSION))
        put("name", JsonPrimitive(p.name))
        put("map", Json.parseToJsonElement(p.mapJson))
        put("tasks", Json.parseToJsonElement(p.tasksJson))
        put("recipes", JsonPrimitive(p.recipes))
        p.correctionsJson?.let { put("corrections", Json.parseToJsonElement(it)) }
        p.note?.let { put("note", JsonPrimitive(it)) }
        put("createdAt", JsonPrimitive(p.createdAt))
        put("updatedAt", JsonPrimitive(p.updatedAt))
        put("photo", JsonObject(mapOf("type" to JsonPrimitive(p.photoType.ifEmpty { "image/jpeg" }), "base64" to JsonPrimitive(Base64.getEncoder().encodeToString(photo)))))
    }
    return JsonObject(body).toString()
}

/** "Kitchen microwave" → "kitchen-microwave.panel.json" (as web `exportFileName`). */
fun exportFileName(name: String): String {
    val slug = name.lowercase().replace(Regex("[^a-z0-9]+"), "-").trim('-')
    return "${slug.ifEmpty { "panel" }}.panel.json"
}
