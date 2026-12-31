package com.ingun.photos

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.net.Uri
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

enum class Brush { PEN, MARKER, NEON, ERASER, MOSAIC, BLUR }
enum class Figure { LINE, ARROW, BOX, OVAL }

/** Something put on a photo. Places are parts of its width and height, thicknesses parts of its shorter side. */
sealed interface Mark
data class Stroke(val brush: Brush, val points: List<Float>, val width: Float, val color: Int) : Mark
data class Shape2(val figure: Figure, val x1: Float, val y1: Float, val x2: Float, val y2: Float, val width: Float, val color: Int, val filled: Boolean) : Mark
data class Label(val id: Int, val words: Words) : Mark

data class Heal(val x: Float, val y: Float, val r: Float)

/** What surrounds the finished photo. */
data class Border(val kind: Int = 0, val color: Int = -1, val width: Float = .05f, val ratio: Float = 0f, val round: Float = 0f) {
    val isPlain get() = kind == 0 && round == 0f

    /** The size of everything, and where the photo is in it. */
    fun layout(w: Int, h: Int): IntArray {
        if (kind == 0) return intArrayOf(w, h, 0, 0)
        val pad = Math.round(width * min(w, h))
        var tw = w + 2 * pad
        var th = h + 2 * pad
        if (ratio > 0) { if (tw.toFloat() / th < ratio) tw = Math.round(th * ratio) else th = Math.round(tw / ratio) }
        return intArrayOf(tw, th, (tw - w) / 2, (th - h) / 2)
    }
}

/** All that was done to a photo. Nothing is changed in the photo itself until it is saved. */
data class Edits(
    val geometry: Geometry = Geometry(),
    val heals: List<Heal> = emptyList(),
    val look: Look = Look(),
    val marks: List<Mark> = emptyList(),
    val border: Border = Border(),
) {
    /** The same edits after turning or cropping: marks stay on the things they were put on. */
    fun with(g: Geometry, w: Int, h: Int): Edits {
        if (g == geometry) return this
        val (ow, oh) = geometry.size(w, h)
        val (nw, nh) = g.size(w, h)
        val m = geometry.matrix(w, h).inverse().then(g.matrix(w, h))
        fun at(x: Float, y: Float) = m.map(x * ow, y * oh).let { (a, b) -> a / nw to b / nh }
        // How much things grow and turn, measured at the middle.
        val mid = m.map(ow / 2f, oh / 2f)
        val side = m.map(ow / 2f + 10, oh / 2f)
        val k = hypot(side.first - mid.first, side.second - mid.second) / 10 * min(ow, oh) / min(nw, nh)
        val turn = Math.toDegrees(atan2((side.second - mid.second).toDouble(), (side.first - mid.first).toDouble())).toFloat()
        val mirrored = (g.flipH != g.flipV) != (geometry.flipH != geometry.flipV)
        return copy(geometry = g, marks = marks.map {
            when (it) {
                is Stroke -> it.copy(width = it.width * k, points = it.points.chunked(2).flatMap { (x, y) -> at(x, y).toList() })
                is Shape2 -> { val a = at(it.x1, it.y1); val b = at(it.x2, it.y2); it.copy(x1 = a.first, y1 = a.second, x2 = b.first, y2 = b.second, width = it.width * k) }
                // Mirrored text could not be read, so it only moves.
                is Label -> { val a = at(it.words.x, it.words.y); it.copy(words = it.words.copy(x = a.first, y = a.second, size = it.words.size * k, turn = if (mirrored) it.words.turn else it.words.turn + turn)) }
            }
        })
    }
}

object Draw {
    val fonts by lazy {
        listOf(Fonts.regular, Fonts.bold, Typeface.create("serif", Typeface.NORMAL), Typeface.create("serif", Typeface.BOLD_ITALIC), Typeface.create("monospace", Typeface.NORMAL),
            Typeface.create("sans-serif-condensed", Typeface.BOLD), Typeface.create("casual", Typeface.NORMAL), Typeface.create("cursive", Typeface.NORMAL), Typeface.create("sans-serif-black", Typeface.NORMAL)) +
            // Fonts of Google Fonts that write Thai as well, under the SIL Open Font License. New ones only ever go at the end.
            listOf(R.font.kanit_bold, R.font.mitr_medium, R.font.sriracha, R.font.itim, R.font.chonburi, R.font.charm_bold).map { runCatching { App.it.resources.getFont(it) }.getOrDefault(Fonts.bold) }
    }

    private val pictures = HashMap<String, Bitmap?>()

    /** Reads the picture of a label ahead, away from the screen. */
    fun prepare(c: Context, uri: String) {
        if (uri.isEmpty() || pictures.containsKey(uri)) return
        val b = runCatching { Pictures.load(c, Uri.parse(uri), 1_500_000) }.getOrNull()
        synchronized(pictures) { pictures[uri] = b }
    }
    private fun picture(uri: String) = synchronized(pictures) { pictures[uri] }

    // Words

    private class Set(val lines: StaticLayout, val paint: TextPaint, val w: Float, val h: Float)

    private fun set(t: Words, short: Float): Set {
        val p = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply { textSize = max(1f, t.size * short); typeface = fonts[t.font.coerceIn(fonts.indices)]; letterSpacing = t.spacing }
        val w = t.text.split('\n').maxOf { Layout.getDesiredWidth(it, p) }
        val l = StaticLayout.Builder.obtain(t.text, 0, t.text.length, p, max(1, Math.ceil(w.toDouble()).toInt() + 1))
            .setAlignment(when (t.align) { 0 -> Layout.Alignment.ALIGN_NORMAL; 2 -> Layout.Alignment.ALIGN_OPPOSITE; else -> Layout.Alignment.ALIGN_CENTER }).setIncludePad(false).build()
        return Set(l, p, l.width.toFloat(), l.height.toFloat())
    }

    /** Width and height of a label with its margin, in pixels. */
    fun measure(t: Words, short: Float): Pair<Float, Float> {
        val pad = t.size * short * .6f
        if (t.picture.isNotEmpty()) { val b = picture(t.picture) ?: return short / 4 to short / 4; val h = t.size * short; return h * b.width / b.height to h }
        val s = set(t, short)
        return s.w + pad to s.h + pad * .7f
    }

    /** Draws a label around 0, 0, not turned. */
    fun words(c: Canvas, t: Words, short: Float, alpha: Float = 1f) {
        val a = (255 * alpha * t.alpha).toInt().coerceIn(0, 255)
        val (w, h) = measure(t, short)
        if (t.picture.isNotEmpty()) {
            picture(t.picture)?.let { c.drawBitmap(it, null, RectF(-w / 2, -h / 2, w / 2, h / 2), Pictures.smooth.apply { this.alpha = a }) }
            return
        }
        val s = set(t, short)
        val size = s.paint.textSize
        if (a < 255) c.saveLayerAlpha(RectF(-w, -h, w, h), a) else c.save()
        if (t.back != 0) c.drawRoundRect(RectF(-w / 2, -h / 2, w / 2, h / 2), size * .25f, size * .25f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = t.back })
        c.translate(-s.w / 2, -s.h / 2)
        if (t.glow != 0) {
            // The letters in the colour of the light, with the light around them; the letters themselves come on top.
            s.paint.color = t.glow
            s.paint.setShadowLayer(size * .3f, 0f, 0f, t.glow)
            s.lines.draw(c); s.lines.draw(c)
            s.paint.clearShadowLayer()
        }
        if (t.outline != 0) {
            s.paint.style = Paint.Style.STROKE; s.paint.strokeWidth = size * .16f * t.thick; s.paint.strokeJoin = Paint.Join.ROUND; s.paint.color = t.outline
            s.lines.draw(c)
            s.paint.style = Paint.Style.FILL
        }
        if (t.shadow) s.paint.setShadowLayer(size * .12f, size * .04f, size * .06f, 0xB0000000.toInt())
        if (t.color2 != 0) {
            s.paint.color = 0xFF000000.toInt()
            s.paint.shader = LinearGradient(0f, 0f, 0f, s.h, t.color, t.color2, Shader.TileMode.CLAMP)
        } else s.paint.color = t.color
        s.lines.draw(c)
        s.paint.shader = null
        c.restore()
    }

    /** Where each letter of [s] ends, as a reader sees letters: a Thai vowel or tone mark stays with its consonant. */
    private fun ends(s: String): List<Int> {
        val b = java.text.BreakIterator.getCharacterInstance()
        b.setText(s)
        val out = ArrayList<Int>()
        b.first()
        var e = b.next()
        while (e != java.text.BreakIterator.DONE) { out.add(e); e = b.next() }
        return out
    }

    /** How many letters of [t] show when [part] of it is written; all of them at 1. */
    fun letters(t: Words, part: Float): Int {
        val n = ends(t.text).size
        return if (part >= 1f) n else (n * part).toInt().coerceIn(0, n)
    }

    /** Draws the first [letters] letters of a label, where they are in the whole label, around 0, 0. */
    fun typed(c: Canvas, t: Words, short: Float, letters: Int, alpha: Float = 1f) {
        val e = ends(t.text)
        if (t.picture.isNotEmpty() || letters >= e.size) return words(c, t, short, alpha)
        if (letters <= 0) return
        val part = t.copy(text = t.text.substring(0, e[letters - 1]))
        val (fw, fh) = measure(t, short)
        val (pw, ph) = measure(part, short)
        c.save()
        // The first letters stay where they are in the whole text; the others are added after them.
        c.translate((pw - fw) / 2, (ph - fh) / 2)
        words(c, part, short, alpha)
        c.restore()
    }

    fun label(c: Canvas, t: Words, w: Float, h: Float) {
        c.save()
        c.translate(t.x * w, t.y * h)
        c.rotate(t.turn)
        words(c, t, min(w, h))
        c.restore()
    }

    // Marks

    /** Coarse and soft copies of a photo, for hiding parts of it. */
    class Hidden(photo: Bitmap) {
        private val long = max(photo.width, photo.height)
        val squares = small(photo, 48)
        val soft = blurred(small(photo, 160), 5)
        fun small(b: Bitmap, n: Int): Bitmap = Bitmap.createScaledBitmap(b, max(1, b.width * n / long), max(1, b.height * n / long), true).let { if (it === b) b.copy(Bitmap.Config.ARGB_8888, true) else it }
    }

    fun blurred(b: Bitmap, r: Int): Bitmap {
        val w = b.width; val h = b.height
        var px = IntArray(w * h).also { b.getPixels(it, 0, w, 0, 0, w, h) }
        fun pass(src: IntArray, n: Int, lines: Int, step: Int, next: Int): IntArray {
            val out = IntArray(src.size)
            for (k in 0 until lines) {
                var sr = 0; var sg = 0; var sb = 0
                fun add(i: Int, by: Int) { val p = src[k * next + i.coerceIn(0, n - 1) * step]; sr += by * (p shr 16 and 255); sg += by * (p shr 8 and 255); sb += by * (p and 255) }
                for (i in -r..r) add(i, 1)
                val d = 2 * r + 1
                for (i in 0 until n) { out[k * next + i * step] = 255 shl 24 or (sr / d shl 16) or (sg / d shl 8) or sb / d; add(i + r + 1, 1); add(i - r, -1) }
            }
            return out
        }
        repeat(2) { px = pass(px, w, h, 1, w); px = pass(px, h, w, w, 1) }
        return Bitmap.createBitmap(px, w, h, Bitmap.Config.ARGB_8888).copy(Bitmap.Config.ARGB_8888, true)
    }

    fun marks(c: Canvas, marks: List<Mark>, w: Float, h: Float, hidden: Hidden?, except: Int = -1) {
        val short = min(w, h)
        // Hiding first, then drawing with its eraser, then words on top.
        if (hidden != null) for (s in marks) if (s is Stroke && (s.brush == Brush.MOSAIC || s.brush == Brush.BLUR)) stroke(c, s, w, h, short, hidden)
        if (marks.any { it is Shape2 || it is Stroke && it.brush.ordinal <= Brush.ERASER.ordinal }) {
            val erases = marks.any { it is Stroke && it.brush == Brush.ERASER }
            if (erases) c.saveLayer(0f, 0f, w, h, null)
            for (s in marks) if (s is Shape2) figure(c, s, w, h, short) else if (s is Stroke && s.brush.ordinal <= Brush.ERASER.ordinal) stroke(c, s, w, h, short, null)
            if (erases) c.restore()
        }
        for (s in marks) if (s is Label && s.id != except) label(c, s.words, w, h)
    }

    private fun stroke(c: Canvas, s: Stroke, w: Float, h: Float, short: Float, hidden: Hidden?) {
        val p = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND; strokeWidth = s.width * short; color = s.color }
        val path = Path()
        val q = s.points
        path.moveTo(q[0] * w, q[1] * h)
        if (q.size == 2) path.lineTo(q[0] * w + .1f, q[1] * h)
        for (i in 2 until q.size step 2) {
            // Through the middles between points, which rounds the corners.
            val px = q[i - 2] * w; val py = q[i - 1] * h; val x = q[i] * w; val y = q[i + 1] * h
            path.quadTo(px, py, (px + x) / 2, (py + y) / 2)
            if (i == q.size - 2) path.lineTo(x, y)
        }
        when (s.brush) {
            Brush.PEN -> c.drawPath(path, p)
            Brush.MARKER -> { p.alpha = 110; p.strokeCap = Paint.Cap.SQUARE; c.drawPath(path, p) }
            Brush.NEON -> {
                // Hardware layers draw this blur since Android 9; before that the line is plain.
                p.maskFilter = BlurMaskFilter(max(1f, s.width * short), BlurMaskFilter.Blur.NORMAL); c.drawPath(path, p)
                p.maskFilter = null; p.color = -1; p.strokeWidth *= .5f; c.drawPath(path, p)
            }
            Brush.ERASER -> { p.xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR); c.drawPath(path, p) }
            Brush.MOSAIC, Brush.BLUR -> {
                val b = if (s.brush == Brush.MOSAIC) hidden!!.squares else hidden!!.soft
                p.isFilterBitmap = s.brush == Brush.BLUR
                p.shader = BitmapShader(b, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply { setLocalMatrix(Matrix().apply { setScale(w / b.width, h / b.height) }) }
                p.alpha = 255
                c.drawPath(path, p)
            }
        }
    }

    private fun figure(c: Canvas, s: Shape2, w: Float, h: Float, short: Float) {
        val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = if (s.filled) Paint.Style.FILL else Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND; strokeWidth = s.width * short; color = s.color }
        val x1 = s.x1 * w; val y1 = s.y1 * h; val x2 = s.x2 * w; val y2 = s.y2 * h
        val r = RectF(min(x1, x2), min(y1, y2), max(x1, x2), max(y1, y2))
        when (s.figure) {
            Figure.BOX -> c.drawRect(r, p)
            Figure.OVAL -> c.drawOval(r, p)
            Figure.LINE -> { p.style = Paint.Style.STROKE; c.drawLine(x1, y1, x2, y2, p) }
            Figure.ARROW -> {
                p.style = Paint.Style.STROKE
                val a = atan2(y2 - y1, x2 - x1)
                val head = min(hypot(x2 - x1, y2 - y1) * .5f, p.strokeWidth * 3 + short * .02f)
                c.drawLine(x1, y1, x2, y2, p)
                c.drawPath(Path().apply { moveTo(x2 - head * cos(a - .5f), y2 - head * sin(a - .5f)); lineTo(x2, y2); lineTo(x2 - head * cos(a + .5f), y2 - head * sin(a + .5f)) }, p)
            }
        }
    }

    // The photo itself, step by step

    /** A copy of [src] without the blemishes. */
    fun healed(src: Bitmap, heals: List<Heal>): Bitmap {
        if (heals.isEmpty()) return src
        val b = src.copy(Bitmap.Config.ARGB_8888, true)
        val w = b.width; val h = b.height
        for (k in heals) {
            val r = max(2, (k.r * min(w, h)).toInt())
            val cx = (k.x * w).toInt(); val cy = (k.y * h).toInt()
            // Only the surroundings are read: far enough to find a place that fits.
            val far = (r * 5.5f).toInt() + 3
            val l = (cx - far).coerceIn(0, w - 1); val t = (cy - far).coerceIn(0, h - 1)
            val rw = (cx + far).coerceIn(l + 1, w) - l; val rh = (cy + far).coerceIn(t + 1, h) - t
            val px = IntArray(rw * rh)
            b.getPixels(px, 0, rw, l, t, rw, rh)
            heal(px, rw, rh, cx - l, cy - t, r)
            b.setPixels(px, 0, rw, l, t, rw, rh)
        }
        return b
    }

    fun turned(b: Bitmap, g: Geometry): Bitmap {
        val (w, h) = g.size(b.width, b.height)
        val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        out.setHasAlpha(b.hasAlpha())
        Canvas(out).drawBitmap(b, Matrix().apply { setValues(g.matrix(b.width, b.height).v) }, Pictures.smooth)
        return out
    }

    /** Draws the photo with its border into a rectangle of the size that [Border.layout] gives. */
    fun framed(c: Canvas, photo: Bitmap, b: Border, soft: Bitmap?, inside: (Canvas) -> Unit) {
        val (tw, th, x, y) = b.layout(photo.width, photo.height)
        if (b.kind == 1) c.drawRect(0f, 0f, tw.toFloat(), th.toFloat(), Paint().apply { color = b.color })
        if (b.kind == 2 && soft != null) {
            val k = max(tw.toFloat() / soft.width, th.toFloat() / soft.height)
            c.save()
            c.clipRect(0, 0, tw, th)
            c.drawBitmap(soft, Matrix().apply { setScale(k, k); postTranslate((tw - soft.width * k) / 2, (th - soft.height * k) / 2) }, Pictures.smooth)
            c.restore()
        }
        c.save()
        c.translate(x.toFloat(), y.toFloat())
        if (b.round > 0) {
            val r = b.round * min(photo.width, photo.height) / 2
            c.clipPath(Path().apply { addRoundRect(0f, 0f, photo.width.toFloat(), photo.height.toFloat(), r, r, Path.Direction.CW) })
        } else c.clipRect(0, 0, photo.width, photo.height)
        inside(c)
        c.restore()
    }

    /** The finished photo at the size of [src], which is used up. */
    fun finish(src: Bitmap, e: Edits): Bitmap {
        var b = healed(src, e.heals)
        if (b !== src) src.recycle()
        if (!e.geometry.isPlain) { val t = turned(b, e.geometry); if (b !== t) b.recycle(); b = t }
        if (!b.isMutable) b = b.copy(Bitmap.Config.ARGB_8888, true)
        Pictures.paint(b, e.look)
        val hides = e.marks.any { it is Stroke && it.brush.ordinal > Brush.ERASER.ordinal }
        if (e.marks.isNotEmpty()) marks(Canvas(b), e.marks, b.width.toFloat(), b.height.toFloat(), if (hides) Hidden(b) else null)
        if (e.border.isPlain) return b
        val (w, h) = e.border.layout(b.width, b.height)
        // Around a small photo or a wide border the result may be larger than memory allows.
        val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        framed(Canvas(out), b, e.border, if (e.border.kind == 2) Hidden(b).soft else null) { it.drawBitmap(b, 0f, 0f, null) }
        b.recycle()
        return out
    }

    fun far(x1: Float, y1: Float, x2: Float, y2: Float) = sqrt((x1 - x2) * (x1 - x2) + (y1 - y2) * (y1 - y2))
}
