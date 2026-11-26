package com.heartlinmachado.panel.teach

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import androidx.exifinterface.media.ExifInterface
import com.heartlinmachado.panel.core.AskJson
import com.heartlinmachado.panel.core.MAP_PROMPT
import com.heartlinmachado.panel.core.MAP_SCHEMA
import com.heartlinmachado.panel.core.PanelMap
import com.heartlinmachado.panel.core.RECIPE_PARTS
import com.heartlinmachado.panel.core.RecipePart
import com.heartlinmachado.panel.core.fromRawMap
import com.heartlinmachado.panel.core.mergeMissing
import com.heartlinmachado.panel.core.mergeRecipeParts
import com.heartlinmachado.panel.core.missingPrompt
import com.heartlinmachado.panel.core.needsSecondPass
import com.heartlinmachado.panel.core.parseJson
import com.heartlinmachado.panel.core.tasksForPart
import com.heartlinmachado.panel.core.writeRecipes
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonObject

/**
 * Teach on Android, the same as the web app (apps/web/src/teach/learn.ts): Teach 1 (photo → map,
 * kill switch first, 45 s, one retry) and Teach 3 (recipes in 3 parallel parts, 60 s each, one retry
 * each; each part saved as it lands). Failures are calm TeachProblems, never raw errors.
 */
const val MAP_TIMEOUT_MS = 45_000L
const val RECIPES_TIMEOUT_MS = 60_000L
const val PHOTO_MAX = 1536
/** The second look's own limit: it only adds, so a slow one is dropped, never retried. */
const val MISSING_TIMEOUT_MS = 30_000L

enum class ProblemKind { PAUSED, OFFLINE, TIMEOUT, UNCLEAR, APPCHECK, OTHER }

class TeachProblem(val kind: ProblemKind, cause: Throwable? = null) : Exception(kind.name, cause)

val PROBLEM_COPY: Map<ProblemKind, Pair<String, String>> =
    mapOf(
        ProblemKind.PAUSED to ("Scanning new appliances is paused right now" to "Your saved panels still work. Please try again later."),
        ProblemKind.APPCHECK to ("Cloud features unavailable right now" to "Scanning a new appliance needs the cloud, which isn't available right now. Your saved panels still work, and questions are answered on this phone. Your photo is kept, so you can try again later."),
        ProblemKind.OFFLINE to ("You seem to be offline" to "Scanning a new appliance needs the internet. Your photo is kept, so you can try again when you're back online. Your saved panels still work."),
        ProblemKind.TIMEOUT to ("Let's try another photo" to "That took too long. A clearer photo usually helps."),
        ProblemKind.UNCLEAR to ("Let's try another photo" to "I couldn't find the buttons in this photo."),
        ProblemKind.OTHER to ("Something went wrong while scanning this appliance" to "Your photo is kept, so you can try again. Your saved panels still work."),
    )

val PHOTO_TIPS = listOf(
    "Stand straight in front of the buttons.",
    "Fill the photo with the panel.",
    "Turn on a light and avoid glare.",
    "Hold the phone still.",
)

/** Sort an error into a calm kind (as on web). */
fun classifyProblem(e: Throwable?, online: Boolean): ProblemKind {
    if (e is TeachProblem) return e.kind
    if (e is TimeoutCancellationException) return ProblemKind.TIMEOUT
    val m = "${e?.javaClass?.simpleName} ${e?.message}"
    return when {
        Regex("app.?check|appcheck|\\b401\\b|\\b403\\b|unauthenticated|permission", RegexOption.IGNORE_CASE).containsMatchIn(m) -> ProblemKind.APPCHECK
        !online || Regex("network|offline|unknownhost|connect", RegexOption.IGNORE_CASE).containsMatchIn(m) -> ProblemKind.OFFLINE
        Regex("timeout|timed out|deadline|\\b503\\b|\\b504\\b", RegexOption.IGNORE_CASE).containsMatchIn(m) -> ProblemKind.TIMEOUT
        else -> ProblemKind.OTHER
    }
}

/** What Teach needs from the outside (faked in tests). */
interface TeachServices {
    suspend fun cloudEnabled(): Boolean
    fun online(): Boolean
    /** One map call: JPEG → raw map JSON text. */
    suspend fun mapPhoto(jpeg: ByteArray, prompt: String, schema: JsonObject): String
    /** One recipes call (system, prompt, schema) → JSON text. */
    val recipesCall: AskJson
}

private val strip = Regex("^```(?:json)?\\s*|\\s*```$")

/** Kill switch → map call with a 45 s limit and one retry (only slow or unclear answers). */
suspend fun learnPanel(
    s: TeachServices,
    jpeg: ByteArray,
    timeoutMs: Long = MAP_TIMEOUT_MS,
    onRetry: () -> Unit = {},
    onChecking: () -> Unit = {},
    onAdded: (Int) -> Unit = {},
): PanelMap {
    if (!s.cloudEnabled()) throw TeachProblem(ProblemKind.PAUSED)
    var last: Throwable? = null
    for (attempt in 1..2) {
        if (attempt == 2) onRetry()
        try {
            val text = withTimeout(timeoutMs) { s.mapPhoto(jpeg, MAP_PROMPT, MAP_SCHEMA) }
            val map = fromRawMap(parseJson(text.replace(strip, "")) as JsonObject)
            if (map.controls.isEmpty()) throw TeachProblem(ProblemKind.UNCLEAR)
            return secondLook(s, jpeg, map, onChecking, onAdded)
        } catch (e: TimeoutCancellationException) {
            last = e
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            last = e
            val kind = classifyProblem(e, s.online())
            if (kind != ProblemKind.TIMEOUT && kind != ProblemKind.UNCLEAR && kind != ProblemKind.OTHER) break
        }
    }
    throw last as? TeachProblem ?: TeachProblem(classifyProblem(last, s.online()), last)
}

/**
 * A dense or icon-heavy panel gets a second look for missed controls, behind the same kill switch
 * (as on web). It only adds: on any failure the first map is kept as it is.
 */
suspend fun secondLook(
    s: TeachServices,
    jpeg: ByteArray,
    map: PanelMap,
    onChecking: () -> Unit = {},
    onAdded: (Int) -> Unit = {},
): PanelMap {
    if (!needsSecondPass(map)) return map
    onChecking()
    return try {
        if (!s.cloudEnabled()) return map
        val text = withTimeout(MISSING_TIMEOUT_MS) { s.mapPhoto(jpeg, missingPrompt(map), MAP_SCHEMA) }
        val (merged, added) = mergeMissing(map, fromRawMap(parseJson(text.replace(strip, "")) as JsonObject))
        onAdded(added)
        merged
    } catch (e: TimeoutCancellationException) {
        onAdded(0)
        map
    } catch (e: CancellationException) {
        throw e
    } catch (e: Throwable) {
        onAdded(0)
        map
    }
}

/**
 * Teach 3 in the background: 3 parts in parallel, each 60 s with one retry; [onPart] gets the recipes
 * so far each time a part lands. Throws only if every part failed (the panel then keeps no recipes
 * and they're tried again on the next open).
 */
suspend fun learnRecipes(
    s: TeachServices,
    map: PanelMap,
    tasks: List<String>,
    timeoutMs: Long = RECIPES_TIMEOUT_MS,
    onPart: suspend (PanelMap) -> Unit = {},
): PanelMap {
    if (!s.cloudEnabled()) throw TeachProblem(ProblemKind.PAUSED)
    val lock = Mutex()
    val landed = arrayOfNulls<PanelMap>(RECIPE_PARTS.size)
    suspend fun part(p: RecipePart): PanelMap {
        var last: Throwable? = null
        for (attempt in 1..2) {
            try {
                return withTimeout(timeoutMs) { writeRecipes(map, s.recipesCall, tasksForPart(tasks, p), p).map }
            } catch (e: TimeoutCancellationException) {
                last = e
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                last = e
            }
        }
        throw last ?: TeachProblem(ProblemKind.OTHER)
    }
    val results: List<Result<PanelMap>> =
        coroutineScope {
            RECIPE_PARTS.mapIndexed { i, p ->
                async {
                    runCatching { part(p) }.onSuccess { m ->
                        lock.withLock {
                            landed[i] = m
                            val so = landed.filterNotNull()
                            onPart(mergeRecipeParts(so[0], so.map { it.recipes }))
                        }
                    }.also { r -> r.exceptionOrNull()?.let { if (it is CancellationException && it !is TimeoutCancellationException) throw it } }
                }
            }.awaitAll()
        }
    val done = results.mapNotNull { it.getOrNull() }
    if (done.isEmpty()) {
        val last = results.lastOrNull()?.exceptionOrNull()
        throw last as? TeachProblem ?: TeachProblem(classifyProblem(last, s.online()), last)
    }
    return mergeRecipeParts(done[0], done.map { it.recipes })
}

/** The captured photo, upright (EXIF applied), longest side at most 1536 px, JPEG 85 (as on web). */
fun prepareJpeg(bytes: ByteArray, max: Int = PHOTO_MAX): ByteArray {
    val orientation =
        runCatching { ExifInterface(ByteArrayInputStream(bytes)).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL) }
            .getOrDefault(ExifInterface.ORIENTATION_NORMAL)
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= max) sample *= 2
    var bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
        ?: throw TeachProblem(ProblemKind.UNCLEAR)
    val m = Matrix()
    when (orientation) {
        ExifInterface.ORIENTATION_ROTATE_90 -> m.postRotate(90f)
        ExifInterface.ORIENTATION_ROTATE_180 -> m.postRotate(180f)
        ExifInterface.ORIENTATION_ROTATE_270 -> m.postRotate(270f)
    }
    val scale = minOf(1f, max.toFloat() / maxOf(bmp.width, bmp.height))
    if (scale < 1f) m.postScale(scale, scale)
    if (!m.isIdentity) bmp = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, m, true)
    return ByteArrayOutputStream().use { out ->
        bmp.compress(Bitmap.CompressFormat.JPEG, 85, out)
        out.toByteArray()
    }
}
