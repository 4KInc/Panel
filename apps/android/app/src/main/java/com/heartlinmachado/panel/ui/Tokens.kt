// Generated from design/tokens.json by tools/design/gen-tokens.mjs. Don't edit by hand.
package com.heartlinmachado.panel.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

object Tokens {
    object Light {
        val bg = Color(0xFFF4F5F3)
        val surface = Color(0xFFFFFFFF)
        val surfaceSunken = Color(0xFFE6E9EA)
        val ink = Color(0xFF1E2328)
        val inkMuted = Color(0xFF545B63)
        val line = Color(0xFF8A9198)
        val primary = Color(0xFF1E2328)
        val onPrimary = Color(0xFFFFFFFF)
        val press = Color(0xFFFFB000)
        val onPress = Color(0xFF1E2328)
        val pressHalo = Color(0xFF1E2328)
        val found = Color(0xFFFFFFFF)
        val focus = Color(0xFF0B57D0)
        val scrim = Color(0x8C14181C)
    }

    object Dark {
        val bg = Color(0xFF14181C)
        val surface = Color(0xFF1F2529)
        val surfaceSunken = Color(0xFF2A3136)
        val ink = Color(0xFFEEF0F2)
        val inkMuted = Color(0xFFA9B1B9)
        val line = Color(0xFF78818A)
        val primary = Color(0xFFEEF0F2)
        val onPrimary = Color(0xFF14181C)
        val press = Color(0xFFFFB72B)
        val onPress = Color(0xFF14181C)
        val pressHalo = Color(0xFF14181C)
        val found = Color(0xFFFFFFFF)
        val focus = Color(0xFF8AB4F8)
        val scrim = Color(0x9E0A0C0E)
    }

    object Type {
        val caption = TextStyle(fontSize = 18.sp, lineHeight = 26.sp, fontWeight = FontWeight(400))
        val body = TextStyle(fontSize = 20.sp, lineHeight = 30.sp, fontWeight = FontWeight(400))
        val bodyStrong = TextStyle(fontSize = 20.sp, lineHeight = 30.sp, fontWeight = FontWeight(700))
        val label = TextStyle(fontSize = 20.sp, lineHeight = 24.sp, fontWeight = FontWeight(700))
        val title = TextStyle(fontSize = 25.sp, lineHeight = 32.sp, fontWeight = FontWeight(700))
        val headline = TextStyle(fontSize = 32.sp, lineHeight = 38.sp, fontWeight = FontWeight(800))
        val display = TextStyle(fontSize = 44.sp, lineHeight = 50.sp, fontWeight = FontWeight(800))
        val displayLarge = TextStyle(fontSize = 56.sp, lineHeight = 60.sp, fontWeight = FontWeight(800))
    }

    object Space {
        val s1 = 4.dp
        val s2 = 8.dp
        val s3 = 12.dp
        val s4 = 16.dp
        val s5 = 24.dp
        val s6 = 32.dp
        val s7 = 48.dp
        val s8 = 64.dp
    }

    object Radius {
        val key = 12.dp
        val control = 18.dp
        val sheet = 28.dp
        val photo = 28.dp
        val pill = 999.dp
    }

    object Motion {
        val instant = 0
        val quick = 140
        val standard = 240
        val glide = 600
        val revealStagger = 70
        val revealEach = 360
        val pulse = 1600
    }

    object Size {
        val targetMin = 48.dp
        val targetMain = 64.dp
        val ringStroke = 5.dp
        val haloStroke = 9.dp
        val focusRing = 3.dp
    }
}
