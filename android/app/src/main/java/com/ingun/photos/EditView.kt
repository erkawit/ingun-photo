package com.ingun.photos

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

/** Moves, enlarges and turns labels by hand. The photo and the video editor share it. */
class LabelHand(private val v: View, val get: () -> List<Label>, val set: (Label, Boolean) -> Unit) {
    var chosen = -1
    var onChoose: (Label?) -> Unit = {}
    var onEdit: (Label) -> Unit = {}
    var onDelete: (Label) -> Unit = {}

    private var x0 = 0f; private var y0 = 0f
    private var from: Words? = null
    private var how = 0
    private var moved = false
    private var again = false
    private var span = 0f; private var turn = 0f
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = v.dp(1.5f).toFloat().coerceAtLeast(2f); color = v.context.getColor(R.color.accent) }
    private val knob = Paint(Paint.ANTI_ALIAS_FLAG)
    private val cross = v.context.getDrawable(R.drawable.ic_close)!!.mutate().apply { setTint(-1) }
    private val pull = v.context.getDrawable(R.drawable.ic_resize)!!.mutate().apply { setTint(-1) }

    fun now() = get().find { it.id == chosen }

    /** [area] is where the picture is on the screen. */
    fun draw(c: Canvas, area: RectF) {
        val t = now()?.words ?: return
        val (w, h) = Draw.measure(t, min(area.width(), area.height()))
        c.save()
        c.translate(area.left + t.x * area.width(), area.top + t.y * area.height())
        c.rotate(t.turn)
        c.drawRoundRect(RectF(-w / 2, -h / 2, w / 2, h / 2), 6f, 6f, line)
        val r = v.dp(13)
        knob.color = line.color
        for ((x, d) in listOf(-w / 2 to cross, w / 2 to pull)) {
            val y = if (d === cross) -h / 2 else h / 2
            c.drawCircle(x, y, r.toFloat(), knob)
            val k = r * 6 / 10
            d.setBounds((x - k).toInt(), (y - k).toInt(), (x + k).toInt(), (y + k).toInt())
            d.draw(c)
        }
        c.restore()
    }

    private fun inner(t: Words, area: RectF, x: Float, y: Float): Pair<Float, Float> {
        val p = floatArrayOf(x - area.left - t.x * area.width(), y - area.top - t.y * area.height())
        Matrix().apply { setRotate(-t.turn) }.mapPoints(p)
        return p[0] to p[1]
    }

    /** Whether the touch was about a label. */
    fun touch(e: MotionEvent, area: RectF): Boolean {
        val short = min(area.width(), area.height())
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                x0 = e.x; y0 = e.y; moved = false; how = 0; again = false
                now()?.let { l ->
                    val (w, h) = Draw.measure(l.words, short)
                    val (x, y) = inner(l.words, area, e.x, e.y)
                    val near = v.dp(24)
                    if (hypot(x + w / 2, y + h / 2) < near) { onDelete(l); how = 9; return true }
                    if (hypot(x - w / 2, y - h / 2) < near) { how = 2; from = l.words; return true }
                }
                val hit = get().lastOrNull { l ->
                    val (w, h) = Draw.measure(l.words, short)
                    val (x, y) = inner(l.words, area, e.x, e.y)
                    abs(x) < max(w / 2, v.dp(20).toFloat()) && abs(y) < max(h / 2, v.dp(20).toFloat())
                }
                if (hit == null) { val had = chosen >= 0; if (had) { chosen = -1; onChoose(null); v.invalidate() }; how = if (had) 9 else 0; return had }
                again = hit.id == chosen
                chosen = hit.id; from = hit.words; how = 1
                if (!again) onChoose(hit)
                v.invalidate()
                return true
            }
            MotionEvent.ACTION_POINTER_DOWN -> if (how in 1..3 && e.pointerCount == 2) {
                how = 3; from = now()?.words; moved = true
                span = hypot(e.getX(1) - e.getX(0), e.getY(1) - e.getY(0)); turn = atan2(e.getY(1) - e.getY(0), e.getX(1) - e.getX(0))
                x0 = (e.getX(0) + e.getX(1)) / 2; y0 = (e.getY(0) + e.getY(1)) / 2
            }
            MotionEvent.ACTION_MOVE -> {
                val f = from
                val l = now()
                if (how !in 1..3 || f == null || l == null) return how != 0
                if (!moved && hypot(e.x - x0, e.y - y0) < v.dp(5)) return true
                moved = true
                set(l.copy(words = when {
                    how == 1 -> {
                        var x = f.x + (e.x - x0) / area.width(); var y = f.y + (e.y - y0) / area.height()
                        // Snaps to the middle.
                        if (near(x, .5f, .012f)) x = .5f
                        if (near(y, .5f, .012f)) y = .5f
                        f.copy(x = x.coerceIn(0f, 1f), y = y.coerceIn(0f, 1f))
                    }
                    how == 2 -> {
                        val cx = area.left + f.x * area.width(); val cy = area.top + f.y * area.height()
                        val k = hypot(e.x - cx, e.y - cy) / max(1f, hypot(x0 - cx, y0 - cy))
                        f.copy(size = (f.size * k).coerceIn(.015f, 1.5f), turn = snap(f.turn + deg(atan2(e.y - cy, e.x - cx) - atan2(y0 - cy, x0 - cx))))
                    }
                    e.pointerCount < 2 -> l.words
                    else -> {
                        val k = hypot(e.getX(1) - e.getX(0), e.getY(1) - e.getY(0)) / max(1f, span)
                        val a = atan2(e.getY(1) - e.getY(0), e.getX(1) - e.getX(0)) - turn
                        f.copy(size = (f.size * k).coerceIn(.015f, 1.5f), turn = snap(f.turn + deg(a)),
                            x = (f.x + ((e.getX(0) + e.getX(1)) / 2 - x0) / area.width()).coerceIn(0f, 1f), y = (f.y + ((e.getY(0) + e.getY(1)) / 2 - y0) / area.height()).coerceIn(0f, 1f))
                    }
                }), false)
                v.invalidate()
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                val l = now()
                if (l != null && how in 1..3) { if (moved) set(l, true) else if (again && how == 1) onEdit(l) }
                val was = how != 0
                how = 0; from = null
                return was
            }
        }
        return how != 0
    }

    private fun deg(r: Float) = Math.toDegrees(r.toDouble()).toFloat()
    private fun snap(d: Float): Float { val n = Math.round(d / 45) * 45f; return if (abs(d - n) < 3) n else d }
}

/** The photo in the editor. */
@SuppressLint("ViewConstructor")
class EditView(c: Context) : View(c) {
    enum class Mode { LOOK, CROP, DRAW, FIGURE, HEAL, LABEL }

    var mode = Mode.LOOK
        set(m) { field = m; if (m == Mode.CROP) unzoom(); if (m != Mode.LABEL) hand.chosen = -1; invalidate() }

    /** The photo with its look but without marks; what is shown while comparing. */
    var photo: Bitmap? = null
    var before: Bitmap? = null
    var comparing = false
        set(v) { field = v; invalidate() }
    var edits = Edits()
    var hidden: Draw.Hidden? = null

    /** The uncropped photo, with its look, for the crop screen. */
    var whole: Bitmap? = null
    var geometry = Geometry()
    /** Width to height that the box keeps; 0 for any. */
    var ratio = 0f
    var onBox: (Box) -> Unit = {}

    var brush = Brush.PEN
    var figure = Figure.ARROW
    var filled = false
    var size = .02f
    var color = 0xFFFF3B4E.toInt()
    var onMark: (Mark) -> Unit = {}
    var onHeal: (Float, Float) -> Unit = { _, _ -> }

    val hand = LabelHand(this, { edits.marks.filterIsInstance<Label>() }) { l, done ->
        edits = edits.copy(marks = edits.marks.map { if (it is Label && it.id == l.id) l else it })
        if (done) onLabel()
    }
    var onLabel: () -> Unit = {}

    private val paint = Pictures.smooth
    private val zoom = Matrix()
    private var scale = 1f
    private var live: Mark? = null
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; color = -1 }
    private val shade = Paint().apply { color = 0x99000000.toInt() }

    init { if (android.os.Build.VERSION.SDK_INT < 28) setLayerType(LAYER_TYPE_SOFTWARE, null) }

    private fun unzoom() { zoom.reset(); scale = 1f }

    /** Where a picture of this size goes on the screen. */
    private fun place(w: Float, h: Float, margin: Int = 8): RectF {
        val m = dp(margin).toFloat()
        val k = min((width - 2 * m) / w, (height - 2 * m) / h)
        return RectF((width - w * k) / 2, (height - h * k) / 2, (width + w * k) / 2, (height + h * k) / 2)
    }

    /** The photo on the screen without its border. */
    private fun area(): RectF {
        val b = photo ?: return RectF(0f, 0f, 1f, 1f)
        val (tw, th, x, y) = edits.border.layout(b.width, b.height)
        val r = place(tw.toFloat(), th.toFloat())
        val k = r.width() / tw
        return RectF(r.left + x * k, r.top + y * k, r.left + (x + b.width) * k, r.top + (y + b.height) * k).also { zoom.mapRect(it) }
    }

    override fun onDraw(c: Canvas) {
        if (mode == Mode.CROP) return drawCrop(c)
        val b = (if (comparing) before else null) ?: photo ?: return
        val e = if (comparing) edits.copy(marks = emptyList(), border = Border()) else edits
        val (tw, th) = e.border.layout(b.width, b.height)
        val r = place(tw.toFloat(), th.toFloat())
        c.save()
        c.concat(zoom)
        c.translate(r.left, r.top)
        val k = r.width() / tw
        c.scale(k, k)
        Draw.framed(c, b, e.border, hidden?.soft) { k2 ->
            k2.drawBitmap(b, 0f, 0f, paint)
            Draw.marks(k2, live?.let { e.marks + it } ?: e.marks, b.width.toFloat(), b.height.toFloat(), hidden)
        }
        c.restore()
        if (comparing) return
        if (mode == Mode.LABEL) hand.draw(c, area())
        if (mode == Mode.HEAL && healing) { line.strokeWidth = dp(2).toFloat(); val a = area(); c.drawCircle(px, py, size * min(a.width(), a.height()), line) }
    }

    // Cropping

    private fun frame(): RectF { val w = whole ?: return RectF(0f, 0f, 1f, 1f); val (a, b) = geometry.frame(w.width, w.height); return place(a.toFloat(), b.toFloat(), 24) }

    private fun drawCrop(c: Canvas) {
        val w = whole ?: return
        val r = frame()
        val (fw, _) = geometry.frame(w.width, w.height)
        c.save()
        c.clipRect(r)
        c.translate(r.left, r.top)
        c.scale(r.width() / fw, r.width() / fw)
        c.drawBitmap(w, Matrix().apply { setValues(geometry.whole(w.width, w.height).v) }, paint)
        c.restore()
        val b = geometry.box.let { RectF(r.left + it.l * r.width(), r.top + it.t * r.height(), r.left + it.r * r.width(), r.top + it.b * r.height()) }
        c.drawRect(r.left, r.top, r.right, b.top, shade); c.drawRect(r.left, b.bottom, r.right, r.bottom, shade)
        c.drawRect(r.left, b.top, b.left, b.bottom, shade); c.drawRect(b.right, b.top, r.right, b.bottom, shade)
        line.strokeWidth = dp(1).toFloat(); line.alpha = 130
        for (i in 1..2) {
            c.drawLine(b.left + b.width() * i / 3, b.top, b.left + b.width() * i / 3, b.bottom, line)
            c.drawLine(b.left, b.top + b.height() * i / 3, b.right, b.top + b.height() * i / 3, line)
        }
        line.alpha = 255
        c.drawRect(b, line)
        line.strokeWidth = dp(3).toFloat()
        val n = dp(20).toFloat()
        for ((x, sx) in listOf(b.left to 1f, b.right to -1f)) for ((y, sy) in listOf(b.top to 1f, b.bottom to -1f)) { c.drawLine(x, y, x + n * sx, y, line); c.drawLine(x, y, x, y + n * sy, line) }
    }

    private var edges = 0
    private var box0 = Box()

    private fun touchCrop(e: MotionEvent) {
        val r = frame()
        val b = geometry.box
        val x = (e.x - r.left) / r.width(); val y = (e.y - r.top) / r.height()
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                px = x; py = y; box0 = b
                val nx = dp(28) / r.width(); val ny = dp(28) / r.height()
                val inX = x > b.l - nx && x < b.r + nx; val inY = y > b.t - ny && y < b.b + ny
                edges = 0
                if (inX && inY) {
                    if (abs(x - b.l) < nx) edges = 1 else if (abs(x - b.r) < nx) edges = 2
                    if (abs(y - b.t) < ny) edges += 4 else if (abs(y - b.b) < ny) edges += 8
                    if (edges == 0) edges = 16
                }
            }
            MotionEvent.ACTION_MOVE -> {
                val dx = x - px; val dy = y - py
                val least = .05f
                if (edges == 16) {
                    val l = (box0.l + dx).coerceIn(0f, 1 - box0.w); val t = (box0.t + dy).coerceIn(0f, 1 - box0.h)
                    onBox(Box(l, t, l + box0.w, t + box0.h))
                } else if (edges != 0) {
                    var l = if (edges and 1 != 0) (box0.l + dx).coerceIn(0f, box0.r - least) else box0.l
                    var rr = if (edges and 2 != 0) (box0.r + dx).coerceIn(box0.l + least, 1f) else box0.r
                    var t = if (edges and 4 != 0) (box0.t + dy).coerceIn(0f, box0.b - least) else box0.t
                    var bb = if (edges and 8 != 0) (box0.b + dy).coerceIn(box0.t + least, 1f) else box0.b
                    if (ratio > 0) {
                        // Widths and heights here are parts of the frame, whose own sides differ.
                        val k = ratio * r.height() / r.width()
                        var w = rr - l; var h = bb - t
                        if (edges and 3 == 0) w = h * k else h = w / k
                        val left = if (edges and 1 != 0) rr else if (edges and 2 != 0) 1 - l else 2 * min((l + rr) / 2, 1 - (l + rr) / 2)
                        val up = if (edges and 4 != 0) bb else if (edges and 8 != 0) 1 - t else 2 * min((t + bb) / 2, 1 - (t + bb) / 2)
                        val s = min(1f, min(left / w, up / h)); w *= s; h *= s
                        if (edges and 1 != 0) l = rr - w else if (edges and 2 != 0) rr = l + w else { val m = (l + rr) / 2; l = m - w / 2; rr = m + w / 2 }
                        if (edges and 4 != 0) t = bb - h else if (edges and 8 != 0) bb = t + h else { val m = (t + bb) / 2; t = m - h / 2; bb = m + h / 2 }
                    }
                    onBox(Box(l.coerceIn(0f, 1f), t.coerceIn(0f, 1f), rr.coerceIn(0f, 1f), bb.coerceIn(0f, 1f)))
                }
            }
        }
        invalidate()
    }

    // Touching

    private var px = 0f; private var py = 0f
    private var healing = false
    private var two = false
    private var span = 0f

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(e: MotionEvent): Boolean {
        if (photo == null) return false
        if (mode == Mode.CROP) { touchCrop(e); return true }
        val a = area()
        if (mode == Mode.LABEL && !two && hand.touch(e, a)) return true
        if (e.actionMasked == MotionEvent.ACTION_DOWN) two = false
        if (e.pointerCount >= 2) {
            // Two fingers move and enlarge the photo in every tool.
            val x = (e.getX(0) + e.getX(1)) / 2; val y = (e.getY(0) + e.getY(1)) / 2
            val s = hypot(e.getX(1) - e.getX(0), e.getY(1) - e.getY(0))
            if (two && e.actionMasked == MotionEvent.ACTION_MOVE) {
                val k = (scale * s / max(1f, span)).coerceIn(1f, 12f) / scale
                scale *= k
                zoom.postScale(k, k, x, y); zoom.postTranslate(x - px, y - py)
                if (scale == 1f) zoom.reset()
            }
            two = true; live = null; healing = false; px = x; py = y; span = s
            invalidate()
            return true
        }
        if (two) return true
        val x = ((e.x - a.left) / a.width()); val y = ((e.y - a.top) / a.height())
        when (mode) {
            Mode.DRAW -> when (e.actionMasked) {
                // Thinner when enlarged, so that details can be drawn.
                MotionEvent.ACTION_DOWN -> live = Stroke(brush, listOf(x, y), size / scale, color)
                MotionEvent.ACTION_MOVE -> (live as? Stroke)?.let { s ->
                    val more = ArrayList<Float>()
                    for (i in 0 until e.historySize) { more.add((e.getHistoricalX(i) - a.left) / a.width()); more.add((e.getHistoricalY(i) - a.top) / a.height()) }
                    more.add(x); more.add(y)
                    live = s.copy(points = s.points + more)
                }
                MotionEvent.ACTION_UP -> live?.let { live = null; onMark(it) }
                MotionEvent.ACTION_CANCEL -> live = null
            }
            Mode.FIGURE -> when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> live = Shape2(figure, x, y, x, y, size / scale, color, filled)
                MotionEvent.ACTION_MOVE -> live = (live as? Shape2)?.copy(x2 = x, y2 = y)
                MotionEvent.ACTION_UP -> { (live as? Shape2)?.let { if (Draw.far(it.x1 * a.width(), it.y1 * a.height(), e.x - a.left, e.y - a.top) > dp(6)) onMark(it) }; live = null }
                MotionEvent.ACTION_CANCEL -> live = null
            }
            Mode.HEAL -> {
                px = e.x; py = e.y; healing = e.actionMasked != MotionEvent.ACTION_UP && e.actionMasked != MotionEvent.ACTION_CANCEL
                if (e.actionMasked == MotionEvent.ACTION_UP && x in 0f..1f && y in 0f..1f) { performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP); onHeal(x, y) }
            }
            else -> if (scale > 1) {
                if (e.actionMasked == MotionEvent.ACTION_MOVE) zoom.postTranslate(e.x - px, e.y - py)
                px = e.x; py = e.y
            }
        }
        invalidate()
        return true
    }
}

/** Five points that bend the light and dark parts of a photo. */
@SuppressLint("ViewConstructor")
class CurveView(c: Context, var points: List<Float>, val color: Int, val change: (List<Float>, Boolean) -> Unit) : View(c) {
    private val p = Paint(Paint.ANTI_ALIAS_FLAG)
    private var held = -1

    override fun onDraw(k: Canvas) {
        val m = dp(12).toFloat()
        val w = width - 2 * m; val h = height - 2 * m
        p.style = Paint.Style.STROKE; p.strokeWidth = dp(1).toFloat(); p.color = context.getColor(R.color.line)
        for (i in 0..4) { k.drawLine(m + w * i / 4, m, m + w * i / 4, m + h, p); k.drawLine(m, m + h * i / 4, m + w, m + h * i / 4, p) }
        k.drawLine(m, m + h, m + w, m, p)
        p.color = color; p.strokeWidth = dp(2.5f).toFloat()
        val t = curveTable(points)
        for (i in 1..255) k.drawLine(m + w * (i - 1) / 255, m + h * (1 - t[i - 1]), m + w * i / 255, m + h * (1 - t[i]), p)
        p.style = Paint.Style.FILL
        points.forEachIndexed { i, y -> k.drawCircle(m + w * i / 4, m + h * (1 - y), dp(if (i == held) 9 else 6).toFloat(), p) }
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(e: MotionEvent): Boolean {
        val m = dp(12).toFloat()
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> { parent.requestDisallowInterceptTouchEvent(true); held = Math.round((e.x - m) / (width - 2 * m) * 4).coerceIn(0, 4) }
            MotionEvent.ACTION_MOVE -> if (held >= 0) { points = points.toMutableList().also { it[held] = (1 - (e.y - m) / (height - 2 * m)).coerceIn(0f, 1f) }; change(points, false) }
            else -> { held = -1; change(points, true) }
        }
        invalidate()
        return true
    }
}
