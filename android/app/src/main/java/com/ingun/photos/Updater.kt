package com.ingun.photos

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.widget.ProgressBar
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * New versions, from the releases on GitHub, the way IngUn Explorer does it: the addresses used here have no hourly
 * limit, unlike GitHub's API. Android itself only accepts an update signed with the same key as the installed app.
 */
object Updater {
    private const val REPO = "erkawit/ingun-photo"
    const val FILE = "IngUn-Photos.apk"
    private const val SUM = "$FILE.sha256"

    class Update(val version: Version, val sum: String, val notes: String)

    private val source get() = Prefs.store.getString("updateSource", null)
    private val pages get() = source ?: "https://github.com/$REPO"
    private val raw get() = source?.let { "$it/raw" } ?: "https://raw.githubusercontent.com/$REPO"

    private fun open(url: String, follow: Boolean = true): HttpURLConnection = (URL(url).openConnection() as HttpURLConnection).apply {
        connectTimeout = 15000; readTimeout = 20000; instanceFollowRedirects = follow
        setRequestProperty("User-Agent", "IngUn-Photos")
    }

    private fun text(url: String): String? {
        val c = open(url)
        try {
            if (c.responseCode == 404) return null
            if (c.responseCode != 200) throw IOException("${c.responseCode}")
            return c.inputStream.use { String(it.readNBytesUpTo(2 shl 20)) }
        } finally { c.disconnect() }
    }

    private fun java.io.InputStream.readNBytesUpTo(n: Int): ByteArray {
        val o = java.io.ByteArrayOutputStream(); val b = ByteArray(8192)
        while (o.size() < n) { val k = read(b); if (k < 0) break; o.write(b, 0, k) }
        return o.toByteArray()
    }

    /** The newest version, if it is newer than this one and its file is ready. */
    fun find(lang: String): Update? {
        val now = Version.parse(BuildConfig.VERSION_NAME) ?: return null
        val c = open("$pages/releases/latest", follow = false)
        val v = try { c.responseCode; Version.parse((c.getHeaderField("Location") ?: "").substringAfterLast('/')) } finally { c.disconnect() } ?: return null
        if (v <= now) return null
        // The file is built after a release is published. Until it is there, nobody is told.
        val sum = sumOf(text("$pages/releases/download/v$v/$SUM") ?: "", FILE) ?: return null
        val log = runCatching { text("$raw/v$v/android/CHANGELOG.$lang.md") }.getOrNull() ?: runCatching { text("$raw/v$v/android/CHANGELOG.md") }.getOrNull() ?: ""
        return Update(v, sum, notesBetween(log, now, v))
    }

    private fun download(u: Update, to: File, stop: () -> Boolean, progress: (Int) -> Unit) {
        val c = open("$pages/releases/download/v${u.version}/$FILE")
        try {
            if (c.responseCode != 200) throw IOException("${c.responseCode}")
            val size = c.contentLength
            val d = MessageDigest.getInstance("SHA-256")
            var have = 0L
            c.inputStream.use { i -> to.outputStream().use { o ->
                val b = ByteArray(1 shl 16)
                while (true) { val k = i.read(b); if (k < 0) break; if (stop()) throw InterruptedException(); d.update(b, 0, k); o.write(b, 0, k); have += k; if (size > 0) progress((have * 100 / size).toInt()) }
            } }
            if (d.digest().joinToString("") { "%02x".format(it) } != u.sum) throw IOException("The file is not the one that was released")
        } catch (e: Throwable) { to.delete(); throw e } finally { c.disconnect() }
    }

    /** Looks once a day, without a word if there is nothing new. */
    fun auto(a: Screen) {
        val last = Prefs.store.getLong("updateLooked", 0)
        if (!Prefs.autoUpdate || System.currentTimeMillis() - last < 86_400_000) return
        a.later({ find(a.resources.configuration.locales[0].language) }) { r ->
            r.onSuccess { u -> Prefs.store.edit().putLong("updateLooked", System.currentTimeMillis()).apply(); if (u != null && u.version.toString() != Prefs.store.getString("updateSkipped", "")) offer(a, u) }
        }
    }

    fun check(a: Screen) {
        val busy = Busy(a, a.getString(R.string.update_looking))
        a.later({ find(a.resources.configuration.locales[0].language) }) { r ->
            busy.dismiss()
            r.onSuccess { if (it == null) a.say(R.string.update_none) else offer(a, it) }.onFailure { a.say(R.string.update_unreachable) }
        }
    }

    private fun offer(a: Screen, u: Update) {
        val s = Sheet(a, a.getString(R.string.update_title, u.version.toString()))
        if (u.notes.isNotEmpty()) s.pad(a.text(u.notes.replace(Regex("(?m)^[-*] "), "• ").replace("**", ""), 15f))
        s.pad(a.button(a.getString(R.string.update_now)) { s.dismiss(); get(a, u) })
        s.pad(a.button(a.getString(R.string.later), false) { Prefs.store.edit().putString("updateSkipped", u.version.toString()).apply(); s.dismiss() })
        s.show()
    }

    private fun get(a: Screen, u: Update) {
        val s = Sheet(a, a.getString(R.string.update_downloading))
        val bar = ProgressBar(a, null, android.R.attr.progressBarStyleHorizontal)
        var stop = false
        s.pad(bar)
        s.pad(a.button(a.getString(R.string.cancel), false) { stop = true; s.dismiss() })
        s.setCancelable(false)
        s.show()
        val f = Shared.file(a, FILE)
        a.later({ download(u, f, { stop }) { p -> main.post { bar.progress = p } } }) { r ->
            if (stop) return@later
            s.dismiss()
            r.onSuccess { install(a) }.onFailure { a.say(R.string.update_failed) }
        }
    }

    private var waiting = false

    private fun install(a: Screen) {
        if (!a.packageManager.canRequestPackageInstalls()) {
            waiting = true
            a.confirm(a.getString(R.string.update_allow_title), a.getString(R.string.update_allow_text), a.getString(R.string.open_settings), onNo = { waiting = false }) {
                Partners.start(a, Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${a.packageName}")))
            }
            return
        }
        waiting = false
        val i = Intent(Intent.ACTION_VIEW).setDataAndType(Shared.uri(a, File(Shared.dir(a), FILE)), "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        if (!Partners.start(a, i)) a.say(R.string.update_failed)
    }

    /** Goes on after the person allowed installing in the settings. */
    fun resume(a: Screen) { if (waiting && a.packageManager.canRequestPackageInstalls() && File(Shared.dir(a), FILE).exists()) install(a) }
}
