package com.heartlinmachado.panel.ai

import com.google.firebase.Firebase
import com.google.firebase.remoteconfig.remoteConfig
import com.google.firebase.remoteconfig.remoteConfigSettings
import kotlinx.coroutines.tasks.await

/**
 * Remote Config, read only (as on web, apps/web/src/ai/remote.ts): the `cloud_checks_enabled` kill
 * switch, which every cloud AI call checks first, and the `code_checks` rule toggles (JSON).
 * Fetched lazily; offline keeps the last activated values or the defaults.
 */
class RemoteSettings {
    private val rc by lazy {
        Firebase.remoteConfig.apply {
            setConfigSettingsAsync(remoteConfigSettings { minimumFetchIntervalInSeconds = 3600 })
            setDefaultsAsync(mapOf("cloud_checks_enabled" to true, "code_checks" to "{}"))
        }
    }

    private suspend fun ready() = rc.also { runCatching { it.fetchAndActivate().await() } }

    suspend fun cloudEnabled(): Boolean = runCatching { ready().getBoolean("cloud_checks_enabled") }.getOrDefault(true)

    suspend fun codeChecks(): String = runCatching { ready().getString("code_checks") }.getOrDefault("{}")
}
