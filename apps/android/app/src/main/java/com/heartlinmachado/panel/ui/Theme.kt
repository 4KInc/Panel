package com.heartlinmachado.panel.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/** High contrast both ways; no text under 18 sp. */
private val Light = lightColorScheme(
    primary = Color(0xFF0B3D91), onPrimary = Color.White,
    secondary = Color(0xFF1F1F1F), onSecondary = Color.White,
    background = Color.White, onBackground = Color(0xFF111111),
    surface = Color.White, onSurface = Color(0xFF111111),
    surfaceVariant = Color(0xFFF0F0F0), onSurfaceVariant = Color(0xFF222222),
    error = Color(0xFFB00020), onError = Color.White,
)
private val Dark = darkColorScheme(
    primary = Color(0xFFFFD400), onPrimary = Color.Black,
    secondary = Color(0xFFEDEDED), onSecondary = Color.Black,
    background = Color(0xFF000000), onBackground = Color(0xFFF5F5F5),
    surface = Color(0xFF000000), onSurface = Color(0xFFF5F5F5),
    surfaceVariant = Color(0xFF1C1C1C), onSurfaceVariant = Color(0xFFEDEDED),
    error = Color(0xFFFF8A80), onError = Color.Black,
)

private val Type = Typography(
    headlineLarge = TextStyle(fontSize = 34.sp, fontWeight = FontWeight.Bold, lineHeight = 40.sp),
    headlineMedium = TextStyle(fontSize = 28.sp, fontWeight = FontWeight.Bold, lineHeight = 34.sp),
    titleLarge = TextStyle(fontSize = 24.sp, fontWeight = FontWeight.SemiBold, lineHeight = 30.sp),
    bodyLarge = TextStyle(fontSize = 20.sp, lineHeight = 28.sp),
    bodyMedium = TextStyle(fontSize = 18.sp, lineHeight = 26.sp),
    bodySmall = TextStyle(fontSize = 18.sp, lineHeight = 24.sp),
    labelLarge = TextStyle(fontSize = 20.sp, fontWeight = FontWeight.SemiBold),
    labelMedium = TextStyle(fontSize = 18.sp, fontWeight = FontWeight.SemiBold),
    labelSmall = TextStyle(fontSize = 18.sp),
)

@Composable
fun PanelTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = if (isSystemInDarkTheme()) Dark else Light, typography = Type, content = content)
}
