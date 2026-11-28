package com.heartlinmachado.panel.teach

import com.heartlinmachado.panel.R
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
import com.heartlinmachado.panel.core.addSpotControl
import com.heartlinmachado.panel.core.fromRawMap
import com.heartlinmachado.panel.core.spotCrop
import com.heartlinmachado.panel.core.spotPrompt
import com.heartlinmachado.panel.core.mergeMissing
import com.heartlinmachado.panel.core.mergeRecipeParts
import com.heartlinmachado.panel.core.missingPrompt
import com.heartlinmachado.panel.core.needsSecondPass
import com.heartlinmachado.panel.core.parseJson
import com.heartlinmachado.panel.core.rotateMap
import com.heartlinmachado.panel.core.UPRIGHT_PICK_PROMPT
import com.heartlinmachado.panel.core.UPRIGHT_PICK_SCHEMA
import com.heartlinmachado.panel.core.UPRIGHT_PICK_SIZE
import com.heartlinmachado.panel.core.pickedTurn
import com.heartlinmachado.panel.core.QUALITY_SIZE
import com.heartlinmachado.panel.core.grayFromArgb
import com.heartlinmachado.panel.core.photoIssue
import com.heartlinmachado.panel.core.photoStats
import com.heartlinmachado.panel.core.tasksForPart
import com.heartlinmachado.panel.core.writeRecipes
import com.heartlinmachado.panel.core.learnedMap
import com.heartlinmachado.panel.core.semanticsReask
import com.heartlinmachado.panel.core.SEMANTICS_RUNS
import com.heartlinmachado.panel.ai.TAG
import android.util.Log
import com.heartlinmachado.panel.core.SEMANTICS_SCHEMA
import com.heartlinmachado.panel.core.semanticsPrompt
import com.heartlinmachado.panel.core.SEMANTICS_SYSTEM
import com.heartlinmachado.panel.core.needsSemantics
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
/** The sideways pick: past this the Scan's own turn is kept. */
const val PICK_TIMEOUT_MS = 15_000L
const val RECIPES_TIMEOUT_MS = 60_000L
const val PHOTO_MAX = 1536
/** The second look's own limit: it only adds, so a slow one is dropped, never retried. */
const val MISSING_TIMEOUT_MS = 30_000L

enum class ProblemKind { PAUSED, OFFLINE, TIMEOUT, UNCLEAR, APPCHECK, OTHER }

class TeachProblem(val kind: ProblemKind, cause: Throwable? = null) : Exception(kind.name, cause)

/** Heading and words for each problem (string ids; the words are in docs/COPY.md). */
val PROBLEM_COPY: Map<ProblemKind, Pair<Int, Int>> =
    mapOf(
        ProblemKind.PAUSED to (R.string.teach_paused to R.string.teach_paused_body),
        ProblemKind.APPCHECK to (R.string.teach_offline to R.string.teach_keptPhoto),
        ProblemKind.OFFLINE to (R.string.teach_offline_title to R.string.teach_offline_body),
        ProblemKind.TIMEOUT to (R.string.teach_another_title to R.string.teach_slow_body),
        ProblemKind.UNCLEAR to (R.string.teach_another_title to R.string.teach_blurry),
        ProblemKind.OTHER to (R.string.teach_other to R.string.teach_other_body),
    )

val PHOTO_TIPS = listOf(R.string.tip_straight, R.string.tip_fill, R.string.tip_light, R.string.tip_still)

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
    /**
     * Sideways photos: which of two small copies, [a] turned 90° and [b] 270°, reads normally
     * (UPRIGHT_PICK_PROMPT) → the answer's JSON text. Null: not available (fakes).
     */
    suspend fun pickUpright(a: ByteArray, b: ByteArray, prompt: String, schema: JsonObject): String? = null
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
    /** A sideways or upside-down photo was turned upright: keep and show this one instead. */
    onRotated: (ByteArray) -> Unit = {},
    rotate: (ByteArray, Int) -> ByteArray = ::rotateJpeg,
    shrink: (ByteArray) -> ByteArray = { scaleJpeg(it, UPRIGHT_PICK_SIZE) },
): PanelMap {
    if (!s.cloudEnabled()) throw TeachProblem(ProblemKind.PAUSED)
    var last: Throwable? = null
    for (attempt in 1..2) {
        if (attempt == 2) onRetry()
        try {
            val text = withTimeout(timeoutMs) { s.mapPhoto(jpeg, MAP_PROMPT, MAP_SCHEMA) }
            val map = fromRawMap(parseJson(text.replace(strip, "")) as JsonObject)
            if (map.controls.isEmpty()) throw TeachProblem(ProblemKind.UNCLEAR)
            // A sideways or upside-down photo: turn it upright, boxes with it, before the second look.
            val said = map.upright
            if (said != null) {
                val deg = checkTurn(s, jpeg, said, rotate, shrink)
                val up = rotate(jpeg, deg)
                onRotated(up)
                return secondLook(s, up, rotateMap(map.copy(upright = deg), deg), onChecking, onAdded)
            }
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

/** The photo check before a Scan (2b): "dark" | "glare" | "blurry", or null when it's fine. */
fun checkJpeg(jpeg: ByteArray): String? {
    val full = BitmapFactory.decodeByteArray(jpeg, 0, jpeg.size) ?: return null
    val scale = minOf(1.0, QUALITY_SIZE.toDouble() / maxOf(full.width, full.height))
    val w = maxOf(3, Math.round(full.width * scale).toInt())
    val h = maxOf(3, Math.round(full.height * scale).toInt())
    val small = Bitmap.createScaledBitmap(full, w, h, true)
    val px = IntArray(w * h)
    small.getPixels(px, 0, w, 0, 0, w, h)
    return photoIssue(photoStats(grayFromArgb(px), w, h))
}

/**
 * Sideways (90 or 270): asks which of two small turned copies reads normally, since the Scan often
 * mixes up the two ways. Any failure keeps the Scan's own turn (as on web).
 */
suspend fun checkTurn(
    s: TeachServices,
    jpeg: ByteArray,
    said: Int,
    rotate: (ByteArray, Int) -> ByteArray,
    shrink: (ByteArray) -> ByteArray,
): Int {
    if (said != 90 && said != 270) return said
    return try {
        val small = shrink(jpeg)
        val text = withTimeout(PICK_TIMEOUT_MS) {
            s.pickUpright(rotate(small, 90), rotate(small, 270), UPRIGHT_PICK_PROMPT, UPRIGHT_PICK_SCHEMA)
        }
        text?.let(::pickedTurn) ?: said
    } catch (e: TimeoutCancellationException) {
        said
    } catch (e: CancellationException) {
        throw e
    } catch (e: Throwable) {
        said
    }
}

/** The JPEG with its longest side at most [max] px (a small copy for a quick check). */
fun scaleJpeg(jpeg: ByteArray, max: Int): ByteArray {
    val bmp = BitmapFactory.decodeByteArray(jpeg, 0, jpeg.size) ?: return jpeg
    val k = minOf(1.0, max.toDouble() / maxOf(bmp.width, bmp.height))
    if (k >= 1.0) return jpeg
    val small = Bitmap.createScaledBitmap(bmp, (bmp.width * k).toInt().coerceAtLeast(1), (bmp.height * k).toInt().coerceAtLeast(1), true)
    return ByteArrayOutputStream().use { out ->
        small.compress(Bitmap.CompressFormat.JPEG, 85, out)
        out.toByteArray()
    }
}

/** The JPEG turned [deg] clockwise (a sideways photo made upright). */
fun rotateJpeg(jpeg: ByteArray, deg: Int): ByteArray {
    val bmp = BitmapFactory.decodeByteArray(jpeg, 0, jpeg.size) ?: return jpeg
    val turned = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, Matrix().apply { postRotate(deg.toFloat()) }, true)
    return ByteArrayOutputStream().use { out ->
        turned.compress(Bitmap.CompressFormat.JPEG, 90, out)
        out.toByteArray()
    }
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

/** The semantics call: one short text-only call; past this the map keeps working without it. */
const val SEMANTICS_TIMEOUT_MS = 30_000L

/**
 * Aliases, target, roles and the appliance's own words, learned once (a new Scan, or the first open
 * of a map saved without them; [force] only for "Re-learn this appliance"): [SEMANTICS_RUNS]
 * text-only calls one at a time through the recipes route (the saved map, never the photo), behind
 * the kill switch, each asked again once when unusable or when a usual job is a food or an object;
 * merged two of three and checked in plain code. Throws when no run came back.
 */
/** Logcat when running on a phone (unit tests have no Log). */
private fun note(msg: String) {
    runCatching { Log.i(TAG, msg) }
}

suspend fun learnSemantics(
    s: TeachServices,
    map: PanelMap,
    timeoutMs: Long = SEMANTICS_TIMEOUT_MS,
    force: Boolean = false,
): PanelMap {
    if (!force && !needsSemantics(map)) return map
    if (!s.cloudEnabled()) throw TeachProblem(ProblemKind.PAUSED)
    val runs = ArrayList<kotlinx.serialization.json.JsonElement?>()
    var last: Throwable? = null
    repeat(SEMANTICS_RUNS) { i ->
        for (attempt in 1..2) {
            try {
                val text = withTimeout(timeoutMs) { s.recipesCall(SEMANTICS_SYSTEM, semanticsPrompt(map), SEMANTICS_SCHEMA) }
                val out = parseJson(text.replace(strip, ""))
                val why = semanticsReask(out)
                if (why == null || attempt == 2) {
                    runs.add(out)
                    break
                }
                note("SEMANTICS run ${i + 1} asked again: $why")
            } catch (e: CancellationException) {
                if (e !is TimeoutCancellationException) throw e
                last = e
            } catch (e: Throwable) {
                last = e
            }
        }
    }
    if (runs.isEmpty()) throw last ?: IllegalStateException("no semantics")
    val r = learnedMap(map, runs)
    for (p in r.problems) note("SEMANTICS check: $p")
    return r.map
}

/**
 * Teach 3 in the background: 3 parts in parallel, each 60 s with one retry; [onPart] gets the recipes
 * so far each time a part lands. Throws only if every part failed (the panel then keeps no recipes
 * and they're tried again on the next open).
 */
suspend fun learnRecipes(
    s: TeachServices,
    scanned: PanelMap,
    tasks: List<String>,
    timeoutMs: Long = RECIPES_TIMEOUT_MS,
    onPart: suspend (PanelMap) -> Unit = {},
): PanelMap {
    if (!s.cloudEnabled()) throw TeachProblem(ProblemKind.PAUSED)
    // The map's semantics first (one short text call), so the recipes and Ask both use them; a
    // failure keeps the map as it is.
    val map = try {
        learnSemantics(s, scanned)
    } catch (e: CancellationException) {
        if (e !is TimeoutCancellationException) throw e
        scanned
    } catch (e: Throwable) {
        scanned
    }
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

/**
 * "Tap it on the photo" (as web learnSpot): behind the kill switch, send only a small square around
 * the tapped spot (x, y: 0–1 of the saved photo), once, and add the button found there to the map as
 * a confirmed control. Null when no button was seen there. Throws a TeachProblem when it can't look.
 */
suspend fun learnSpot(s: TeachServices, map: PanelMap, photo: ByteArray, x: Double, y: Double, fn: String): PanelMap? {
    if (!s.cloudEnabled()) throw TeachProblem(ProblemKind.PAUSED)
    val bmp = BitmapFactory.decodeByteArray(photo, 0, photo.size) ?: throw TeachProblem(ProblemKind.OTHER)
    val crop = spotCrop(x, y, bmp.width.toDouble(), bmp.height.toDouble())
    val left = (crop.x * bmp.width).toInt().coerceIn(0, bmp.width - 1)
    val top = (crop.y * bmp.height).toInt().coerceIn(0, bmp.height - 1)
    val w = (crop.w * bmp.width).toInt().coerceIn(1, bmp.width - left)
    val h = (crop.h * bmp.height).toInt().coerceIn(1, bmp.height - top)
    val piece = ByteArrayOutputStream().use { out ->
        Bitmap.createBitmap(bmp, left, top, w, h).compress(Bitmap.CompressFormat.JPEG, 90, out)
        out.toByteArray()
    }
    return try {
        val text = withTimeout(MISSING_TIMEOUT_MS) { s.mapPhoto(piece, spotPrompt(fn, map.appliance), MAP_SCHEMA) }
        addSpotControl(map, fromRawMap(parseJson(text.replace(strip, "")) as JsonObject), crop, fn)?.first
    } catch (e: TimeoutCancellationException) {
        throw TeachProblem(ProblemKind.TIMEOUT, e)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Throwable) {
        throw e as? TeachProblem ?: TeachProblem(classifyProblem(e, s.online()), e)
    }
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
