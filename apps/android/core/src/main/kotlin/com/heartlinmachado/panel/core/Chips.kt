package com.heartlinmachado.panel.core

/*
 * Suggestion chips in the answer language (TS words.ts chipWords / chipParts). Display only:
 * tapping a chip still asks the how-to's own English goal, so the buttons are the same in every
 * language.
 */

private val CJK_GAP = Regex("(?<=[\\p{IsHan}\\p{IsHiragana}\\p{IsKatakana}])\\s+(?=[\\p{IsHan}\\p{IsHiragana}\\p{IsKatakana}])")

private data class ChipSeg(val text: String, val printed: Boolean)

/**
 * On a panel printed in the answer language, its English names with the printed words: each
 * control's meaning and each option ("Super Quick 40'" → "Extra Snel 40'"), longest first.
 */
private fun printedPairs(map: PanelMap, lang: String): List<Pair<String, String>> {
    val out = mutableListOf<Pair<String, String>>()
    for (c in map.controls) {
        if (printedLang(c) != lang) continue
        val p = c.printedText?.let { printedName(oneLine(it)) } ?: ""
        val m = c.meaning
        if (m != null && p.isNotEmpty() && hasLetters(p)) out += m to p
        c.options.forEachIndexed { i, o ->
            val po = c.printedOptions?.getOrNull(i)
            if (po != null && po.isNotBlank() && hasLetters(po)) out += o to oneLine(po)
        }
    }
    return out.filter { (e, _) -> hasLetters(e) && e.trim().length > 2 }.sortedByDescending { it.first.length }
}

private fun chipSegments(map: PanelMap, label: String, lang: String): List<ChipSeg> {
    var segs = listOf(ChipSeg(label, false))
    for ((english, printed) in printedPairs(map, lang)) {
        val re = Regex("(?<![\\p{L}\\p{N}])${Regex.escape(english)}(?![\\p{L}\\p{N}])", RegexOption.IGNORE_CASE)
        segs = segs.flatMap { s ->
            if (s.printed) return@flatMap listOf(s)
            val out = mutableListOf<ChipSeg>()
            var rest = s.text
            while (true) {
                val m = re.find(rest) ?: break
                if (m.range.first > 0) out += ChipSeg(rest.substring(0, m.range.first), false)
                out += ChipSeg(printed, true)
                rest = rest.substring(m.range.last + 1)
            }
            if (rest.isNotEmpty()) out += ChipSeg(rest, false)
            out
        }
    }
    return segs
}

/**
 * A chip part as the translator is given it: first letter lower, as in the saved goal ("resume
 * drying"), so a verb isn't read as a noun ("Resume" → "CV"). An acronym ("TV") keeps it.
 */
private val CAP_WORD = Regex("^\\p{Lu}\\p{Ll}")
private fun asGoal(t: String) = if (CAP_WORD.containsMatchIn(t)) t.replaceFirstChar { it.lowercase() } else t
private fun lowered(v: Voice) = Voice(v.lang) { v.tr(asGoal(it)) }

private fun digits(t: String) = Regex("\\d+").findAll(t).map { it.value }.sorted().joinToString(" ")

/**
 * A chip part with a number, translated whole (so the words can move around it, as Japanese
 * needs), only when every number and unit comes back exactly as written; never "40 feet" for
 * "40'". Null: translate the words around the numbers instead.
 */
private fun wholeWithNumbers(v: Voice, part: String, known: (String) -> Boolean): String? {
    val whole = part.trim()
    val nums = numberParts(whole)
    if (nums.isEmpty() || !hasLetters(whole) || !known(asGoal(whole))) return null
    val out = v.tr(asGoal(whole))
    return if (nums.all { it in out } && digits(out) == digits(whole)) out else null
}

/** A chip's text that came with the appliance in this language (the samples ship them). */
fun storedChip(map: PanelMap, label: String, lang: String): String? =
    if (lang == "en") null else map.chipText?.get(lang)?.get(label)?.takeIf { it.isNotBlank() }

/** The words of a chip to give the on-device translator (no printed names; numbers kept). */
fun chipParts(map: PanelMap, label: String, lang: String): List<String> =
    if (lang == "en" || storedChip(map, label, lang) != null) emptyList()
    else chipSegments(map, label, lang).filter { !it.printed }.flatMap { s ->
        (if (numberParts(s.text).isNotEmpty() && hasLetters(s.text)) listOf(s.text.trim()) else emptyList()) + wordParts(s.text)
    }.map(::asGoal)

/**
 * A suggestion chip's text in the answer language: words from the on-device translator ([known]
 * says which have a translation), numbers, times and units as written, printed names on a panel
 * printed in the answer language. Any word not translated yet: the whole chip stays English.
 */
fun chipWords(map: PanelMap, label: String, v: Voice, known: (String) -> Boolean): String {
    if (v.lang == "en") return label
    storedChip(map, label, v.lang)?.let { return it }
    val out = StringBuilder()
    for (s in chipSegments(map, label, v.lang)) {
        if (s.printed) { out.append(s.text); continue }
        val whole = wholeWithNumbers(v, s.text, known)
        if (whole != null) {
            out.append(s.text.takeWhile { it.isWhitespace() }).append(whole).append(s.text.takeLastWhile { it.isWhitespace() })
            continue
        }
        if (!wordParts(s.text).all { known(asGoal(it)) }) return label
        out.append(trText(lowered(v), s.text))
    }
    // No space between Chinese or Japanese words ("制作爆米花", not "制作 爆米花").
    val text = out.toString().replace(CJK_GAP, "")
    return text.replaceFirstChar { it.uppercase() }
}
