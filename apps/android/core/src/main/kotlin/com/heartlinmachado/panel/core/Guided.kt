// Port of packages/panel-core/src/guided.ts: guided steps ("Pilot Light"), the pure geometry and
// words behind the one-step-at-a-time view. Presentation only. Held to the TypeScript by
// shared/panel-vectors/guided.json (GuidedVectorsTest).
package com.heartlinmachado.panel.core

import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/** The visible window of the photo, in fractions of the photo (x, y may be < 0 when letterboxed). */
data class Frame(val x: Double, val y: Double, val w: Double, val h: Double)

/** The photo's size in source pixels and the stage's size in dp. */
data class Stage(val imageW: Double, val imageH: Double, val stageW: Double, val stageH: Double)

data class FrameOpts(
    val widthMin: Double = 0.28,
    val widthMax: Double = 0.4,
    val minTarget: Double = 72.0,
    val maxUpscale: Double = 4.0,
    val anchorY: Double = 0.45,
    val maxHeight: Double = 0.5,
)

private fun clamp(v: Double, lo: Double, hi: Double) = max(lo, min(hi, v))

/** 4 decimals, as in TypeScript: Math.round is floor(x + 0.5) on both. */
private fun r4(v: Double) = floor(v * 10000 + 0.5) / 10000

private fun place(k: Double, cx: Double, cy: Double, anchorY: Double, s: Stage): Frame {
    val vw = s.stageW / k
    val vh = s.stageH / k
    val x0 = if (vw >= s.imageW) (s.imageW - vw) / 2 else clamp(cx - vw / 2, 0.0, s.imageW - vw)
    val y0 = if (vh >= s.imageH) (s.imageH - vh) / 2 else clamp(cy - anchorY * vh, 0.0, s.imageH - vh)
    return Frame(r4(x0 / s.imageW), r4(y0 / s.imageH), r4(vw / s.imageW), r4(vh / s.imageH))
}

/** The window that lights one control: see guided.ts frameFor. */
fun frameFor(target: Box, s: Stage, o: FrameOpts = FrameOpts()): Frame {
    val tw = max(target.w * s.imageW, 1.0)
    val th = max(target.h * s.imageH, 1.0)
    var k = (((o.widthMin + o.widthMax) / 2) * s.stageW) / tw
    k = min(k, (o.maxHeight * s.stageH) / th)
    k = max(k, o.minTarget / tw)
    k = min(k, o.maxUpscale)
    val cover = max(s.stageW / s.imageW, s.stageH / s.imageH)
    if (cover <= o.maxUpscale && cover * tw <= o.widthMax * s.stageW && cover * th <= o.maxHeight * s.stageH) k = max(k, cover)
    val cx = (target.x + target.w / 2) * s.imageW
    val cy = (target.y + target.h / 2) * s.imageH
    return place(k, cx, cy, o.anchorY, s)
}

/** The window that shows a whole region (the control strip, the whole photo), centred, letterboxed. */
fun regionFrame(region: Box, s: Stage, fill: Double = 0.92, maxUpscale: Double = 4.0): Frame {
    val rw = max(region.w * s.imageW, 1.0)
    val rh = max(region.h * s.imageH, 1.0)
    val k = minOf((fill * s.stageW) / rw, (fill * s.stageH) / rh, maxUpscale)
    return place(k, (region.x + region.w / 2) * s.imageW, (region.y + region.h / 2) * s.imageH, 0.5, s)
}

/** The whole photo, fitted (the establishing frame). */
fun wholeFrame(s: Stage): Frame = regionFrame(Box(0.0, 0.0, 1.0, 1.0), s, 1.0)

fun unionBox(boxes: List<Box>): Box {
    if (boxes.isEmpty()) return Box(0.0, 0.0, 1.0, 1.0)
    val x0 = boxes.minOf { it.x }
    val y0 = boxes.minOf { it.y }
    val x1 = boxes.maxOf { it.x + it.w }
    val y1 = boxes.maxOf { it.y + it.h }
    return Box(r4(x0), r4(y0), r4(x1 - x0), r4(y1 - y0))
}

fun padBox(b: Box, frac: Double): Box {
    val x0 = clamp(b.x - b.w * frac, 0.0, 1.0)
    val y0 = clamp(b.y - b.h * frac, 0.0, 1.0)
    val x1 = clamp(b.x + b.w * (1 + frac), 0.0, 1.0)
    val y1 = clamp(b.y + b.h * (1 + frac), 0.0, 1.0)
    return Box(r4(x0), r4(y0), r4(x1 - x0), r4(y1 - y0))
}

private fun pressable(map: PanelMap) = map.controls.filter { it.statusLight != true }

/** The control strip: every button, 12% larger (6% each side). */
fun stripBox(map: PanelMap): Box = padBox(unionBox(pressable(map).map { it.box }), 0.06)

/** A box in stage units for a frame: where to draw the ring and the spotlight cutout. */
fun toStage(b: Box, f: Frame, stageW: Double, stageH: Double): Box =
    Box(r4(((b.x - f.x) / f.w) * stageW), r4(((b.y - f.y) / f.h) * stageH), r4((b.w / f.w) * stageW), r4((b.h / f.h) * stageH))

private val ORD = listOf("first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth")
private fun ordinal(n: Int) = ORD.getOrNull(n - 1) ?: "${n}th"
private fun cap(s: String) = if (s.isEmpty()) s else s.substring(0, 1).uppercase() + s.substring(1)

/** Where to look: "Top row, second from left". See guided.ts locationHint. */
fun locationHint(map: PanelMap, controlId: String): String {
    val c = byId(map, controlId) ?: return ""
    if (c.kind == "keypad_digit") return "On the number pad"
    val all = pressable(map).filter { it.kind != "keypad_digit" }
    if (all.none { it.id == c.id }) return ""
    val heights = all.map { it.box.h }.sorted()
    val tol = (heights.getOrNull(heights.size / 2) ?: 0.05) / 2
    fun cy(x: Control) = x.box.y + x.box.h / 2
    fun cx(x: Control) = x.box.x + x.box.w / 2
    val rows = ArrayList<MutableList<Control>>()
    for (x in all.sortedWith(compareBy<Control>({ cy(it) }, { cx(it) }))) {
        val row = rows.lastOrNull()
        val mean = row?.let { r -> r.sumOf { cy(it) } / r.size } ?: 0.0
        if (row != null && abs(cy(x) - mean) <= tol) row.add(x) else rows.add(mutableListOf(x))
    }
    val ri = rows.indexOfFirst { r -> r.any { it.id == c.id } }
    val row = (rows.getOrNull(ri) ?: mutableListOf()).sortedBy { cx(it) }
    val n = row.size
    val i = row.indexOfFirst { it.id == c.id }
    val rowWord = when {
        rows.size < 2 -> ""
        ri == 0 -> "top row"
        ri == rows.size - 1 -> "bottom row"
        rows.size == 3 -> "middle row"
        else -> "row ${ri + 1} from the top"
    }
    val posWord = when {
        n < 2 -> ""
        i == 0 -> "far left"
        i == n - 1 -> "far right"
        n % 2 == 1 && i == (n - 1) / 2 -> "in the middle"
        i < n / 2.0 -> "${ordinal(i + 1)} from left"
        else -> "${ordinal(n - i)} from right"
    }
    return cap(listOf(rowWord, posWord).filter { it.isNotEmpty() }.joinToString(", "))
}

/** What the guided card shows for one step. See guided.ts StepView. */
data class StepView(
    /** press | pressN | hold | untilLit | turn | slide | enter | type */
    val verb: String,
    val verbWord: String,
    val words: String,
    val spoken: String,
    val targetIds: List<String>,
    val first: Int,
    val count: Int,
    val times: Int?,
    val holdSeconds: Double?,
    val until: String?,
    val watchId: String?,
    val keycap: String,
    val lang: String?,
    val meaning: String?,
    val icon: String?,
    val hint: String,
)

private val LANG_TAG = mapOf(
    "Chinese" to "zh", "Japanese" to "ja", "Korean" to "ko", "German" to "de", "French" to "fr",
    "Spanish" to "es", "Italian" to "it", "Russian" to "ru", "Greek" to "el", "Thai" to "th",
    "Hindi" to "hi", "Arabic" to "ar",
)

/** A language tag for the printed text ("Chinese" → "zh"), or null when unknown or English. */
fun langTag(c: Control?): String? {
    if (c?.language.isNullOrEmpty() || printedDiffers(c!!) == null) return null
    return LANG_TAG[languageName(c.language)]
}

private fun verbOf(s: Step, c: Control? = null): Pair<String, String> = when {
    // A dial is turned, never pressed.
    c?.kind == "dial" && (s.action == "press" || s.action == "press_until") -> "turn" to "Turn"
    else -> verbOfAction(s)
}

private fun verbOfAction(s: Step): Pair<String, String> = when (s.action) {
    "hold" -> "hold" to "Hold"
    "press_until" -> "untilLit" to "Press"
    "turn_to" -> "turn" to "Turn"
    "slide" -> "slide" to "Slide"
    "enter" -> "enter" to "Enter"
    else -> if ((s.times ?: 1) > 1) "pressN" to "Press" else "press" to "Press"
}

private fun isDigitPress(map: PanelMap, s: Step) =
    s.action == "press" && (s.times ?: 1) == 1 && byId(map, s.controlId)?.kind == "keypad_digit"

/** The answer's steps as guided cards. See guided.ts guidedSteps. */
fun guidedSteps(map: PanelMap, steps: List<Step>, groupDigits: Boolean = false): List<StepView> {
    val out = ArrayList<StepView>()
    val pad = pressable(map).filter { it.kind == "keypad_digit" }
    var i = 0
    while (i < steps.size) {
        val s = steps[i]
        val c = byId(map, s.controlId)
        if (groupDigits && isDigitPress(map, s)) {
            var j = i
            while (j + 1 < steps.size && isDigitPress(map, steps[j + 1])) j++
            if (j > i) {
                val run = steps.subList(i, j + 1)
                val keys = run.map { byId(map, it.controlId)?.label?.trim() ?: "" }
                out.add(
                    StepView(
                        "type", "Type", "Type ${keys.joinToString(" ")}", "Type ${keys.joinToString(", ")} on the number pad",
                        run.map { it.controlId }, i, run.size, null, null, null, null, keys.joinToString(" "), null, null, null,
                        "On the number pad",
                    ),
                )
                i = j + 1
                continue
            }
        }
        val (verb, verbWord) = verbOf(s, byId(map, s.controlId))
        val until = s.until
        val watch =
            if (verb == "untilLit" && !until.isNullOrEmpty() && !until[0].isDigit())
                map.controls.find { it.id != s.controlId && it.statusLight == true && goalMentions(until, it.label) }
            else null
        val printed = c?.let { printedDiffers(it) }
        val isPad = s.action == "enter"
        out.add(
            StepView(
                verb = verb,
                verbWord = verbWord,
                words = stepWords(map, s),
                spoken = stepWords(map, s, voice = "speech"),
                targetIds = if (isPad && pad.isNotEmpty()) pad.map { it.id } else listOf(s.controlId),
                first = i,
                count = 1,
                times = if (verb == "pressN") s.times ?: 1 else null,
                holdSeconds = if (verb == "hold") s.seconds ?: c?.holdSeconds else null,
                until = until,
                watchId = watch?.id,
                keycap = if (isPad) "0–9" else printed ?: c?.label ?: s.controlId,
                lang = if (isPad) null else langTag(c),
                meaning = if (!printed.isNullOrEmpty() && c != null) c.meaning ?: c.label else null,
                icon = if (c?.isIconOnly == true) c.icon ?: c.label else null,
                hint = if (isPad) "On the number pad" else locationHint(map, s.controlId),
            ),
        )
        i++
    }
    return out
}

/** What read-aloud says on entering a card: position, the step, then where to look. */
fun stepUtterance(v: StepView, index: Int, total: Int): String {
    val said = withIconNames(v.spoken).replace(Regex("[.\\s]+$"), "")
    return "Step ${index + 1} of $total. $said.${if (v.hint.isNotEmpty()) " ${v.hint}." else ""}"
}

/** A crop of one control for a keycap: its box grown 15% each side, kept in the photo. */
fun keycapBox(b: Box): Box = padBox(b, 0.15)

// ---------- Step card words (round 2): one headline, one secondary line. See guided.ts. ----------

private val ICON_WORDS = mapOf("refrigerator" to "Fridge")
private fun upFirst(s: String) = if (s.isEmpty()) s else s.substring(0, 1).uppercase() + s.substring(1)
private fun downFirst(s: String) = if (s.isEmpty()) s else s.substring(0, 1).lowercase() + s.substring(1)

/** "[refrigerator icon]" → "Fridge"; "[speaker icon]" → "Speaker". */
fun iconName(token: String): String {
    val w = token.trim().removePrefix("[").removeSuffix("]").replace(Regex("\\s+icon$", RegexOption.IGNORE_CASE), "").trim()
    return upFirst(ICON_WORDS[w.lowercase()] ?: w)
}

/** Every "[x icon]" in a sentence, as the icon's plain name. */
fun withIconNames(s: String): String = s.replace(Regex("\\[([^\\]]+)]")) { iconName(it.value) }

/** The card's one headline: no bracketed meaning, icons in plain words. */
fun stepTitle(v: StepView): String {
    var w = v.words
    val at = if (v.meaning != null) w.indexOf("${v.keycap} (") else -1
    if (at >= 0) {
        val open = at + v.keycap.length
        val close = w.indexOf(")", open)
        if (close > open) w = w.substring(0, open) + w.substring(close + 1)
    }
    return withIconNames(w)
}

private fun shortHint(h: String) = h.replaceFirst(Regex("\\b([Rr])ow (\\d+) from the top\\b"), "$1ow $2")

/** The secondary line: meaning or icon name, then where. "Cook time · row 4, far left". */
fun stepDetail(map: PanelMap, v: StepView): String {
    val c = byId(map, v.targetIds.firstOrNull() ?: "")
    val iconOnly = c != null && Regex("^\\[[^\\]]+]$").matches(c.label.trim())
    val name = when {
        v.meaning != null -> upFirst(v.meaning)
        iconOnly -> "${iconName(c!!.label)} button"
        else -> ""
    }
    val where = shortHint(v.hint)
    if (name.isEmpty()) return upFirst(where)
    return if (where.isNotEmpty()) "$name · ${downFirst(where)}" else name
}

/** True when the step presses a Start control (by its English name or meaning). */
fun pressesStart(map: PanelMap, v: StepView): Boolean = v.targetIds.any { isStartControl(map, it) }

/** The card that carries the safety line: the first Start step, else the last step. */
fun safetyIndex(map: PanelMap, views: List<StepView>): Int {
    val i = views.indexOfFirst { pressesStart(map, it) }
    return if (i >= 0) i else views.size - 1
}
