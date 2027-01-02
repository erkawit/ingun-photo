package com.ingun.photos

import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch

class SettingsActivity : Screen() {
    private lateinit var list: LinearLayout

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        list = column()
        val top = line(icon(R.drawable.ic_back, R.string.back) { finish() }, text(getString(R.string.settings), 20f, true).apply { setPadding(dp(4), 0, 0, 0) }).apply { minimumHeight = dp(56) }
        val scroll = ScrollView(this).apply { addView(list); clipToPadding = false }
        setContentView(column(top, scroll.apply { layoutParams = row(-1, 0, 1f) }).apply { insets { setPadding(it.left, it.top, it.right, 0); scroll.setPadding(0, 0, 0, it.bottom) } })
    }

    override fun onStart() { super.onStart(); fill(); Updater.resume(this) }

    private fun head(id: Int) = list.addView(text(getString(id), 14f, true, getColor(R.color.accent)).apply { setPadding(dp(20), dp(20), dp(20), dp(6)) })

    private fun item(icon: Int, name: String, detail: String?, end: View? = null, f: () -> Unit) = list.addView(line(
        ImageView(this).apply { setImageResource(icon); setColorFilter(getColor(R.color.ink)); layoutParams = row(dp(24), dp(24)).apply { marginEnd = dp(18) } },
        column(text(name, 16f)).apply { if (!detail.isNullOrEmpty()) addView(text(detail, 13f, color = getColor(R.color.faint))); layoutParams = row(0, WRAP_CONTENT, 1f) },
    ).apply { if (end != null) addView(end); minimumHeight = dp(60); setPadding(dp(20), dp(10), dp(16), dp(10)); touch(radius = 0); setOnClickListener { f() } })

    private fun switch(icon: Int, name: Int, detail: Int, on: Boolean, f: () -> Unit) = item(icon, getString(name), getString(detail), Switch(this).apply { isChecked = on; isClickable = false; isFocusable = false }, f)

    private fun fill() {
        list.removeAllViews()
        head(R.string.looks)
        val themes = listOf(R.string.system, R.string.light, R.string.dark).map(::getString)
        item(R.drawable.ic_theme, getString(R.string.theme), themes[Prefs.theme]) { choose(getString(R.string.theme), themes, Prefs.theme) { Prefs.theme = it; recreate() } }
        val codes = listOf("") + Prefs.languages.keys
        val names = listOf(getString(R.string.system)) + Prefs.languages.values
        item(R.drawable.ic_language, getString(R.string.language), names[codes.indexOf(Prefs.language).coerceAtLeast(0)]) { choose(getString(R.string.language), names, codes.indexOf(Prefs.language)) { Prefs.language = codes[it]; recreate() } }

        head(R.string.default_app)
        val image = usual("image/jpeg"); val video = usual("video/mp4")
        item(R.drawable.ic_photo, getString(R.string.default_photos), if (image == packageName) getString(R.string.default_yes) else getString(R.string.default_no, label(image))) { makeDefault("image/jpeg", image) }
        item(R.drawable.ic_film, getString(R.string.default_videos), if (video == packageName) getString(R.string.default_yes) else getString(R.string.default_no, label(video))) { makeDefault("video/mp4", video) }

        head(R.string.photos)
        if (Library.partly(this) || !Library.allowed(this)) item(R.drawable.ic_shield, getString(R.string.all_access), getString(R.string.partly)) { appSettings() }
        if (Build.VERSION.SDK_INT >= 31) switch(R.drawable.ic_delete, R.string.manage, R.string.manage_text, Actions.canManage(this)) {
            Partners.start(this, Intent(Settings.ACTION_REQUEST_MANAGE_MEDIA, Uri.parse("package:$packageName")))
        }

        head(R.string.cloudshare)
        item(R.drawable.ic_cloudshare, getString(R.string.cs_use), Nearby.describe(this), Switch(this).apply { isChecked = Nearby.wanted; isClickable = false; isFocusable = false }) { Nearby.wanted = !Nearby.wanted; fill() }

        head(R.string.updates)
        switch(R.drawable.ic_update, R.string.update_auto, R.string.update_auto_text, Prefs.autoUpdate) { Prefs.autoUpdate = !Prefs.autoUpdate; fill() }
        item(R.drawable.ic_reset, getString(R.string.update_check), getString(R.string.version, BuildConfig.VERSION_NAME)) { Updater.check(this) }

        head(R.string.partners)
        for (p in Partners.App.values()) item(R.drawable.ic_apps, p.title, getString(if (packageManager.getLaunchIntentForPackage(p.pkg) != null) R.string.installed else R.string.get_app)) {
            packageManager.getLaunchIntentForPackage(p.pkg)?.let { Partners.start(this, it) } ?: Partners.web(this, p.site)
        }

        head(R.string.about)
        item(R.drawable.ic_info, getString(R.string.app_name), getString(R.string.about_text)) { licenses() }
        list.addView(ImageView(this).apply { setImageResource(R.drawable.logo) }, row(dp(72), dp(72)).apply { gravity = Gravity.CENTER_HORIZONTAL; setMargins(0, dp(24), 0, dp(32)) })
    }

    /** The app that opens this kind of file without asking; "android" is the question itself. */
    private fun usual(type: String) = packageManager.resolveActivity(Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse("content://media/external/images/media/1"), type), android.content.pm.PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName ?: ""

    private fun label(pkg: String) = if (pkg.isEmpty() || pkg == "android" || pkg.contains("resolver")) getString(R.string.default_asks) else runCatching { packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString() }.getOrDefault(pkg)

    private fun makeDefault(type: String, now: String) {
        if (now == packageName) return appSettings()
        val real = Library.all.find { it.video == type.startsWith("video") }
        val asks = now.isEmpty() || now == "android" || now.contains("resolver")
        // While another app is the usual one, Android only lets the person clear that in its settings.
        confirm(getString(R.string.default_app), if (asks) getString(R.string.default_how) else getString(R.string.default_clear, label(now)), getString(R.string.next)) {
            if (asks && real != null) Partners.start(this, Intent(Intent.ACTION_VIEW).setDataAndType(real.uri, real.mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
            else Partners.start(this, Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${if (asks) packageName else now}")))
        }
    }

    private fun appSettings() { Partners.start(this, Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))) }

    private fun licenses() {
        val s = Sheet(this, getString(R.string.licenses))
        s.pad(text("AndroidX, Media3, Material Symbols: Apache License 2.0\nGuava: Apache License 2.0\nKotlin: Apache License 2.0\nAnuphan, Kanit, Mitr, Sriracha, Itim, Chonburi, Charm: SIL Open Font License 1.1, Cadson Demak", 14f))
        s.show()
    }
}
