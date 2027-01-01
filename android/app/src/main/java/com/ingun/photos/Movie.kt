package com.ingun.photos

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Matrix
import android.net.Uri
import android.util.Pair
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.OverlaySettings
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.audio.SpeedProvider
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.MatrixTransformation
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.Presentation
import androidx.media3.effect.RgbMatrix
import androidx.media3.effect.ScaleAndRotateTransformation
import androidx.media3.effect.SingleColorLut
import androidx.media3.effect.StaticOverlaySettings
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

/** Turns a film into what the video library plays and writes. */
@OptIn(UnstableApi::class)
object Movie {
    /** [titles] are only burnt in for the finished film; the editor draws them itself, over the player. */
    fun build(film: Film, w: Int, h: Int, titles: Boolean): Composition {
        val clips = EditedMediaItemSequence.Builder(setOf(C.TRACK_TYPE_AUDIO, C.TRACK_TYPE_VIDEO))
        val luts = HashMap<Look, IntArray>()
        for (c in film.clips) clips.addItem(clip(c, film.muted, w, h, luts))
        val all = arrayListOf(clips.build())
        val length = film.length
        for (s in film.sounds) {
            val part = min(s.length, length - s.start)
            if (part < Film.SHORTEST) continue
            val seq = EditedMediaItemSequence.Builder(setOf(C.TRACK_TYPE_AUDIO))
            if (s.start > 0) seq.addGap(s.start)
            val item = MediaItem.Builder().setUri(Uri.parse(s.uri)).setClippingConfiguration(cut(s.from, s.from + part)).build()
            seq.addItem(EditedMediaItem.Builder(item).setRemoveVideo(true).setDurationUs(s.whole)
                .setEffects(Effects(listOf<AudioProcessor>(Loudness(s.volume, part, s.fadeIn, s.fadeOut)), emptyList())).build())
            all.add(seq.build())
        }
        val effects = ArrayList<Effect>()
        val joins = film.joins
        if (joins.isNotEmpty()) {
            effects.add(MatrixTransformation { t -> move(joins.at(t), w.toFloat() / h) })
            effects.add(RgbMatrix { t, _ -> dim(joins.at(t)) })
        }
        if (titles) film.layered.chunked(8).forEach { some -> effects.add(OverlayEffect(some.map { Caption(it, w, h) })) }
        return Composition.Builder(all).setEffects(Effects(emptyList(), effects)).setHdrMode(Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL).build()
    }

    /**
     * The film of [Film.quick]: the one video as it is, only cut. Its frames are copied, not decoded and encoded again,
     * except around a cut that falls between two key frames.
     */
    fun plain(film: Film): Composition {
        val c = film.clips.single()
        val item = MediaItem.Builder().setUri(Uri.parse(c.uri)).setClippingConfiguration(cut(c.from, c.to)).build()
        val silent = film.muted || !c.sound || c.volume == 0f
        val sound = if (silent || c.volume == 1f) emptyList<AudioProcessor>() else listOf<AudioProcessor>(Loudness(c.volume, c.length, false, false))
        // A turn by quarters is only written down in the file, for players to follow.
        val video = if (c.quarters == 0) emptyList<Effect>() else listOf<Effect>(ScaleAndRotateTransformation.Builder().setRotationDegrees(-90f * c.quarters).build())
        val e = EditedMediaItem.Builder(item).setRemoveAudio(silent).setEffects(Effects(sound, video)).setDurationUs(c.whole).build()
        return Composition.Builder(EditedMediaItemSequence.Builder(e).build()).build()
    }

    private fun cut(from: Long, to: Long) = MediaItem.ClippingConfiguration.Builder().setStartPositionUs(from).setEndPositionUs(to).build()

    private fun clip(c: Clip, muted: Boolean, w: Int, h: Int, luts: HashMap<Look, IntArray>): EditedMediaItem {
        val item = MediaItem.Builder().setUri(Uri.parse(c.uri))
        if (c.photo) item.setImageDurationMs(ceil(c.length / 1000.0).toLong()).setMimeType("image/jpeg") else item.setClippingConfiguration(cut(c.from, c.to))
        val video = ArrayList<Effect>()
        if (c.quarters != 0 || c.flip) video.add(ScaleAndRotateTransformation.Builder().setScale(if (c.flip) -1f else 1f, 1f).setRotationDegrees(-90f * c.quarters).build())
        if (c.look.changesColor) {
            val px = luts.getOrPut(c.look) { Lut(c.look).argb }
            video.add(SingleColorLut.createFromBitmap(Bitmap.createBitmap(px, Lut.N, Lut.N * Lut.N, Bitmap.Config.ARGB_8888)))
        }
        video.add(Presentation.createForWidthAndHeight(w, h, if (c.fill) Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP else Presentation.LAYOUT_SCALE_TO_FIT))
        if (c.zoom != 1f || c.panX != 0f || c.panY != 0f) {
            val m = Matrix().apply { setScale(c.zoom, c.zoom); postTranslate(c.panX * 2, -c.panY * 2) }
            video.add(MatrixTransformation { m })
        }
        val silent = muted || !c.sound || c.photo || c.volume == 0f
        val sound = if (silent || c.volume == 1f) emptyList<AudioProcessor>() else listOf<AudioProcessor>(Loudness(c.volume, c.length, false, false))
        val b = EditedMediaItem.Builder(item.build()).setRemoveAudio(silent).setEffects(Effects(sound, video)).setDurationUs(if (c.photo) c.length else c.whole)
        if (c.photo) b.setFrameRate(30)
        if (!c.photo && c.speed != 1f) b.setSpeed(object : SpeedProvider {
            override fun getSpeed(timeUs: Long) = c.speed
            override fun getNextSpeedChangeTimeUs(timeUs: Long) = C.TIME_UNSET
        })
        return b.build()
    }

    /** Where the picture goes in a changeover. Its sides run from -1 to 1 here. */
    private fun move(at: kotlin.Pair<Float, Join>?, ratio: Float): Matrix {
        val m = Matrix()
        val (p, kind) = at ?: return m
        val near = 1 - abs(p)
        when (kind) {
            Join.ZOOM -> m.setScale(1 + .8f * near * near, 1 + .8f * near * near)
            Join.SLIDE -> m.setTranslate(if (p < 0) -2 * near * near else 2 * near * near, 0f)
            Join.SPIN -> { m.setScale(ratio, 1f); m.postScale(1 - .6f * near, 1 - .6f * near); m.postRotate((if (p < 0) -120 else 120) * near * near); m.postScale(1 / ratio, 1f) }
            Join.UP -> m.setTranslate(0f, if (p < 0) 2 * near * near else -2 * near * near)
            Join.SHRINK -> m.setScale(1 - .7f * near * near, 1 - .7f * near * near)
            else -> Unit
        }
        return m
    }

    private fun dim(at: kotlin.Pair<Float, Join>?): FloatArray {
        val (p, kind) = at ?: return PLAIN
        val k = when (kind) { Join.FADE, Join.WHITE -> abs(p); Join.SPIN, Join.ZOOM, Join.SHRINK -> min(1f, abs(p) * 2.5f); else -> 1f }
        val add = if (kind == Join.WHITE) 1 - k else 0f
        return floatArrayOf(k, 0f, 0f, 0f, 0f, k, 0f, 0f, 0f, 0f, k, 0f, add, add, add, 1f)
    }
    private val PLAIN = floatArrayOf(1f, 0f, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 0f, 1f)

    /** One title of the finished film. */
    private class Caption(val t: Title, val w: Int, val h: Int) : BitmapOverlay() {
        /** The title with as many of its letters as are written yet; all of them but while it types. */
        private val pictures = HashMap<Int, Bitmap>()
        private fun picture(letters: Int) = pictures.getOrPut(letters) {
            val short = min(w, h).toFloat()
            val (bw, bh) = Draw.measure(t.text, short)
            // Room for shadows, light and outlines at the edge.
            val pad = t.text.size * short * .5f
            Bitmap.createBitmap(ceil(bw + 2 * pad).toInt().coerceIn(1, 4096), ceil(bh + 2 * pad).toInt().coerceIn(1, 4096), Bitmap.Config.ARGB_8888).also {
                Canvas(it).apply { translate(it.width / 2f, it.height / 2f); Draw.typed(this, t.text, short, letters) }
            }
        }
        private val nothing by lazy { Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888) }
        override fun getBitmap(presentationTimeUs: Long): Bitmap {
            val p = t.pose(presentationTimeUs) ?: return nothing
            return picture(Draw.letters(t.text, p.part))
        }
        override fun getOverlaySettings(presentationTimeUs: Long): OverlaySettings {
            val p = t.pose(presentationTimeUs) ?: return StaticOverlaySettings.Builder().setAlphaScale(0f).build()
            return object : OverlaySettings {
                override fun getAlphaScale() = p.alpha
                override fun getBackgroundFrameAnchor(): Pair<Float, Float> = Pair((t.text.x + p.side) * 2 - 1, 1 - (t.text.y + p.down) * 2)
                override fun getScale(): Pair<Float, Float> = Pair(p.scale, p.scale)
                override fun getRotationDegrees() = -(t.text.turn + p.turn)
            }
        }
    }
}

/** Makes sound louder or softer, and lets it swell up at the start and die away at the end. */
@OptIn(UnstableApi::class)
class Loudness(private val volume: Float, private val length: Long, private val fadeIn: Boolean, private val fadeOut: Boolean) : BaseAudioProcessor() {
    private var frames = 0L

    override fun onConfigure(f: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
        if (f.encoding != C.ENCODING_PCM_16BIT && f.encoding != C.ENCODING_PCM_FLOAT) throw AudioProcessor.UnhandledAudioFormatException(f)
        return if (volume == 1f && !fadeIn && !fadeOut) AudioProcessor.AudioFormat.NOT_SET else f
    }

    override fun onFlush(m: AudioProcessor.StreamMetadata) { frames = if (inputAudioFormat.sampleRate > 0) m.positionOffsetUs * inputAudioFormat.sampleRate / 1_000_000 else 0 }

    private fun gain(): Float {
        val t = frames * 1_000_000 / inputAudioFormat.sampleRate
        val span = min(2 * SECOND, length / 2).coerceAtLeast(1).toFloat()
        var g = volume
        if (fadeIn) g *= min(1f, t / span)
        if (fadeOut) g *= max(0f, min(1f, (length - t) / span))
        return g
    }

    override fun queueInput(b: ByteBuffer) {
        val out = replaceOutputBuffer(b.remaining()).order(ByteOrder.nativeOrder())
        val n = inputAudioFormat.channelCount
        val small = inputAudioFormat.encoding == C.ENCODING_PCM_16BIT
        while (b.remaining() >= inputAudioFormat.bytesPerFrame) {
            val g = gain()
            for (i in 0 until n) if (small) out.putShort((b.short * g).toInt().coerceIn(-32768, 32767).toShort()) else out.putFloat(b.float * g)
            frames++
        }
        b.position(b.limit())
        out.flip()
    }
}

/** What the editor needs to know about files before it can put them in a film. */
object Footage {
    /** Reads one file. Photos are copied at the size of a screen, so that any kind and size of photo works. */
    fun clip(c: Context, id: Int, uri: Uri): Clip {
        val type = c.contentResolver.getType(uri) ?: ""
        val r = android.media.MediaMetadataRetriever()
        if (!type.startsWith("image/")) try {
            r.setDataSource(c, uri)
            fun n(k: Int) = r.extractMetadata(k)?.toLongOrNull() ?: 0
            val turn = n(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION).toInt()
            val w = n(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH).toInt(); val h = n(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT).toInt()
            val long = n(android.media.MediaMetadataRetriever.METADATA_KEY_DURATION) * 1000
            if (long > 0 && w > 0) return Clip(id, uri.toString(), false, long, w = if (turn % 180 == 0) w else h, h = if (turn % 180 == 0) h else w, sound = r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes")
        } catch (e: RuntimeException) {
            if (type.startsWith("video/")) throw e
        } finally { r.release() }
        val b = Pictures.load(c, uri, 2_100_000)
        val f = java.io.File(dir(c), "photo-${System.nanoTime()}.jpg")
        f.outputStream().use { Pictures.write(b, 0, 95, it) }
        return Clip(id, Uri.fromFile(f).toString(), true, 3 * SECOND, w = b.width, h = b.height)
    }

    fun sound(c: Context, id: Int, uri: Uri, name: String, start: Long): Sound {
        val r = android.media.MediaMetadataRetriever()
        try {
            r.setDataSource(c, uri)
            val long = (r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0) * 1000
            check(long > 0 && r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes") { "No sound in it" }
            return Sound(id, uri.toString(), name, long, start)
        } finally { r.release() }
    }

    fun dir(c: Context) = java.io.File(c.filesDir, "film").apply { mkdirs() }

    /** Photos and voices of earlier films that nobody works on any more. */
    fun tidy(c: Context) { dir(c).listFiles()?.filter { System.currentTimeMillis() - it.lastModified() > 2 * 86_400_000L }?.forEach { it.delete() } }
}
