package com.ingun.photos

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.net.Uri
import android.os.Environment

/** The other IngUn apps, and every other way to hand a picture on. */
object Partners {
    enum class App(val pkg: String, val title: String, val site: String) {
        EXPLORER("com.ingun.explorer", "IngUn Explorer", "https://ingun-explorer.vercel.app/#download"),
        COMPRESS("com.ingun.compress", "IngUn Compress", "https://ingun-compress.vercel.app/#download"),
        ANTIVIRUS("com.ingun.antivirus", "IngUn Antivirus", "https://ingun-antivirus.vercel.app/#download"),
        MEDIA("com.ingun.media", "IngUn Media", "https://ingun-media.vercel.app/#download"),
    }

    fun start(a: Activity, i: Intent): Boolean = try {
        a.startActivity(i); true
    } catch (_: ActivityNotFoundException) { false } catch (_: SecurityException) { false }

    fun web(a: Activity, url: String) { if (!start(a, Intent(Intent.ACTION_VIEW, Uri.parse(url)))) a.say(R.string.no_app) }

    fun send(l: List<Uri>, mimes: List<String>): Intent {
        val kinds = mimes.distinct()
        val i = Intent(if (l.size == 1) Intent.ACTION_SEND else Intent.ACTION_SEND_MULTIPLE)
        i.type = kinds.singleOrNull() ?: kinds.map { it.substringBefore('/') }.distinct().singleOrNull()?.let { "$it/*" } ?: "*/*"
        if (l.size == 1) i.putExtra(Intent.EXTRA_STREAM, l[0]) else i.putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(l))
        // The right to read the files travels with the clip.
        i.clipData = ClipData.newRawUri(null, l[0]).apply { l.drop(1).forEach { addItem(ClipData.Item(it)) } }
        return i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }

    fun share(a: Activity, l: List<Uri>, mimes: List<String>) {
        if (l.size > 500) return a.say(R.string.too_many)
        start(a, Intent.createChooser(send(l, mimes), null))
    }

    private fun hand(a: Activity, app: App, i: Intent) {
        if (start(a, i.setPackage(app.pkg))) return
        a.confirm(a.getString(R.string.missing_title, app.title), a.getString(R.string.missing_text), a.getString(R.string.get_app)) { web(a, app.site) }
    }

    fun compress(a: Activity, l: List<Media>) = if (l.size > 500) a.say(R.string.too_many) else hand(a, App.COMPRESS, send(l.map { it.uri }, l.map { it.mime }))
    fun check(a: Activity, m: Media) = hand(a, App.ANTIVIRUS, send(listOf(m.uri), listOf(m.mime)))
    fun play(a: Activity, m: Media) = hand(a, App.MEDIA, Intent(Intent.ACTION_VIEW).setDataAndType(m.uri, m.mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))

    /** Opens the folder that the picture is in. */
    fun folder(a: Activity, m: Media) {
        val root = Environment.getExternalStorageDirectory().path + "/"
        val dir = m.path.substringBeforeLast('/')
        // A memory card has its own name in front: /storage/1234-5678/DCIM.
        val id = if (dir.startsWith(root)) "primary:" + dir.removePrefix(root) else dir.removePrefix("/storage/").let { it.substringBefore('/') + ":" + it.substringAfter('/', "") }
        val uri = Uri.parse("content://com.android.externalstorage.documents/document/" + Uri.encode(id))
        hand(a, App.EXPLORER, Intent(Intent.ACTION_VIEW).setDataAndType(uri, "vnd.android.document/directory"))
    }

    fun wallpaper(a: Activity, m: Media) {
        val i = Intent(Intent.ACTION_ATTACH_DATA).setDataAndType(m.uri, m.mime).putExtra("mimeType", m.mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        if (!start(a, Intent.createChooser(i, a.getString(R.string.use_as)))) a.say(R.string.no_app)
    }

    fun openWith(a: Activity, m: Media) {
        val i = Intent(Intent.ACTION_VIEW).setDataAndType(m.uri, m.mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        val c = Intent.createChooser(i, null).putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, arrayOf(android.content.ComponentName(a, ViewerActivity::class.java)))
        if (!start(a, c)) a.say(R.string.no_app)
    }
}
