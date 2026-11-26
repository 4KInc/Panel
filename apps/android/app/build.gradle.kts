// Panel for Android. No Firebase Analytics (never add firebase-analytics). Sideloaded APK.
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.gms.google-services")
    id("com.google.devtools.ksp")
}

android {
    namespace = "com.heartlinmachado.panel"
    // compileSdk 37.1: the current AndroidX/Compose releases require it.
    compileSdk {
        version = release(37) { minorApiLevel = 1 }
    }
    defaultConfig {
        applicationId = "com.heartlinmachado.panel"
        minSdk = 26 // ML Kit GenAI Prompt API (and firebase-ai-ondevice) minimum
        targetSdk = 36
        versionCode = 1
        versionName = "0.1"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        // adb test hooks (import, open, ask, cloud, spike): off unless a plain debug build.
        buildConfigField("boolean", "DEV_HOOKS", "false")
    }
    buildTypes {
        debug {
            isMinifyEnabled = false
            // A judge build (-Pjudge) is never given the hooks, even when built as debug.
            buildConfigField("boolean", "DEV_HOOKS", (!project.hasProperty("judge")).toString())
        }
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    // Firebase AI Logic: cloud + hybrid. The on-device module isn't in the BoM yet, so both are pinned.
    implementation("com.google.firebase:firebase-ai:18.2.0")
    implementation("com.google.firebase:firebase-ai-ondevice:16.0.0-beta08") // → genai-prompt 1.0.0-beta5
    // App Check: debug provider for the sideloaded demo build (Play Integrity can't verify a sideload).
    implementation("com.google.firebase:firebase-appcheck-debug:20.1.0")
    // ML Kit Prompt API directly, for the compatibility spike (same version firebase-ai-ondevice uses).
    implementation("com.google.mlkit:genai-prompt:1.0.0-beta5")

    implementation(platform("androidx.compose:compose-bom:2026.11.01"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.core:core-ktx:1.19.1")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.11.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.13.0")

    // The pure-Kotlin port of packages/panel-core.
    implementation(project(":core"))
    // Remote Config, read only: the cloud_checks_enabled kill switch and code_checks rule toggles.
    implementation("com.google.firebase:firebase-config:24.0.1")
    // Teach: the photo (CameraX) and its orientation (EXIF).
    implementation("androidx.camera:camera-camera2:1.7.0")
    implementation("androidx.camera:camera-lifecycle:1.7.0")
    implementation("androidx.camera:camera-view:1.7.0")
    implementation("androidx.exifinterface:exifinterface:1.4.2")
    // Saved panels (map, photo path, tasks, recipes, corrections) on this device only.
    implementation("androidx.room:room-runtime:2.8.5")
    implementation("androidx.room:room-ktx:2.8.5")
    ksp("androidx.room:room-compiler:2.8.5")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.11.0")
    androidTestImplementation(platform("androidx.compose:compose-bom:2026.11.01"))
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
    androidTestImplementation("androidx.test:runner:1.7.0")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}
