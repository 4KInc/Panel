// Generated from design/tokens.json by tools/design/gen-tokens.mjs. Don't edit by hand.
package com.heartlinmachado.panel.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

object Tokens {
    object Light {
        val bg = Color(0xFFF3F1EC)
        val surface = Color(0xFFFFFFFF)
        val surfaceSunken = Color(0xFFECE9E2)
        val ink = Color(0xFF15171A)
        val inkMuted = Color(0xFF4A4F55)
        val line = Color(0xFF857F75)
        val outline = Color(0xFFC9C4BA)
        val primary = Color(0xFFFFB020)
        val onPrimary = Color(0xFF1A1200)
        val press = Color(0xFFFFB020)
        val onPress = Color(0xFF1A1200)
        val accentText = Color(0xFF8A5A00)
        val pressHalo = Color(0x99000000)
        val found = Color(0xFFFFFFFF)
        val device = Color(0xFF1F7A45)
        val cloud = Color(0xFF1F5FA8)
        val hold = Color(0xFFB3261E)
        val keycapLip = Color(0xFFCFC9BD)
        val focus = Color(0xFF0B57D0)
        val scrim = Color(0x8C0E0F10)
        val spotlight = Color(0x73000000)
    }

    object Dark {
        val bg = Color(0xFF0E0F10)
        val surface = Color(0xFF17191B)
        val surfaceSunken = Color(0xFF202326)
        val ink = Color(0xFFF4F1EA)
        val inkMuted = Color(0xFFB9B4AA)
        val line = Color(0xFF6E747A)
        val outline = Color(0xFF3A3F44)
        val primary = Color(0xFFFFB020)
        val onPrimary = Color(0xFF1A1200)
        val press = Color(0xFFFFB020)
        val onPress = Color(0xFF1A1200)
        val accentText = Color(0xFFFFB020)
        val pressHalo = Color(0x99000000)
        val found = Color(0xFFFFFFFF)
        val device = Color(0xFF5BE38B)
        val cloud = Color(0xFF8EC5FF)
        val hold = Color(0xFFFF6B5B)
        val keycapLip = Color(0xFF0B0C0D)
        val focus = Color(0xFF8AB4F8)
        val scrim = Color(0x9E000000)
        val spotlight = Color(0x73000000)
    }

    object Type {
        val caption = TextStyle(fontSize = 18.sp, lineHeight = 26.sp, fontWeight = FontWeight(400))
        val body = TextStyle(fontSize = 20.sp, lineHeight = 30.sp, fontWeight = FontWeight(400))
        val bodyStrong = TextStyle(fontSize = 20.sp, lineHeight = 30.sp, fontWeight = FontWeight(700))
        val label = TextStyle(fontSize = 18.sp, lineHeight = 22.sp, fontWeight = FontWeight(700))
        val title = TextStyle(fontSize = 24.sp, lineHeight = 30.sp, fontWeight = FontWeight(700))
        val meaning = TextStyle(fontSize = 24.sp, lineHeight = 30.sp, fontWeight = FontWeight(500))
        val headline = TextStyle(fontSize = 28.sp, lineHeight = 34.sp, fontWeight = FontWeight(800))
        val display = TextStyle(fontSize = 36.sp, lineHeight = 42.sp, fontWeight = FontWeight(800))
        val verb = TextStyle(fontSize = 40.sp, lineHeight = 44.sp, fontWeight = FontWeight(800))
        val displayLarge = TextStyle(fontSize = 48.sp, lineHeight = 54.sp, fontWeight = FontWeight(800))
        val keycapLabel = TextStyle(fontSize = 32.sp, lineHeight = 38.sp, fontWeight = FontWeight(700))
        val counter = TextStyle(fontSize = 32.sp, lineHeight = 36.sp, fontWeight = FontWeight(700))
        val wordmark = TextStyle(fontSize = 24.sp, lineHeight = 28.sp, fontWeight = FontWeight(900))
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
        val xs = 8.dp
        val key = 14.dp
        val control = 16.dp
        val card = 16.dp
        val photo = 24.dp
        val sheet = 32.dp
        val pill = 999.dp
    }

    object Motion {
        val instant = 0
        val quick = 150
        val standard = 250
        val glide = 380
        val establish = 600
        val revealStagger = 45
        val revealEach = 360
        val revealMax = 1400
        val pulse = 1200
        val pulseCycles = 3
        val digitHop = 700
    }

    object Spring {
        val fastSpatial = 0.6f to 800f
        val defaultSpatial = 0.8f to 380f
        val slowSpatial = 0.8f to 200f
        val fastEffects = 1f to 3800f
        val defaultEffects = 1f to 1600f
        val slowEffects = 1f to 800f
    }

    object Size {
        val targetMin = 48.dp
        val targetMain = 56.dp
        val targetHero = 72.dp
        val ringStroke = 4.dp
        val haloStroke = 8.dp
        val focusRing = 3.dp
    }

    object Spotlight {
        val padding = 10.dp
        val feather = 12.dp
        val pulseScale = 1.14f
        val targetMin = 72.dp
        val widthMin = 0.25f
        val widthMax = 0.35f
        val maxUpscale = 4f
        val maxSourceScale = 2.5f
        val insetSize = 72.dp
        val anchorY = 0.45f
    }
}
