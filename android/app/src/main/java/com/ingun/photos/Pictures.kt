package com.ingun.photos

import android.app.ActivityManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.CancellationSignal
import android.provider.MediaStore
import android.util.LruCache
import android.util.Size
import android.widget.ImageView
import androidx.exifinterface.media.ExifInterface
import java.io.OutputStream
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingDeque
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/** Small pictures for the grids. What came into view last is made first. */
object Thumbs {
    private val cache = object : LruCache<String, Bitmap>((Runtime.getRuntime().maxMemory() / 6).coerceAtMost(96L shl 20).toInt()) {
        override fun sizeOf(k: String, b: Bitmap) = b.allocationByteCount
    }
    private val queue = object : LinkedBlockingDeque<Runnable>() {
        override fun offer(e: Runnable) = offerFirst(e)
    }
    private val pool = ThreadPoolExecutor(3, 3, 5, TimeUnit.SECONDS, queue).apply { allowCoreThreadTimeOut(true) }

    fun into(v: ImageView, m: Media, size: Int) {
        val key = "${m.id} ${m.changed} $size"
        (v.tag as? Job)?.let { if (it.key == key) return; it.cancel() }
        val old = cache.get(key)
        if (old != null) { v.tag = null; v.setImageBitmap(old); return }
        v.setImageDrawable(null)
        val job = Job(key, v, m, size)
        v.tag = job
        pool.execute(job)
    }

    fun trim() = cache.trimToSize(cache.maxSize() / 4)

    private class Job(val key: String, val v: ImageView, val m: Media, val size: Int) : Runnable {
        private val stop = CancellationSignal()
        fun cancel() { stop.cancel(); queue.remove(this) }
        override fun run() {
            if (stop.isCanceled) return
            val b = runCatching { make(v.context, m, size, stop) }.getOrNull()
            main.post {
                if (b != null) cache.put(key, b)
                if (v.tag === this) { v.tag = null; if (b != null) v.setImageBitmap(b) else v.setImageResource(R.drawable.ic_broken) }
            }
        }
    }

    private fun make(c: Context, m: Media, size: Int, stop: CancellationSignal): Bitmap? {
        if (Build.VERSION.SDK_INT >= 29) return c.contentResolver.loadThumbnail(m.uri, Size(size, size), stop)
        if (m.video) return Pictures.frame(c, m.uri, 0, size)
        return Pictures.load(c, m.uri, size * size * 2)
    }

    /** For pictures that are not in the library. */
    fun of(c: Context, uri: Uri, video: Boolean, size: Int): Bitmap? = runCatching {
        if (video) Pictures.frame(c, uri, 0, size) else Pictures.load(c, uri, size * size)
    }.getOrNull()
}

/** Reading pictures the right way up, and writing them. */
object Pictures {
    data class Info(val w: Int, val h: Int, val turn: Int, val mirror: Boolean)

    fun exif(c: Context, uri: Uri): ExifInterface? = runCatching { c.contentResolver.openInputStream(uri)!!.use { ExifInterface(it) } }.getOrNull()

    /** The size as people see it. */
    fun info(c: Context, uri: Uri): Info? {
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        runCatching { c.contentResolver.openInputStream(uri)!!.use { BitmapFactory.decodeStream(it, null, o) } }
        if (o.outWidth <= 0) return null
        val e = exif(c, uri)
        // The decoder for HEIC and AVIF turns the picture by itself.
        val own = o.outMimeType in setOf("image/heif", "image/heic", "image/avif")
        val turn = if (own) 0 else e?.rotationDegrees ?: 0
        return Info(if (turn % 180 == 0) o.outWidth else o.outHeight, if (turn % 180 == 0) o.outHeight else o.outWidth, turn, !own && e?.isFlipped == true)
    }

    /** The most pixels that one picture may have in memory here, while it is being edited. */
    fun room(c: Context): Int {
        val am = c.getSystemService(ActivityManager::class.java)
        val mem = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
        // Two pictures of 4 bytes a pixel, in at most half of what is free.
        return min(mem.availMem / 16, 64_000_000).coerceAtLeast(4_000_000).toInt()
    }

    /** At most about [pixels] pixels of a picture, turned the right way, in sRGB. Throws if it cannot be read. */
    fun load(c: Context, uri: Uri, pixels: Int): Bitmap {
        val i = info(c, uri) ?: error("Not a picture")
        var sample = 1
        while (i.w.toLong() * i.h / (sample * sample) > pixels * 2.2) sample *= 2
        val o = BitmapFactory.Options().apply {
            inSampleSize = sample
            inPreferredConfig = Bitmap.Config.ARGB_8888
            inPreferredColorSpace = android.graphics.ColorSpace.get(android.graphics.ColorSpace.Named.SRGB)
            inMutable = true
        }
        var b = c.contentResolver.openInputStream(uri)!!.use { BitmapFactory.decodeStream(it, null, o) } ?: error("Not a picture")
        if (b.config != Bitmap.Config.ARGB_8888) b = b.copy(Bitmap.Config.ARGB_8888, true)
        val scale = min(1f, sqrt(pixels.toFloat() / (b.width.toFloat() * b.height)))
        if (scale > .98f && i.turn == 0 && !i.mirror) return b
        val m = Matrix().apply {
            if (scale <= .98f) postScale(scale, scale)
            if (i.mirror) postScale(-1f, 1f)
            postRotate(i.turn.toFloat())
        }
        val out = Bitmap.createBitmap(b, 0, 0, b.width, b.height, m, true)
        if (out !== b) b.recycle()
        return out
    }

    fun frame(c: Context, uri: Uri, us: Long, size: Int, exact: Boolean = false): Bitmap? {
        val r = MediaMetadataRetriever()
        try {
            r.setDataSource(c, uri)
            val how = if (exact) MediaMetadataRetriever.OPTION_CLOSEST else MediaMetadataRetriever.OPTION_CLOSEST_SYNC
            if (size > 0 && Build.VERSION.SDK_INT >= 27) {
                val w = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: size
                val h = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: size
                val k = size.toFloat() / min(w, h).coerceAtLeast(1)
                if (k < 1) return r.getScaledFrameAtTime(us, how, max(1, (w * k).toInt()), max(1, (h * k).toInt()))
            }
            return r.getFrameAtTime(us, how)
        } finally {
            r.release()
        }
    }

    val ends = listOf("jpg", "png", "webp")
    val mimes = listOf("image/jpeg", "image/png", "image/webp")

    fun write(b: Bitmap, format: Int, quality: Int, out: OutputStream) {
        @Suppress("DEPRECATION")
        val f = when (format) {
            0 -> Bitmap.CompressFormat.JPEG
            1 -> Bitmap.CompressFormat.PNG
            else -> if (Build.VERSION.SDK_INT >= 30) Bitmap.CompressFormat.WEBP_LOSSY else Bitmap.CompressFormat.WEBP
        }
        // JPEG has no see-through parts; they would come out black.
        val flat = if (format == 0 && b.hasAlpha()) Bitmap.createBitmap(b.width, b.height, Bitmap.Config.ARGB_8888).also { Canvas(it).apply { drawColor(-1); drawBitmap(b, 0f, 0f, null) } } else b
        check(flat.compress(f, quality, out)) { "The picture could not be written" }
        if (flat !== b) flat.recycle()
    }

    private val keep = listOf(
        ExifInterface.TAG_DATETIME, ExifInterface.TAG_DATETIME_ORIGINAL, ExifInterface.TAG_DATETIME_DIGITIZED, ExifInterface.TAG_OFFSET_TIME_ORIGINAL,
        ExifInterface.TAG_MAKE, ExifInterface.TAG_MODEL, ExifInterface.TAG_LENS_MODEL, ExifInterface.TAG_F_NUMBER, ExifInterface.TAG_EXPOSURE_TIME,
        ExifInterface.TAG_PHOTOGRAPHIC_SENSITIVITY, ExifInterface.TAG_FOCAL_LENGTH, ExifInterface.TAG_FOCAL_LENGTH_IN_35MM_FILM, ExifInterface.TAG_FLASH,
        ExifInterface.TAG_ARTIST, ExifInterface.TAG_COPYRIGHT, ExifInterface.TAG_IMAGE_DESCRIPTION,
        ExifInterface.TAG_GPS_LATITUDE, ExifInterface.TAG_GPS_LATITUDE_REF, ExifInterface.TAG_GPS_LONGITUDE, ExifInterface.TAG_GPS_LONGITUDE_REF,
        ExifInterface.TAG_GPS_ALTITUDE, ExifInterface.TAG_GPS_ALTITUDE_REF, ExifInterface.TAG_GPS_TIMESTAMP, ExifInterface.TAG_GPS_DATESTAMP,
    )

    /** Android leaves the place out unless it is asked for the file as it is. */
    fun original(c: Context, uri: Uri): Uri =
        if (Build.VERSION.SDK_INT >= 29 && uri.authority == MediaStore.AUTHORITY && c.checkSelfPermission(android.Manifest.permission.ACCESS_MEDIA_LOCATION) == android.content.pm.PackageManager.PERMISSION_GRANTED) MediaStore.setRequireOriginal(uri) else uri

    /** Notes when, where and with what the picture was taken in the edited one too. */
    fun copyDetails(c: Context, from: ExifInterface?, to: java.io.File) {
        if (from == null) return
        runCatching {
            val e = ExifInterface(to)
            for (t in keep) from.getAttribute(t)?.let { e.setAttribute(t, it) }
            e.setAttribute(ExifInterface.TAG_ORIENTATION, "1")
            e.setAttribute(ExifInterface.TAG_SOFTWARE, c.getString(R.string.app_name))
            e.saveAttributes()
        }
    }

    private val cores = Runtime.getRuntime().availableProcessors().coerceIn(2, 6)
    private val painters = Executors.newFixedThreadPool(cores) { Thread(it).apply { isDaemon = true } }

    /** Applies a look to [b] itself. Rows are shared out among the processor's cores. */
    fun paint(b: Bitmap, look: Look) {
        if (look.isPlain) return
        val w = b.width; val h = b.height
        val around = if (look.tone.clarity == 0f) null else {
            val k = min(1f, 240f / max(w, h))
            val s = Bitmap.createScaledBitmap(b, max(1, (w * k).toInt()), max(1, (h * k).toInt()), true)
            Around(IntArray(s.width * s.height).also { s.getPixels(it, 0, s.width, 0, 0, s.width, s.height) }, s.width, s.height)
        }
        val p = Painter(look, w, h, around)
        val part = max(8, min(256, 1_000_000 / w))
        var top = 0
        // The last row before the one in work, as it was before it was changed.
        var above: IntArray? = null
        while (top < h) {
            val rows = min(part * cores, h - top)
            val before = if (above == null) 0 else 1
            val after = if (top + rows < h) 1 else 0
            val src = IntArray((rows + before + after) * w)
            above?.copyInto(src)
            b.getPixels(src, before * w, w, 0, top, w, rows + after)
            val jobs = (0 until rows step part).map { from ->
                painters.submit<Pair<Int, IntArray>> {
                    val n = min(part, rows - from)
                    val out = IntArray(n * w)
                    p.paint(src, from + before, rows + before + after, top + from, n, out)
                    from to out
                }
            }
            above = src.copyOfRange((before + rows - 1) * w, (before + rows) * w)
            for (j in jobs) { val (from, out) = j.get(); b.setPixels(out, 0, w, 0, top + from, w, out.size / w) }
            top += rows
        }
    }

    val smooth get() = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
}
