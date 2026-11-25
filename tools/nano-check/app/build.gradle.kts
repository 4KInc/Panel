// Throwaway check: can a third-party app use Gemini Nano through the ML Kit GenAI Prompt API?
plugins {
    id("com.android.application")
}

android {
    namespace = "com.heartlinmachado.nanocheck"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.heartlinmachado.nanocheck"
        minSdk = 26 // Prompt API minimum
        targetSdk = 36
        versionCode = 1
        versionName = "0.1"
    }
    buildTypes {
        debug { isMinifyEnabled = false }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    // Latest on Google Maven (2026-11-25); the get-started page shows beta4.
    implementation("com.google.mlkit:genai-prompt:1.0.0-beta5")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0")
}
