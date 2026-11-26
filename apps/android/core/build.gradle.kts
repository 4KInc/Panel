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
    systemProperty("panel.guided", rootProject.file("../../shared/panel-vectors/guided.json").absolutePath)
    testLogging { events("failed"); showStandardStreams = false }
}
