package com.ingun.photos

import android.Manifest
import android.app.PendingIntent
import android.app.RecoverableSecurityException
import android.content.ContentResolver
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.provider.MediaStore.Files.FileColumns
import android.provider.MediaStore.MediaColumns
import java.io.File
import java.io.OutputStream
import java.util.concurrent.Executors

/** A photo or a video of the phone. */
data class Media(
    val id: Long,
    val video: Boolean,
    val name: String,
    val path: String,
    val bucket: Long,
    val album: String,
    /** In milliseconds: when it was taken, or else when the file last changed. */
    val taken: Long,
    val changed: Long,
    val size: Long,
    val w: Int,
    val h: Int,
    val duration: Long,
    val mime: String,
    val favorite: Boolean = false,
    /** When the trash lets go of it, in milliseconds; 0 for what is not in the trash. */
    val expires: Long = 0,
) {
    val uri: Uri get() = ContentUris.withAppendedId(if (video) MediaStore.Video.Media.EXTERNAL_CONTENT_URI else MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
    val moving get() = mime == "image/gif" || mime == "image/webp"
    val screenshot get() = path.contains("screenshot", true)
}

data class Album(val id: Long, val name: String, val folder: String, val items: List<Media>)

/** The photos and videos of the phone, as Android's own list has them. */
object Library {
    var all: List<Media> = emptyList(); private set
    var trash: List<Media> = emptyList(); private set
    var loaded = false; private set
    val listeners = LinkedHashSet<() -> Unit>()

    private val reader = Executors.newSingleThreadExecutor()
    private var watching = false
    private val again = Runnable { load(App.it) }

    /** Albums, the ones with the newest pictures first. */
    val albums get() = all.groupBy { it.bucket }.map { (id, l) -> Album(id, l[0].album, File(l[0].path).parent ?: "", l) }

    val reads get() = when {
        Build.VERSION.SDK_INT >= 34 -> arrayOf(Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VIDEO, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED, Manifest.permission.ACCESS_MEDIA_LOCATION)
        Build.VERSION.SDK_INT >= 33 -> arrayOf(Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VIDEO, Manifest.permission.ACCESS_MEDIA_LOCATION)
        Build.VERSION.SDK_INT >= 30 -> arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.ACCESS_MEDIA_LOCATION)
        Build.VERSION.SDK_INT >= 29 -> arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE, Manifest.permission.ACCESS_MEDIA_LOCATION)
        else -> arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE)
    }

    private fun has(c: Context, p: String) = c.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED
    fun allowed(c: Context) = reads.any { it != Manifest.permission.ACCESS_MEDIA_LOCATION && has(c, it) }

    /** The person let the app see only some photos (Android 14 and later). */
    fun partly(c: Context) = Build.VERSION.SDK_INT >= 34 && !has(c, Manifest.permission.READ_MEDIA_IMAGES) && has(c, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED)

    fun watch(c: Context) {
        if (!watching) {
            watching = true
            c.contentResolver.registerContentObserver(MediaStore.Files.getContentUri("external"), true, object : ContentObserver(main) {
                override fun onChange(self: Boolean) { main.removeCallbacks(again); main.postDelayed(again, 400) }
            })
        }
        load(c)
    }

    fun load(c: Context) = reader.execute {
        if (!allowed(c)) return@execute
        val bin = if (Build.VERSION.SDK_INT >= 30) runCatching { read(c, trashed = true) {} }.getOrDefault(emptyList()) else emptyList()
        // A phone with many pictures shows the newest ones at once.
        val list = runCatching { read(c, trashed = false) { first -> if (!loaded) tell(first, bin) } }.getOrNull() ?: return@execute
        tell(list, bin)
    }

    private fun tell(list: List<Media>, bin: List<Media>) = main.post {
        val same = loaded && all == list && trash == bin
        all = list; trash = bin; loaded = true
        if (!same) listeners.toList().forEach { it() }
    }

    private fun read(c: Context, trashed: Boolean, first: (List<Media>) -> Unit): List<Media> {
        val r = Build.VERSION.SDK_INT >= 30
        val cols = arrayListOf(
            FileColumns._ID, FileColumns.MEDIA_TYPE, MediaColumns.DISPLAY_NAME, MediaColumns.DATA, "bucket_id", "bucket_display_name", "datetaken",
            MediaColumns.DATE_MODIFIED, MediaColumns.SIZE, MediaColumns.WIDTH, MediaColumns.HEIGHT, "duration", MediaColumns.MIME_TYPE,
        )
        if (Build.VERSION.SDK_INT >= 29) cols.add(MediaColumns.ORIENTATION)
        if (r) { cols.add(MediaColumns.IS_FAVORITE); cols.add(MediaColumns.DATE_EXPIRES) }
        val where = "${FileColumns.MEDIA_TYPE} IN (${FileColumns.MEDIA_TYPE_IMAGE}, ${FileColumns.MEDIA_TYPE_VIDEO})"
        val q = Bundle().apply {
            putString(ContentResolver.QUERY_ARG_SQL_SELECTION, where)
            putString(ContentResolver.QUERY_ARG_SQL_SORT_ORDER, "${MediaColumns.DATE_MODIFIED} DESC")
            if (trashed && r) putInt(MediaStore.QUERY_ARG_MATCH_TRASHED, MediaStore.MATCH_ONLY)
        }
        val own = if (r) emptySet() else Prefs.favorites
        val out = ArrayList<Media>()
        c.contentResolver.query(MediaStore.Files.getContentUri("external"), cols.toTypedArray(), q, null)?.use { k ->
            while (k.moveToNext()) {
                val id = k.getLong(0)
                val path = k.getString(3) ?: ""
                val changed = k.getLong(7) * 1000
                // Videos and photos that lie on their side say so apart from their size.
                val side = Build.VERSION.SDK_INT >= 29 && k.getInt(13) % 180 != 0
                val w = k.getInt(9); val h = k.getInt(10)
                out.add(Media(
                    id, k.getInt(1) == FileColumns.MEDIA_TYPE_VIDEO, k.getString(2) ?: File(path).name, path, k.getLong(4),
                    k.getString(5) ?: File(path).parentFile?.name ?: "", k.getLong(6).takeIf { it > 0 } ?: changed, changed, k.getLong(8),
                    if (side) h else w, if (side) w else h, k.getLong(11), k.getString(12) ?: "",
                    if (r) k.getInt(14) == 1 else "$id" in own, if (r && trashed) k.getLong(15) * 1000 else 0,
                ))
                if (out.size == 400) first(out.sortedByDescending { it.taken })
            }
        }
        return out.sortedByDescending { it.taken }
    }

    /** The picture that another app points to, if it is one of the library's. */
    fun find(c: Context, uri: Uri): Media? {
        if (uri.scheme == "file") return all.find { it.path == uri.path }
        val own = if (uri.authority == MediaStore.AUTHORITY) uri else if (Build.VERSION.SDK_INT >= 29) runCatching { MediaStore.getMediaUri(c, uri) }.getOrNull() else null
        val id = own?.lastPathSegment?.toLongOrNull() ?: return null
        return all.find { it.id == id }
    }

    // What changes files. Since Android 11 the system asks the person itself, for all of them at once.

    // Every delete is asked about here first, also when the person let the app manage media and Android itself no longer asks.

    fun trash(a: Screen, l: List<Media>, done: () -> Unit) = when {
        l.isEmpty() -> Unit
        Build.VERSION.SDK_INT >= 30 -> a.confirm(a.resources.getQuantityString(R.plurals.trash_title, l.size, l.size), a.getString(R.string.trash_text), a.getString(R.string.delete)) {
            system(a, MediaStore.createTrashRequest(a.contentResolver, l.map { it.uri }, true), done)
        }
        else -> a.confirm(a.resources.getQuantityString(R.plurals.delete_title, l.size, l.size), a.getString(R.string.delete_no_trash), a.getString(R.string.delete)) { old(a, l, done) }
    }

    fun restore(a: Screen, l: List<Media>, done: () -> Unit) {
        if (Build.VERSION.SDK_INT >= 30 && l.isNotEmpty()) system(a, MediaStore.createTrashRequest(a.contentResolver, l.map { it.uri }, false), done)
    }

    fun delete(a: Screen, l: List<Media>, done: () -> Unit) {
        if (Build.VERSION.SDK_INT < 30 || l.isEmpty()) return
        a.confirm(a.resources.getQuantityString(R.plurals.delete_title, l.size, l.size), a.getString(R.string.delete_forever_text), a.getString(R.string.delete_forever)) {
            system(a, MediaStore.createDeleteRequest(a.contentResolver, l.map { it.uri }), done)
        }
    }

    fun favorite(a: Screen, l: List<Media>, on: Boolean, done: () -> Unit) {
        if (l.isEmpty()) return
        if (Build.VERSION.SDK_INT >= 30) return system(a, MediaStore.createFavoriteRequest(a.contentResolver, l.map { it.uri }, on), done)
        val ids = l.map { "${it.id}" }
        Prefs.favorites = if (on) Prefs.favorites + ids else Prefs.favorites - ids.toSet()
        load(App.it)
        done()
    }

    private fun system(a: Screen, p: PendingIntent, done: () -> Unit) = a.ask(p) { ok -> if (ok) { load(App.it); done() } }

    /** Android 10 asks for one file at a time; older ones do not ask. */
    private fun old(a: Screen, l: List<Media>, done: () -> Unit, tries: Int = 0) {
        a.later({
            val left = ArrayList<Media>()
            var ask: PendingIntent? = null
            for (m in l) try {
                a.contentResolver.delete(m.uri, null, null)
            } catch (e: SecurityException) {
                if (Build.VERSION.SDK_INT >= 29 && e is RecoverableSecurityException) { ask = ask ?: e.userAction.actionIntent; left.add(m) } else throw e
            }
            left to ask
        }) { r ->
            val (left, p) = r.getOrElse { a.say(R.string.failed); return@later }
            if (p == null) { load(App.it); done() } else a.ask(p) { ok -> if (ok) old(a, left, done, tries + 1) else load(App.it) }
        }
    }

    /** Lets the app write to files that another app made, then runs [then]. */
    fun writable(a: Screen, l: List<Uri>, then: () -> Unit) {
        if (Build.VERSION.SDK_INT >= 30) a.ask(MediaStore.createWriteRequest(a.contentResolver, l)) { if (it) then() } else then()
    }

    fun rename(a: Screen, m: Media, name: String, done: () -> Unit) = writable(a, listOf(m.uri)) {
        a.later({ check(a.contentResolver.update(m.uri, ContentValues().apply { put(MediaColumns.DISPLAY_NAME, name) }, null, null) > 0) }) { r ->
            if (r.isFailure) a.say(R.string.failed) else { load(App.it); done() }
        }
    }

    /** Puts pictures into the folder [folder] below Pictures, or the album that is there already. */
    fun move(a: Screen, l: List<Media>, folder: String, done: () -> Unit) = writable(a, l.map { it.uri }) {
        val busy = Busy(a, a.getString(R.string.working))
        a.later({
            var lost = 0
            for (m in l) runCatching {
                if (Build.VERSION.SDK_INT >= 29) {
                    check(a.contentResolver.update(m.uri, ContentValues().apply { put(MediaColumns.RELATIVE_PATH, folder) }, null, null) > 0)
                } else {
                    val to = File(Environment.getExternalStorageDirectory(), folder).apply { mkdirs() }.resolve(m.name)
                    check(!to.exists() && File(m.path).renameTo(to))
                    a.contentResolver.update(m.uri, ContentValues().apply { put(MediaColumns.DATA, to.path) }, null, null)
                }
            }.onFailure { lost++ }
            lost
        }) { r ->
            busy.dismiss()
            if (r.getOrDefault(1) > 0) a.say(R.string.some_failed)
            load(App.it); done()
        }
    }

    fun copy(a: Screen, l: List<Media>, folder: String, done: () -> Unit) {
        val busy = Busy(a, a.getString(R.string.working))
        a.later({
            var lost = 0
            for (m in l) runCatching { add(a, m.name, m.mime, folder, m.taken) { out -> a.contentResolver.openInputStream(m.uri)!!.use { it.copyTo(out) } } }.onFailure { lost++ }
            lost
        }) { r ->
            busy.dismiss()
            if (r.getOrDefault(1) > 0) a.say(R.string.some_failed)
            load(App.it); done()
        }
    }

    /** The folder of [m] as Android names it, such as DCIM/Camera; ours if new files may not go there. */
    fun folderOf(m: Media?): String {
        val root = Environment.getExternalStorageDirectory().path
        val f = File(m?.path ?: "").parent ?: return OWN
        val inner = f.removePrefix("$root/")
        return if (f != inner && (inner.startsWith("DCIM/") || inner.startsWith("Pictures/"))) inner else OWN
    }

    /** Adds a file to the library. Others see it only once it is complete. */
    fun add(c: Context, name: String, mime: String, folder: String, taken: Long = System.currentTimeMillis(), write: (OutputStream) -> Unit): Uri {
        val video = mime.startsWith("video/")
        val v = ContentValues().apply {
            put(MediaColumns.DISPLAY_NAME, name)
            put(MediaColumns.MIME_TYPE, mime)
            put("datetaken", taken)
        }
        val r = c.contentResolver
        val base = if (video) MediaStore.Video.Media.EXTERNAL_CONTENT_URI else MediaStore.Images.Media.EXTERNAL_CONTENT_URI
        if (Build.VERSION.SDK_INT < 29) {
            val dir = File(Environment.getExternalStorageDirectory(), folder).apply { mkdirs() }
            var f = File(dir, name)
            var n = 1
            while (f.exists()) f = File(dir, "${name.substringBeforeLast('.')} (${n++}).${name.substringAfterLast('.')}")
            try { f.outputStream().use(write) } catch (e: Throwable) { f.delete(); throw e }
            @Suppress("DEPRECATION")
            v.put(MediaColumns.DATA, f.path)
            v.put(MediaColumns.DISPLAY_NAME, f.name)
            v.put(MediaColumns.SIZE, f.length())
            return r.insert(base, v)!!
        }
        // Films may go to DCIM, Movies and Pictures, photos to DCIM and Pictures.
        v.put(MediaColumns.RELATIVE_PATH, folder)
        v.put(MediaColumns.IS_PENDING, 1)
        val uri = r.insert(base, v) ?: error("The library took no new file")
        try {
            r.openOutputStream(uri)!!.use(write)
            r.update(uri, ContentValues().apply { put(MediaColumns.IS_PENDING, 0) }, null, null)
        } catch (e: Throwable) {
            r.delete(uri, null, null)
            throw e
        }
        return uri
    }

    /** Files with the same contents as another one: every copy but the oldest. */
    fun copies(c: Context, progress: (Int, Int) -> Unit): List<Media> {
        val like = all.filter { it.size > 0 }.groupBy { it.size }.values.filter { it.size > 1 }
        val total = like.sumOf { it.size }
        var n = 0
        return like.flatMap { group ->
            group.groupBy { m ->
                progress(++n, total)
                runCatching {
                    val d = java.security.MessageDigest.getInstance("SHA-256")
                    c.contentResolver.openInputStream(m.uri)!!.use { i -> val b = ByteArray(1 shl 16); while (true) { val k = i.read(b); if (k < 0) break; d.update(b, 0, k) } }
                    d.digest().joinToString("") { "%02x".format(it) }
                }.getOrDefault("?${m.id}")
            }.values.flatMap { same -> same.sortedBy { it.taken }.drop(1) }
        }.sortedByDescending { it.size }
    }

    const val OWN = "Pictures/IngUn Photos"
    const val OWN_FILMS = "Movies/IngUn Photos"
}
