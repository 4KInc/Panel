package com.heartlinmachado.panel.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MotionScheme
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

/** Atkinson Hyperlegible Mono: numbers, keycaps, counters (tabular). CJK falls back to the system. */
val AtkinsonMono = FontFamily(
    Font(R.font.atkinson_mono_medium, FontWeight.Medium),
    Font(R.font.atkinson_mono_bold, FontWeight.Bold),
)

/** Doto (dot matrix): the wordmark only, always with a text alternative. */
val Doto = FontFamily(Font(R.font.doto_black, FontWeight.Black), Font(R.font.doto_extrabold, FontWeight.ExtraBold))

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
    /** Dividers only. */
    val outline: Color,
    /** Amber used as text (darker on light). */
    val accentText: Color,
    /** Standby LED: answered on this device. */
    val device: Color,
    /** Answered or read online. */
    val cloud: Color,
    /** Warning lamp: hold verbs, can't-do glyph. */
    val hold: Color,
    val keycapLip: Color,
    /** The mask over the photo around the lit control. */
    val spotlight: Color,
)

private val LightExtra = with(Tokens.Light) {
    PanelColors(surfaceSunken, inkMuted, line, press, onPress, pressHalo, found, scrim, outline, accentText, device, cloud, hold, keycapLip, spotlight)
}
private val DarkExtra = with(Tokens.Dark) {
    PanelColors(surfaceSunken, inkMuted, line, press, onPress, pressHalo, found, scrim, outline, accentText, device, cloud, hold, keycapLip, spotlight)
}
val LocalPanelColors = staticCompositionLocalOf { LightExtra }

/** Graphite buttons on enamel (glass in dark). From design/tokens.json via Tokens.kt. */
private val Light = with(Tokens.Light) {
    lightColorScheme(
        primary = primary, onPrimary = onPrimary,
        secondary = ink, onSecondary = surface,
        background = bg, onBackground = ink,
        surface = surface, onSurface = ink,
        surfaceVariant = surfaceSunken, onSurfaceVariant = ink,
        surfaceContainer = surfaceSunken, surfaceContainerHigh = surfaceSunken,
        secondaryContainer = surfaceSunken, onSecondaryContainer = ink,
        outline = line, outlineVariant = outline,
        error = hold, onError = Color.White,
    )
}
private val Dark = with(Tokens.Dark) {
    darkColorScheme(
        primary = primary, onPrimary = onPrimary,
        secondary = ink, onSecondary = surface,
        background = bg, onBackground = ink,
        surface = surface, onSurface = ink,
        surfaceVariant = surfaceSunken, onSurfaceVariant = ink,
        surfaceContainer = surfaceSunken, surfaceContainerHigh = surfaceSunken,
        secondaryContainer = surfaceSunken, onSecondaryContainer = ink,
        outline = line, outlineVariant = outline,
        error = hold, onError = Color.Black,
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

/** Pilot Light roles the Material scale has no slot for. */
object PanelType {
    val verb @Composable get() = Tokens.Type.verb.atk()
    val meaning @Composable get() = Tokens.Type.meaning.copy(fontWeight = FontWeight.Normal).atk()
    val keycapLabel @Composable get() = Tokens.Type.keycapLabel.copy(fontFamily = AtkinsonMono, fontFeatureSettings = "tnum")
    val counter @Composable get() = Tokens.Type.counter.copy(fontFamily = AtkinsonMono, fontFeatureSettings = "tnum")
    val wordmark @Composable get() = Tokens.Type.wordmark.copy(fontFamily = Doto)
}

/** Material 3 Expressive: spring motion for the photo and keycaps (text subtrees use standard). */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun PanelTheme(content: @Composable () -> Unit) {
    val dark = isSystemInDarkTheme()
    CompositionLocalProvider(LocalPanelColors provides if (dark) DarkExtra else LightExtra) {
        MaterialExpressiveTheme(
            colorScheme = if (dark) Dark else Light,
            motionScheme = MotionScheme.expressive(),
            typography = Type,
            content = content,
        )
    }
}

/** Shorthand for the extra colours. */
val panelColors: PanelColors
    @Composable get() = LocalPanelColors.current
