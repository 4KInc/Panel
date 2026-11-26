package com.heartlinmachado.panel

import android.app.Application
import com.google.firebase.Firebase
import com.google.firebase.appcheck.appCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory
import com.google.firebase.initialize

/**
 * Firebase + App Check. The demo build is sideloaded, so Play Integrity can't verify it: it uses the
 * App Check debug provider, whose token is registered in the console (docs/ANDROID.md). The token is
 * never logged by Panel, never committed.
 */
class PanelApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Firebase.initialize(this)
        Firebase.appCheck.installAppCheckProviderFactory(DebugAppCheckProviderFactory.getInstance())
    }
}
