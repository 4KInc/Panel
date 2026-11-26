package com.heartlinmachado.panel.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import com.heartlinmachado.panel.R

/** Atkinson Hyperlegible Next (made for low-vision readers), bundled; CJK falls back to the system. */
val Atkinson = FontFamily(
    Font(R.font.atkinson_regular, FontWeight.Normal),
    Font(R.font.atkinson_bold, FontWeight.Bold),
    Font(R.font.atkinson_extrabold, FontWeight.ExtraBold),
)

/** Colours the Material scheme has no slot for. Amber (press) means one thing: press here. */
@Immutable
data class PanelColors(
    val sunken: Color,
    val muted: Color,
    val line: Color,
    val press: Color,
    val onPress: Color,
    val halo: Color,
    val found: Color,
    val scrim: Color,
)

private val LightExtra = with(Tokens.Light) { PanelColors(surfaceSunken, inkMuted, line, press, onPress, pressHalo, found, scrim) }
private val DarkExtra = with(Tokens.Dark) { PanelColors(surfaceSunken, inkMuted, line, press, onPress, pressHalo, found, scrim) }
val LocalPanelColors = staticCompositionLocalOf { LightExtra }

/** Graphite buttons on enamel (glass in dark). From design/tokens.json via Tokens.kt. */
private val Light = with(Tokens.Light) {
    lightColorScheme(
        primary = primary, onPrimary = onPrimary,
        secondary = ink, onSecondary = surface,
        background = bg, onBackground = ink,
        surface = surface, onSurface = ink,
        surfaceVariant = surfaceSunken, onSurfaceVariant = ink,
        outline = line,
        error = Color(0xFF9B1C1C), onError = Color.White,
    )
}
private val Dark = with(Tokens.Dark) {
    darkColorScheme(
        primary = primary, onPrimary = onPrimary,
        secondary = ink, onSecondary = surface,
        background = bg, onBackground = ink,
        surface = surface, onSurface = ink,
        surfaceVariant = surfaceSunken, onSurfaceVariant = ink,
        outline = line,
        error = Color(0xFFFF8A80), onError = Color.Black,
    )
}

private fun TextStyle.atk() = copy(fontFamily = Atkinson)

/** No text under 18 sp anywhere. */
private val Type = with(Tokens.Type) {
    Typography(
        displaySmall = display.atk(),
        headlineLarge = headline.atk(),
        headlineMedium = headline.atk(),
        titleLarge = title.atk(),
        titleMedium = bodyStrong.atk(),
        bodyLarge = body.atk(),
        bodyMedium = caption.atk(),
        bodySmall = caption.atk(),
        labelLarge = label.atk(),
        labelMedium = caption.copy(fontWeight = FontWeight.Bold).atk(),
        labelSmall = caption.atk(),
    )
}

@Composable
fun PanelTheme(content: @Composable () -> Unit) {
    val dark = isSystemInDarkTheme()
    CompositionLocalProvider(LocalPanelColors provides if (dark) DarkExtra else LightExtra) {
        MaterialTheme(colorScheme = if (dark) Dark else Light, typography = Type, content = content)
    }
}

/** Shorthand for the extra colours. */
val panelColors: PanelColors
    @Composable get() = LocalPanelColors.current
