plugins {
    id("com.android.application") version "9.5.2" apply false
    // genai-prompt beta5 is compiled with Kotlin 2.4; AGP's built-in Kotlin uses this version.
    id("org.jetbrains.kotlin.android") version "2.4.0" apply false
}
