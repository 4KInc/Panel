// Panel core (pure Kotlin, no Android): the port of packages/panel-core. Checked against
// shared/panel-vectors/vectors.json by VectorsTest (every vector must pass).
plugins {
    id("org.jetbrains.kotlin.jvm")
}

// Same JDK as the build (21), emitting Java 17 bytecode like the app module.
java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}
kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }

// The answer templates (shared/panel-locales/answers.json) ship as a classpath resource, read by
// Locale.kt at runtime; the app packages the core jar's resources into the APK. Only answers.json:
// english-main.json in the same folder is a 2 MB test baseline for the TypeScript.
sourceSets {
    main {
        resources.srcDir(rootProject.file("../../shared/panel-locales"))
        resources.include("answers.json")
    }
}

dependencies {
    // JSON for the model's answers (JsonElement API only; no serialization plugin needed).
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.13.0")
    testImplementation(kotlin("test"))
    testImplementation("junit:junit:4.13.2")
}

tasks.test {
    useJUnit()
    // The vectors file lives at the repo root.
    systemProperty("panel.vectors", rootProject.file("../../shared/panel-vectors/vectors.json").absolutePath)
    systemProperty("panel.purifier", rootProject.file("../../shared/panel-vectors/purifier.json").absolutePath)
    systemProperty("panel.languages", rootProject.file("../../shared/panel-vectors/languages.json").absolutePath)
    systemProperty("panel.chips", rootProject.file("../../shared/panel-vectors/chips.json").absolutePath)
    systemProperty("panel.guided", rootProject.file("../../shared/panel-vectors/guided.json").absolutePath)
    systemProperty("panel.coverage", rootProject.file("../../shared/panel-vectors/coverage.json").absolutePath)
    testLogging { events("failed"); showStandardStreams = false }
}
