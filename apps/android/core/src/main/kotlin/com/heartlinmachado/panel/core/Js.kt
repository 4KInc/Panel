// Support for the port of packages/panel-core (no TS counterpart): JavaScript semantics the
// TypeScript relies on (regex classes, String.split, trim, Number(), String(number)), so Kotlin
// on the JVM and on Android (ICU regex) behaves exactly like the web.
package com.heartlinmachado.panel.core

import java.math.BigDecimal
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

internal object Js {
    /** JS `\s`: WhiteSpace and LineTerminator (ECMA-262), not Java's ASCII-only set or ICU's. */
    const val WS = "\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF"
    private const val W = "[A-Za-z0-9_]"
    private const val WB = "(?:(?<=$W)(?!$W)|(?<!$W)(?=$W))"
    private const val NWB = "(?:(?<=$W)(?=$W)|(?<!$W)(?!$W))"
    private val WS_CHARS: Set<Char> = buildSet {
        addAll(listOf('\t', '\n', '\u000B', '\u000C', '\r', ' ', ' ', ' '))
        for (c in ' '..' ') add(c)
        addAll(listOf(' ', ' ', ' ', ' ', '　', '﻿'))
    }

    /**
     * A JS regex source (no `u` flag) as a Java/ICU regex with the same meaning: `\b \w \d \s` are
     * spelled out as JS defines them (ASCII word chars, JS whitespace), `.` excludes only JS line
     * terminators, `$` is the end of input, and `[` / `&` inside a class are literal.
     * `/i` is ASCII-only case folding, as JS does for ASCII patterns.
     */
    fun re(src: String, ignoreCase: Boolean = false): Regex {
        val sb = StringBuilder()
        var inClass = false
        var k = 0
        while (k < src.length) {
            val ch = src[k]
            if (ch == '\\' && k + 1 < src.length) {
                val n = src[k + 1]
                sb.append(
                    when (n) {
                        'd' -> if (inClass) "0-9" else "[0-9]"
                        'D' -> if (inClass) error("\\D in class") else "[^0-9]"
                        'w' -> if (inClass) "A-Za-z0-9_" else W
                        'W' -> if (inClass) error("\\W in class") else "[^A-Za-z0-9_]"
                        's' -> if (inClass) WS else "[$WS]"
                        'S' -> if (inClass) error("\\S in class") else "[^$WS]"
                        'b' -> if (inClass) "\\x08" else WB
                        'B' -> NWB
                        else -> "\\" + n
                    },
                )
                k += 2
                continue
            }
            if (inClass) {
                when (ch) {
                    ']' -> {
                        inClass = false
                        sb.append(ch)
                    }
                    '[', '&' -> sb.append('\\').append(ch)
                    else -> sb.append(ch)
                }
            } else {
                when (ch) {
                    '[' -> {
                        inClass = true
                        sb.append(ch)
                        if (k + 1 < src.length && src[k + 1] == '^') {
                            sb.append('^')
                            k++
                        }
                        require(k + 1 >= src.length || src[k + 1] != ']') { "empty JS class not supported" }
                    }
                    '.' -> sb.append("[^\\n\\r\\u2028\\u2029]")
                    '$' -> sb.append("\\z")
                    else -> sb.append(ch)
                }
            }
            k++
        }
        return if (ignoreCase) Regex(sb.toString(), RegexOption.IGNORE_CASE) else Regex(sb.toString())
    }

    /** JS String.prototype.trim. */
    fun trim(s: String): String {
        var a = 0
        var b = s.length
        while (a < b && s[a] in WS_CHARS) a++
        while (b > a && s[b - 1] in WS_CHARS) b--
        return s.substring(a, b)
    }

    /** `s.replace(re, x)` without /g: only the first match. */
    fun replaceFirst(s: String, re: Regex, with: String): String {
        val m = re.find(s) ?: return s
        return s.substring(0, m.range.first) + with + s.substring(m.range.last + 1)
    }

    /** `s.replace(re, x)` with /g. */
    fun replaceAll(s: String, re: Regex, with: String): String = re.replace(s) { with }

    /** JS String.prototype.split with a regex (ECMA-262 @@split; no captures used here). */
    fun split(s: String, re: Regex): List<String> {
        if (s.isEmpty()) return if (re.matchAt(s, 0) != null) emptyList() else listOf(s)
        val out = ArrayList<String>()
        var p = 0
        var q = 0
        while (q < s.length) {
            val m = re.matchAt(s, q)
            if (m == null) {
                q++
                continue
            }
            val e = m.range.last + 1
            if (e == p) {
                q++
                continue
            }
            out.add(s.substring(p, q))
            p = e
            q = p
        }
        out.add(s.substring(p))
        return out
    }

    /** JS String.prototype.split with a string separator. */
    fun split(s: String, sep: String): List<String> = s.split(sep)

    /** JS `String(n)` for a number. */
    fun num(d: Double): String {
        if (d.isNaN()) return "NaN"
        if (d.isInfinite()) return if (d > 0) "Infinity" else "-Infinity"
        if (d == 0.0) return "0"
        val a = Math.abs(d)
        if (a >= 1e21 || a < 1e-6) {
            // Exponent form, as JS prints it ("1e+21", "1.5e-7").
            val bd = BigDecimal(d.toString()).stripTrailingZeros()
            val digits = bd.unscaledValue().abs().toString()
            val exp = digits.length - 1 - bd.scale()
            val mant = if (digits.length == 1) digits else digits[0] + "." + digits.substring(1)
            return (if (d < 0) "-" else "") + mant + "e" + (if (exp >= 0) "+" else "-") + Math.abs(exp)
        }
        if (d == Math.floor(d)) return BigDecimal(d).toPlainString()
        return BigDecimal(d.toString()).stripTrailingZeros().toPlainString()
    }

    fun num(n: Int): String = n.toString()

    /** JS `Number(str)`. */
    fun toNumber(str: String): Double {
        val t = trim(str)
        if (t.isEmpty()) return 0.0
        if (Regex("[+-]?Infinity").matches(t)) return if (t.startsWith("-")) Double.NEGATIVE_INFINITY else Double.POSITIVE_INFINITY
        if (Regex("[+-]?([0-9]+\\.?[0-9]*|\\.[0-9]+)([eE][+-]?[0-9]+)?").matches(t)) return t.toDouble()
        Regex("0[xX]([0-9a-fA-F]+)").matchEntire(t)?.let { return java.math.BigInteger(it.groupValues[1], 16).toDouble() }
        Regex("0[oO]([0-7]+)").matchEntire(t)?.let { return java.math.BigInteger(it.groupValues[1], 8).toDouble() }
        Regex("0[bB]([01]+)").matchEntire(t)?.let { return java.math.BigInteger(it.groupValues[1], 2).toDouble() }
        return Double.NaN
    }

    fun padStart(s: String, n: Int, c: Char = '0'): String = if (s.length >= n) s else c.toString().repeat(n - s.length) + s

    /** JS `String(v)` for a JSON value; `null` (Kotlin) is `undefined`. */
    fun str(e: JsonElement?): String = when (e) {
        null -> "undefined"
        is JsonNull -> "null"
        is JsonPrimitive -> if (e.isString) e.content else e.booleanOrNull?.toString() ?: num(e.content.toDouble())
        is JsonObject -> "[object Object]"
        is JsonArray -> e.joinToString(",") { if (it is JsonNull) "" else str(it) }
    }

    /** JS truthiness of a JSON value; `null` (Kotlin) is `undefined`. */
    fun truthy(e: JsonElement?): Boolean = when (e) {
        null, is JsonNull -> false
        is JsonPrimitive -> when {
            e.isString -> e.content.isNotEmpty()
            e.booleanOrNull != null -> e.booleanOrNull!!
            else -> e.content.toDouble().let { it != 0.0 && !it.isNaN() }
        }
        else -> true
    }

    /** A JSON number as a double, or null when it isn't a number. */
    fun number(e: JsonElement?): Double? =
        if (e is JsonPrimitive && !e.isString && e !is JsonNull && e.booleanOrNull == null) e.content.toDouble() else null

    /** JS `ToNumber` for a JSON value (`undefined` → NaN, `null` → 0). */
    fun toNumber(e: JsonElement?): Double = when (e) {
        null -> Double.NaN
        is JsonNull -> 0.0
        is JsonPrimitive -> when {
            e.isString -> toNumber(e.content)
            e.booleanOrNull != null -> if (e.booleanOrNull!!) 1.0 else 0.0
            else -> e.content.toDouble()
        }
        else -> Double.NaN
    }

    /** True when the key is an array index: JS objects list those keys first, ascending. */
    private fun isIndex(k: String): Boolean {
        if (k.isEmpty() || k.length > 10) return false
        if (k != "0" && (k[0] == '0' || !k.all { it in '0'..'9' })) return false
        if (k == "0") return true
        return k.toLong() < 4294967295L
    }

    /** A plain object's keys in JS order: array indices ascending, then the rest as inserted. */
    fun keys(m: Map<String, *>): List<String> {
        val idx = m.keys.filter(::isIndex).sortedBy { it.toLong() }
        return idx + m.keys.filter { !isIndex(it) }
    }

    /** `Number.isInteger`. */
    fun isInteger(d: Double): Boolean = !d.isNaN() && !d.isInfinite() && d == Math.floor(d)
}
