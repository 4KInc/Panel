package com.heartlinmachado.panel

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import com.google.firebase.Firebase
import com.google.firebase.appcheck.appCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory
import com.google.firebase.initialize
import com.heartlinmachado.panel.ai.PanelAi
import com.heartlinmachado.panel.ai.RemoteSettings
import com.heartlinmachado.panel.data.PanelDb

/**
 * Firebase + App Check, and the app's single instances. The demo build is sideloaded, so Play
 * Integrity can't verify it: it uses the App Check debug provider, whose token is registered in the
 * console (docs/ANDROID.md). Panel never logs or stores that token itself.
 */
class PanelApp : Application() {
    lateinit var ai: PanelAi
        private set
    val remote by lazy { RemoteSettings() }
    val db by lazy { PanelDb.get(this) }

    override fun onCreate() {
        super.onCreate()
        Firebase.initialize(this)
        Firebase.appCheck.installAppCheckProviderFactory(DebugAppCheckProviderFactory.getInstance())
        ai = PanelAi()
    }

    fun online(): Boolean {
        val cm = getSystemService(ConnectivityManager::class.java) ?: return false
        val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    }

    /** "Only answer on this device" (off by default), kept on this device. */
    var deviceOnly: Boolean
        get() = getSharedPreferences("panel", Context.MODE_PRIVATE).getBoolean("deviceOnly", false)
        set(v) = getSharedPreferences("panel", Context.MODE_PRIVATE).edit().putBoolean("deviceOnly", v).apply()
}
