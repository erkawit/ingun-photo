package com.ingun.photos

import android.app.Activity
import android.content.Context
import android.content.SharedPreferences
import android.content.res.Configuration
import java.util.Locale

/** The settings, and the language and theme they lead to. */
object Prefs {
    lateinit var store: SharedPreferences

    /** Languages offered, by code. The system's own setting is the empty one. */
    val languages = linkedMapOf(
        "en" to "English", "th" to "ไทย", "zh" to "简体中文", "ja" to "日本語", "ko" to "한국어", "vi" to "Tiếng Việt",
        "in" to "Bahasa Indonesia", "de" to "Deutsch", "fr" to "Français", "es" to "Español", "pt" to "Português", "ru" to "Русский",
    )

    var language: String
        get() = store.getString("language", "")!!
        set(v) = store.edit().putString("language", v).apply()

    /** 0 follows the system, 1 is light, 2 is dark. */
    var theme: Int
        get() = store.getInt("theme", 0)
        set(v) = store.edit().putInt("theme", v).apply()
    var columns: Int
        get() = store.getInt("columns", 4)
        set(v) = store.edit().putInt("columns", v).apply()

    /** 0 is JPEG, 1 is PNG, 2 is WebP. */
    var format: Int
        get() = store.getInt("format", 0)
        set(v) = store.edit().putInt("format", v).apply()
    var quality: Int
        get() = store.getInt("quality", 95)
        set(v) = store.edit().putInt("quality", v).apply()
    var autoUpdate: Boolean
        get() = store.getBoolean("autoUpdate", true)
        set(v) = store.edit().putBoolean("autoUpdate", v).apply()

    /** Android 10 and older have no favourites of their own. */
    var favorites: Set<String>
        get() = store.getStringSet("favorites", emptySet())!!
        set(v) = store.edit().putStringSet("favorites", v).apply()

    /** The albums of the person's own making, as [Groups] writes them. */
    var groups: String
        get() = store.getString("groups", "")!!
        set(v) = store.edit().putString("groups", v).apply()

    fun wrap(base: Context): Context {
        if (!::store.isInitialized) store = base.getSharedPreferences("settings", Context.MODE_PRIVATE)
        val c = Configuration()
        // Unset, so that whatever the system says about it goes on.
        c.fontScale = 0f
        if (language.isNotEmpty()) c.setLocale(Locale.forLanguageTag(if (language == "in") "id" else language))
        if (theme != 0) c.uiMode = if (theme == 1) Configuration.UI_MODE_NIGHT_NO else Configuration.UI_MODE_NIGHT_YES
        return if (language.isEmpty() && theme == 0) base else base.createConfigurationContext(c)
    }

    fun look(a: Activity) = "$language $theme ${a.applicationContext.resources.configuration.let { "${it.locales.toLanguageTags()} ${it.uiMode}" }}"
}
