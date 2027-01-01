package com.ingun.photos

import android.app.Activity
import android.app.AlertDialog
import android.app.Application
import android.content.ContentValues
import android.content.Context
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.Settings
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.webkit.MimeTypeMap
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import java.io.File

/**
 * CloudShare on the phone: runs while the app is on the screen, asks before anything comes in, and puts what
 * arrives into the library. The work itself is in [CloudShare].
 */
object Nearby : CloudShare.Host {
    private lateinit var app: Application
    private val main = Handler(Looper.getMainLooper())
    val share by lazy { CloudShare(this) }
    private val watchers = LinkedHashSet<() -> Unit>()
    private var front: Activity? = null
    private var shown = 0
    private var lock: WifiManager.MulticastLock? = null
    /** Stops once the app has been out of sight for a while, but not in the middle of a transfer. */
    private val rest: Runnable = object : Runnable {
        override fun run() {
            if (shown > 0) return
            if (share.sending == null && share.incoming.isEmpty() && share.offer == null) off() else main.postDelayed(this, 30_000)
        }
    }

    var wanted: Boolean
        get() = Prefs.store.getBoolean("cloudShare", false)
        set(v) {
            Prefs.store.edit().putBoolean("cloudShare", v).apply()
            if (v) on() else off()
            changed()
        }

    fun init(a: Application) {
        app = a
        a.registerActivityLifecycleCallbacks(object : Application.ActivityLifecycleCallbacks {
            override fun onActivityResumed(x: Activity) { front = x; ask() }
            override fun onActivityPaused(x: Activity) { if (front === x) front = null }
            override fun onActivityStarted(x: Activity) { shown++; main.removeCallbacks(rest); if (wanted) on() }
            // Others find the phone only while the app is open, as in IngUn Explorer. What is on its way still finishes.
            override fun onActivityStopped(x: Activity) { shown--; if (shown == 0) main.postDelayed(rest, 30_000) }
            override fun onActivityCreated(x: Activity, s: Bundle?) {}
            override fun onActivitySaveInstanceState(x: Activity, s: Bundle) {}
            override fun onActivityDestroyed(x: Activity) {}
        })
    }

    private fun on() {
        if (share.running) return
        work.execute {
            try {
                synchronized(this) {
                    share.start()
                    // Without it many phones drop messages sent to everyone on the network.
                    if (lock == null) lock = app.getSystemService(WifiManager::class.java)?.createMulticastLock("cloudshare")?.apply { setReferenceCounted(false); acquire() }
                }
            } catch (e: Exception) {
                main.post { app.say(Prefs.wrap(app).getString(R.string.failed) + ": " + (e.message ?: "")) }
            }
        }
    }

    private fun off() {
        work.execute {
            synchronized(this) {
                share.stop()
                lock?.release()
                lock = null
            }
        }
    }

    // ---- what the work tells

    override val name: String
        get() = (Settings.Global.getString(app.contentResolver, "device_name") ?: Build.MODEL).ifBlank { Build.MODEL }
    override val identityFile get() = File(app.filesDir, "cloudshare-id.json")
    override val inbox get() = File(app.cacheDir, "cloudshare")

    override fun changed() {
        main.post {
            watchers.toList().forEach { it() }
            ask()
        }
    }

    override fun arrived(from: String, files: List<File>, complete: Boolean) {
        val c = Prefs.wrap(app)
        var kept = 0
        for (f in files) if (f.isFile && runCatching { keep(f) }.isSuccess) kept++
        main.post {
            Library.load(app)
            c.say(if (complete && kept == files.size) c.getString(R.string.cs_received, kept, from, "Pictures/CloudShare") else c.getString(R.string.cs_failed, from))
        }
    }

    override fun sent(result: String, to: String, count: Int) {
        main.post {
            val c = Prefs.wrap(app)
            when (result) {
                "sent" -> c.say(c.getString(R.string.cs_sent, count, to))
                "declined" -> c.say(c.getString(R.string.cs_declined, to))
                "unreachable" -> c.say(c.getString(R.string.cs_unreachable, to))
                "failed" -> c.say(c.getString(R.string.cs_send_failed, to))
            }
        }
    }

    /** Photos and videos go to the library, other files where downloads go. */
    private fun keep(f: File) {
        val mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(f.extension.lowercase()) ?: "application/octet-stream"
        if (mime.startsWith("image/") || mime.startsWith("video/")) {
            Library.add(app, f.name, mime, "Pictures/CloudShare", f.lastModified()) { o -> f.inputStream().use { it.copyTo(o) } }
            return
        }
        if (Build.VERSION.SDK_INT >= 29) {
            val r = app.contentResolver
            val v = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, f.name)
                put(MediaStore.MediaColumns.MIME_TYPE, mime)
                put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/CloudShare")
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val uri = r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v) ?: error("no room")
            try {
                r.openOutputStream(uri)!!.use { o -> f.inputStream().use { it.copyTo(o) } }
                r.update(uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
            } catch (e: Throwable) {
                r.delete(uri, null, null)
                throw e
            }
        } else {
            @Suppress("DEPRECATION")
            val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "CloudShare").apply { mkdirs() }
            var to = File(dir, f.name)
            var n = 2
            while (to.exists()) to = File(dir, "${f.nameWithoutExtension} (${n++})${if (f.extension.isEmpty()) "" else "." + f.extension}")
            f.copyTo(to)
        }
    }

    // ---- someone nearby wants to send something

    private var asking: Pair<String, AlertDialog>? = null

    private fun ask() {
        val o = share.offer?.takeIf { it.code.isNotEmpty() && !answered(it) }
        if (asking != null && asking!!.first != o?.id) { runCatching { asking!!.second.dismiss() }; asking = null }
        val a = front ?: return
        if (o == null || asking != null) return
        val c = a
        val body = c.column(
            c.text("${o.first} · ${sizeText(c, o.bytes)}", 15f),
            code(c, o.code),
            c.text(c.getString(R.string.cs_code), 13f, color = c.getColor(R.color.faint)),
        ).apply { setPadding(c.dp(24), c.dp(8), c.dp(24), 0) }
        val d = AlertDialog.Builder(c).setTitle(c.getString(R.string.cs_offer, o.from, o.count.toInt())).setView(body).setCancelable(false)
            .setPositiveButton(R.string.cs_accept) { _, _ -> decide(o, true, c) }
            .setNegativeButton(R.string.cs_decline) { _, _ -> decide(o, false, c) }
            .create()
        asking = o.id to d
        d.show()
    }

    private val decided = HashSet<String>()
    private fun answered(o: CloudShare.Offer) = o.id in decided

    private fun decide(o: CloudShare.Offer, yes: Boolean, c: Context) {
        decided += o.id
        asking = null
        share.answer(o, yes)
        if (yes) c.say(c.getString(R.string.cs_receiving, o.from))
    }

    private fun code(c: Context, digits: String) = LinearLayout(c).apply {
        gravity = Gravity.CENTER
        contentDescription = digits
        for (d in digits) addView(c.text(d.toString(), 30f, true).apply {
            gravity = Gravity.CENTER
            background = shape(c.getColor(R.color.line), c.dp(10).toFloat())
            setPadding(c.dp(12), c.dp(6), c.dp(12), c.dp(6))
        }, row(WRAP_CONTENT).apply { setMargins(c.dp(4), c.dp(14), c.dp(4), c.dp(8)) })
    }

    // ---- sending

    /** Chooses a device nearby and sends the pictures to it. */
    fun send(a: Screen, l: List<Media>) {
        if (l.isEmpty()) return
        if (!wanted) {
            a.confirm(a.getString(R.string.cs_send), a.getString(R.string.cs_help), a.getString(R.string.cs_use)) { wanted = true; send(a, l) }
            return
        }
        val s = Sheet(a, a.getString(R.string.cs_choose, l.size))
        var started = false
        val draw: () -> Unit = {
            s.body.removeAllViews()
            val x = share.sending
            if (started && x == null) s.dismiss()
            else if (x != null) {
                started = true
                val waiting = !x.sending
                s.pad(a.text(a.getString(if (waiting) R.string.cs_waiting else R.string.cs_sending, x.to), 17f, true))
                if (waiting) {
                    s.pad(code(a, x.code.ifEmpty { "····" }))
                    s.pad(a.text(a.getString(R.string.cs_code), 13f, color = a.getColor(R.color.faint)))
                } else {
                    s.pad(ProgressBar(a, null, android.R.attr.progressBarStyleHorizontal).apply { max = 1000; progress = (x.done.get() * 1000 / maxOf(1L, x.total)).toInt() })
                    s.pad(a.text("${sizeText(a, x.done.get())} / ${sizeText(a, x.total)}", 13f, color = a.getColor(R.color.faint)))
                }
                s.pad(a.button(a.getString(R.string.cancel), false) { share.cancel() })
            } else {
                val found = share.devices.values.sortedBy { it.name.lowercase() }
                if (found.isEmpty()) s.pad(a.line(ProgressBar(a).apply { layoutParams = row(a.dp(22), a.dp(22)).apply { marginEnd = a.dp(14) } }, a.text(a.getString(R.string.cs_looking), 15f)))
                for (d in found) s.body.addView(a.line(
                    ImageView(a).apply { setImageResource(R.drawable.ic_cloudshare); setColorFilter(a.getColor(R.color.ink)); layoutParams = row(a.dp(24), a.dp(24)).apply { marginEnd = a.dp(18) } },
                    a.column(a.text(d.name, 16f), a.text(systemName(d.system), 13f, color = a.getColor(R.color.faint))).apply { layoutParams = row(0, WRAP_CONTENT, 1f) },
                ).apply {
                    minimumHeight = a.dp(56)
                    setPadding(a.dp(20), a.dp(8), a.dp(20), a.dp(8))
                    touch(radius = 0)
                    setOnClickListener { started = true; share.send(d, l.map { m -> CloudShare.Source(m.name, m.size) { a.contentResolver.openInputStream(m.uri) ?: error("gone") } }) }
                })
                s.pad(a.text(a.getString(R.string.cs_help), 13f, color = a.getColor(R.color.faint)))
            }
        }
        watchers += draw
        s.setOnDismissListener { watchers -= draw }
        draw()
        s.show()
    }

    private fun systemName(os: String) = when (os) {
        "android" -> "Android"
        "windows" -> "Windows"
        "macos" -> "macOS"
        "linux" -> "Linux"
        "ios" -> "iOS"
        else -> os
    }

    /** The switch in the settings. */
    fun describe(c: Context): String = if (wanted) c.getString(R.string.cs_this, name) + "\n" + c.getString(R.string.cs_where) else c.getString(R.string.cs_help)
}
