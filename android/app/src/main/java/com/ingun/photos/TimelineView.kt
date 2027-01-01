package com.ingun.photos

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.net.Uri
import android.text.TextPaint
import android.text.TextUtils
import android.util.LruCache
import android.view.GestureDetector
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.widget.OverScroller
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** The film as strips: clips on top, then titles and sounds. The line in the middle is where the film is at. */
@SuppressLint("ViewConstructor")
class TimelineView(private val a: Context) : View(a) {
    var film = Film()
        set(f) { field = f; if (chosen != 0 && (f.clips.none { it.id == chosen } && f.titles.none { it.id == chosen } && f.sounds.none { it.id == chosen })) chosen = 0; invalidate() }
    var time = 0L
        set(t) { field = t.coerceIn(0, max(0, film.length)); invalidate() }
    var chosen = 0
        set(i) { field = i; invalidate() }

    var onSeek: (Long) -> Unit = {}
    var onHold: () -> Unit = {}
    var onChoose: (Int) -> Unit = {}
    /** A changed film; true once the finger is lifted. */
    var onChange: (Film, Boolean) -> Unit = { _, _ -> }
    var onJoin: (Int) -> Unit = {}

    /** Pixels a second. */
    private var scale = dp(56).toFloat()
    private val clipH = dp(56); private val rowH = dp(30); private val gap = dp(6); private val head = dp(20)
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val words = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { textSize = dp(12).toFloat(); typeface = Fonts.regular }
    private val scroll = OverScroller(a)

    private fun x(t: Long) = width / 2f + (t - time) * scale / SECOND
    private fun t(px: Float) = (px / scale * SECOND).toLong()

    override fun onMeasure(w: Int, h: Int) = setMeasuredDimension(MeasureSpec.getSize(w), head + clipH + 2 * (rowH + gap) + (lanes() - 1) * (rowH + gap / 2) + (max(1, soundRows().maxOfOrNull { it.value + 1 } ?: 1) - 1) * (rowH + gap / 2) + gap * 2)

    /** The rows of titles: one for each layer, and an empty one below them while a title is carried. */
    private fun lanes() = (film.titles.maxOfOrNull { it.lane } ?: 0) + 1 + if (slide && film.titles.any { it.id == chosen }) 1 else 0
    private val laneH get() = rowH + gap / 2
    private var laneCount = 1
    /** The row at height [y], counted from the first row of titles. */
    private fun laneAt(y: Float) = ((y - head - clipH - gap) / laneH).toInt().coerceIn(0, (from.titles.maxOfOrNull { it.lane } ?: 0) + 1)

    /** Sounds that overlap go below each other. */
    private fun soundRows(): Map<Int, Int> {
        val ends = ArrayList<Long>()
        return film.sounds.sortedBy { it.start }.associate { s ->
            var r = ends.indexOfFirst { it <= s.start }
            if (r < 0) { ends.add(0); r = ends.lastIndex }
            ends[r] = s.end
            s.id to r
        }
    }

    private fun clipBox(i: Int): RectF { val s = film.startOf(i); return RectF(x(s) + 1, head.toFloat(), x(s + film.clips[i].length) - 1, (head + clipH).toFloat()) }
    private fun titleBox(t: Title): RectF { val y = head + clipH + gap + t.lane * laneH; return RectF(x(t.start), y.toFloat(), x(t.end), (y + rowH).toFloat()) }
    private fun soundBox(s: Sound, row: Int): RectF { val y = head + clipH + 2 * gap + rowH + (lanes() - 1) * laneH + row * (rowH + gap / 2); return RectF(x(s.start), y.toFloat(), x(min(s.end, max(s.start, film.length))), (y + rowH).toFloat()) }

    private fun boxOf(id: Int): RectF? {
        film.clips.indexOfFirst { it.id == id }.takeIf { it >= 0 }?.let { return clipBox(it) }
        film.titles.find { it.id == id }?.let { return titleBox(it) }
        return film.sounds.find { it.id == id }?.let { soundBox(it, soundRows()[id] ?: 0) }
    }

    override fun onDraw(c: Canvas) {
        // More or fewer rows of titles make the view taller or shorter.
        if (lanes() != laneCount) { laneCount = lanes(); requestLayout() }
        ruler(c)
        // A faint band for every row of titles, so that an empty one can be seen and dropped on.
        fill.color = a.getColor(R.color.line)
        for (l in 0 until lanes()) { val y = (head + clipH + gap + l * laneH).toFloat(); c.drawRoundRect(0f, y, width.toFloat(), y + rowH, dp(6).toFloat(), dp(6).toFloat(), fill.apply { alpha = 70 }) }
        fill.alpha = 255
        film.clips.forEachIndexed { i, k -> if (carried != i) strip(c, k, clipBox(i)) }
        for (t in film.titles) bar(c, titleBox(t), a.getColor(R.color.title), t.text.text.replace('\n', ' ').ifEmpty { a.getString(R.string.picture) })
        val rows = soundRows()
        for (s in film.sounds) bar(c, soundBox(s, rows[s.id]!!), a.getColor(R.color.sound), "♪ " + s.name)
        // The buttons between clips.
        for (i in 0 until film.clips.size - 1) if (carried < 0) {
            val cx = x(film.startOf(i + 1)); val cy = head + clipH / 2f; val r = dp(11)
            if (cx < -r || cx > width + r) continue
            fill.color = a.getColor(if (film.clips[i].join == Join.NONE) R.color.sheet else R.color.accent)
            c.drawRoundRect(cx - r, cy - r, cx + r, cy + r, dp(6).toFloat(), dp(6).toFloat(), fill)
            fill.color = a.getColor(if (film.clips[i].join == Join.NONE) R.color.ink else R.color.on_accent)
            val s = dp(5).toFloat()
            if (film.clips[i].join == Join.NONE) { c.drawRect(cx - 1.5f, cy - s, cx + 1.5f, cy + s, fill); c.drawRect(cx - s, cy - 1.5f, cx + s, cy + 1.5f, fill) }
            else c.drawPath(Path().apply { moveTo(cx - s, cy - s); lineTo(cx, cy); lineTo(cx - s, cy + s); close(); moveTo(cx + s, cy - s); lineTo(cx, cy); lineTo(cx + s, cy + s); close() }, fill)
        }
        if (carried >= 0) {
            val b = clipBox(carried)
            b.offset(carryX - b.centerX(), -dp(6).toFloat())
            strip(c, film.clips[carried], b)
            val at = slot()
            val sx = x(if (at > carried) film.startOf(at + 1) else film.startOf(at))
            fill.color = a.getColor(R.color.accent)
            c.drawRect(sx - dp(2), head.toFloat() - dp(4), sx + dp(2), head + clipH + dp(4f), fill)
        } else boxOf(chosen)?.let { b ->
            fill.style = Paint.Style.STROKE; fill.strokeWidth = dp(2.5f).toFloat(); fill.color = a.getColor(R.color.accent)
            val r = dp(7).toFloat()
            c.drawRoundRect(b, r, r, fill)
            fill.style = Paint.Style.FILL
            for (hx in listOf(b.left - dp(10), b.right)) {
                c.drawRoundRect(hx, b.top, hx + dp(10), b.bottom, r / 2, r / 2, fill.apply { color = a.getColor(R.color.accent) })
                fill.color = a.getColor(R.color.on_accent)
                c.drawRect(hx + dp(4), b.centerY() - dp(7), hx + dp(6), b.centerY() + dp(7), fill)
            }
        }
        fill.color = a.getColor(R.color.ink)
        c.drawRect(width / 2f - dp(1), head - dp(4f).toFloat(), width / 2f + dp(1), height.toFloat(), fill)
    }

    private fun dp(f: Float) = f * resources.displayMetrics.density

    private fun ruler(c: Canvas) {
        words.color = a.getColor(R.color.faint)
        words.textSize = dp(10).toFloat()
        val step = listOf(1, 2, 5, 10, 30, 60, 300, 600).firstOrNull { it * scale > dp(56) } ?: 1800
        var s = max(0, (t(-width / 2f) + time) / SECOND / step * step)
        while (x(s * SECOND) < width && s * SECOND <= film.length + 30 * SECOND) {
            val label = timeText(s * 1000)
            c.drawText(label, x(s * SECOND) - words.measureText(label) / 2, dp(12).toFloat(), words)
            s += step
        }
        words.textSize = dp(12).toFloat()
    }

    private fun bar(c: Canvas, b: RectF, color: Int, label: String) {
        if (b.right < 0 || b.left > width) return
        fill.color = color
        c.drawRoundRect(b, dp(7).toFloat(), dp(7).toFloat(), fill)
        words.color = -1
        val from = max(b.left, 0f) + dp(8)
        if (b.right - from > dp(12)) c.drawText(TextUtils.ellipsize(label, words, b.right - from - dp(6), TextUtils.TruncateAt.END).toString(), from, b.centerY() + dp(4), words)
    }

    // Small pictures along the clips

    private val cache = LruCache<String, Bitmap>(160)
    private val asked = HashSet<String>()
    private val reader = Executors.newSingleThreadExecutor()

    private fun strip(c: Canvas, k: Clip, b: RectF) {
        if (b.right < 0 || b.left > width) return
        c.save()
        c.clipPath(Path().apply { addRoundRect(b, dp(7).toFloat(), dp(7).toFloat(), Path.Direction.CW) })
        fill.color = a.getColor(R.color.raised)
        c.drawRect(b, fill)
        val n = clipH.toFloat()
        var x = b.left
        while (x < b.right) {
            if (x + n > 0 && x < width) {
                // One picture a second at most, so that scrolling meets the ones already there.
                val at = if (k.photo) 0L else ((k.from + ((x + n / 2 - b.left) / scale * SECOND * k.speed).toLong()) / SECOND * SECOND).coerceIn(0, max(0, k.whole - 1))
                thumb(k, at)?.let { p ->
                    val s = n / min(p.width, p.height)
                    c.save(); c.clipRect(x, b.top, x + n, b.bottom)
                    c.drawBitmap(p, null, RectF(x + (n - p.width * s) / 2, b.top + (n - p.height * s) / 2, x + (n + p.width * s) / 2, b.top + (n + p.height * s) / 2), fill)
                    c.restore()
                }
            }
            x += n
        }
        val notes = listOfNotNull(if (k.speed != 1f) "${"%.2f".format(java.util.Locale.ROOT, k.speed).trimEnd('0').trimEnd('.')}×" else null, if (k.look.changesColor) "✦" else null, if (!k.photo && (k.volume == 0f || film.muted)) "🔇" else null).joinToString(" ")
        val label = "%.1fs ".format(java.util.Locale.ROOT, k.length / 1e6) + notes
        val w = words.measureText(label)
        if (b.width() > w + dp(12)) {
            fill.color = 0x99000000.toInt()
            val from = max(b.left, 0f) + dp(4)
            c.drawRoundRect(from, b.bottom - dp(19), from + w + dp(8), b.bottom - dp(3), dp(4).toFloat(), dp(4).toFloat(), fill)
            words.color = -1
            c.drawText(label, from + dp(4), b.bottom - dp(7), words)
        }
        c.restore()
    }

    private fun thumb(k: Clip, at: Long): Bitmap? {
        val key = "${k.uri} $at"
        cache.get(key)?.let { return it }
        if (asked.add(key)) reader.execute {
            val b = runCatching { if (k.photo) Pictures.load(a, Uri.parse(k.uri), 30_000) else Pictures.frame(a, Uri.parse(k.uri), at, 120) }.getOrNull()
            post { if (b != null) { cache.put(key, b); asked.remove(key); invalidate() } }
        }
        return null
    }

    fun close() = reader.shutdownNow()

    // Touching

    private var edge = 0
    private var carried = -1
    private var carryX = 0f
    private var from = Film()
    private var x0 = 0f
    private var slide = false

    private fun slot(): Int {
        val at = t(carryX - width / 2f) + time
        var n = 0
        film.clips.forEachIndexed { i, k -> if (i != carried && at > film.startOf(i) + k.length / 2) n++ }
        return n.coerceIn(film.clips.indices)
    }

    private fun hit(x: Float, y: Float): Int {
        val m = dp(4)
        film.titles.lastOrNull { titleBox(it).let { b -> y in b.top - m / 2..b.bottom + m / 2 && x in b.left..b.right } }?.let { return it.id }
        val rows = soundRows()
        film.sounds.lastOrNull { soundBox(it, rows[it.id]!!).let { b -> y in b.top - m..b.bottom + m && x in b.left..b.right } }?.let { return it.id }
        return film.clips.filterIndexed { i, _ -> clipBox(i).contains(x, y) }.firstOrNull()?.id ?: 0
    }

    private val pinch = ScaleGestureDetector(a, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
        override fun onScale(d: ScaleGestureDetector): Boolean { scale = (scale * d.scaleFactor).coerceIn(dp(4).toFloat(), dp(260).toFloat()); invalidate(); return true }
    })

    private val gestures = GestureDetector(a, object : GestureDetector.SimpleOnGestureListener() {
        override fun onDown(e: MotionEvent): Boolean {
            scroll.forceFinished(true); onHold()
            x0 = e.x; from = film; edge = 0; slide = false
            boxOf(chosen)?.let { b ->
                val near = dp(20)
                if (e.y in b.top - dp(4)..b.bottom + dp(4)) { if (e.x in b.left - near..b.left + near / 3) edge = 1 else if (e.x in b.right - near / 3..b.right + near) edge = 2 }
            }
            if (edge != 0) parent.requestDisallowInterceptTouchEvent(true)
            return true
        }
        override fun onSingleTapUp(e: MotionEvent): Boolean {
            if (edge != 0) return true
            for (i in 0 until film.clips.size - 1) if (abs(e.x - x(film.startOf(i + 1))) < dp(16) && e.y in head.toFloat()..(head + clipH).toFloat()) { onJoin(film.clips[i].id); return true }
            val id = hit(e.x, e.y)
            chosen = if (id == chosen) 0 else id
            onChoose(chosen)
            return true
        }
        override fun onLongPress(e: MotionEvent) {
            if (edge != 0) return
            val id = hit(e.x, e.y)
            if (id == 0) return
            performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
            val i = film.clips.indexOfFirst { it.id == id }
            if (i >= 0) { if (film.clips.size > 1) { carried = i; carryX = e.x } } else { slide = true; if (chosen != id) { chosen = id; onChoose(id) } }
            invalidate()
        }
        override fun onScroll(s: MotionEvent?, e: MotionEvent, dx: Float, dy: Float): Boolean {
            if (edge == 0 && !pinch.isInProgress) { time += t(dx); onSeek(time) }
            return true
        }
        override fun onFling(s: MotionEvent?, e: MotionEvent, vx: Float, vy: Float): Boolean {
            if (edge != 0) return true
            scroll.fling((time * scale / SECOND).toInt(), 0, -vx.toInt(), 0, 0, (film.length * scale / SECOND).toInt(), 0, 0)
            postInvalidateOnAnimation()
            return true
        }
    })

    override fun computeScroll() {
        if (scroll.computeScrollOffset()) { time = t(scroll.currX.toFloat()); onSeek(time); postInvalidateOnAnimation() }
    }

    private fun trimmed(by: Long): Film {
        val id = chosen
        if (from.clips.any { it.id == id }) return from.trim(id, edge == 1, by)
        from.titles.find { it.id == id }?.let { k ->
            val least = SECOND / 5
            return from.title(id) { if (edge == 1) it.copy(start = (k.start + by).coerceIn(0, k.end - least)) else it.copy(end = (k.end + by).coerceIn(k.start + least, max(k.start + least, from.length))) }
        }
        return from.sound(id) { s ->
            if (edge == 1) { val d = by.coerceIn(-min(s.from, s.start), s.length - SECOND / 5); s.copy(from = s.from + d, start = s.start + d) }
            else s.copy(to = (min(s.to, s.from + from.length - s.start) + by).coerceIn(s.from + SECOND / 5, s.whole))
        }
    }

    /** Rows that are left empty close up, so that the rows stay 0, 1, 2 and so on. */
    private fun packed(f: Film): Film {
        val used = f.titles.map { it.lane }.distinct().sorted()
        return if (used.withIndex().all { (i, l) -> i == l }) f else f.copy(titles = f.titles.map { it.copy(lane = used.indexOf(it.lane)) })
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(e: MotionEvent): Boolean {
        pinch.onTouchEvent(e)
        if (carried < 0 && !slide) gestures.onTouchEvent(e)
        val up = e.actionMasked == MotionEvent.ACTION_UP || e.actionMasked == MotionEvent.ACTION_CANCEL
        when {
            carried >= 0 -> {
                carryX = e.x
                if (e.x < dp(40)) time -= t(dp(5).toFloat()) else if (e.x > width - dp(40)) time += t(dp(5).toFloat())
                if (up) { val to = slot(); val i = carried; carried = -1; if (e.actionMasked == MotionEvent.ACTION_UP && to != i) onChange(film.moved(i, to), true) }
                invalidate()
            }
            slide -> {
                val by = t(e.x - x0)
                // A title also goes up or down to another row, or to a new one below the rest.
                val f = from.title(chosen) { k -> val l = k.end - k.start; val s = (k.start + by).coerceIn(0, max(0, from.length - l)); k.copy(start = s, end = s + l, lane = laneAt(e.y)) }.let(::packed)
                    .sound(chosen) { s -> s.copy(start = (s.start + by).coerceIn(0, max(0, from.length - SECOND / 5))) }
                film = f; onChange(f, up)
                if (up) slide = false
            }
            edge != 0 -> {
                val f = trimmed(t(e.x - x0))
                film = f
                if (up) { edge = 0; onChange(f, true) } else onChange(f, false)
            }
        }
        return true
    }
}
