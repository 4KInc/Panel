// Versions checked on Google Maven / Maven Central, 2026-11-25 (see docs/ANDROID.md).
plugins {
    id("com.android.application") version "9.5.2" apply false
    // ML Kit genai-prompt beta5 is compiled with Kotlin 2.4; AGP's built-in Kotlin uses this version.
    id("org.jetbrains.kotlin.android") version "2.4.0" apply false
    id("org.jetbrains.kotlin.jvm") version "2.4.0" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.4.0" apply false
    id("com.google.gms.google-services") version "4.6.0" apply false
    // KSP 2.3.x is versioned apart from Kotlin; it runs Room's annotation processor.
    id("com.google.devtools.ksp") version "2.3.14" apply false
}
