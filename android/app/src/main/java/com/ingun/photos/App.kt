package com.ingun.photos

import android.app.Application
import android.content.Context

class App : Application() {
    override fun attachBaseContext(base: Context) {
        super.attachBaseContext(base)
        Prefs.store = base.getSharedPreferences("settings", Context.MODE_PRIVATE)
    }

    override fun onCreate() {
        super.onCreate()
        it = this
        Fonts.load(this)
        Export.channel(this)
        Nearby.init(this)
    }

    override fun onTrimMemory(level: Int) { super.onTrimMemory(level); if (level >= TRIM_MEMORY_BACKGROUND) Thumbs.trim() }

    companion object { lateinit var it: App; private set }
}
