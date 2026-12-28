package com.ingun.photos

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Path
import android.graphics.RectF
import android.net.Uri
import android.os.Bundle
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.LinearLayout
import kotlin.math.max
import kotlin.math.min

/** Two to nine photos on one sheet. */
class CollageActivity : Screen() {
    private lateinit var sheet: SheetView
    private lateinit var panel: LinearLayout
    private var uris: List<Uri> = emptyList()
    override val restyles get() = false

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        @Suppress("DEPRECATION")
        uris = (intent.getParcelableArrayListExtra<Uri>("uris") ?: arrayListOf()).take(9)
        if (uris.size < 2) return finish()
        sheet = SheetView(this)
        panel = column().apply { setBackgroundColor(getColor(R.color.bar)) }
        val top = line(
            icon(R.drawable.ic_close, R.string.close) { finish() },
            text(getString(R.string.collage), 18f, true).apply { layoutParams = row(0, WRAP_CONTENT, 1f) },
            button(getString(R.string.save)) { save() }.apply { layoutParams = row(WRAP_CONTENT, dp(40)).apply { marginEnd = dp(12) } },
        ).apply { minimumHeight = dp(56) }
        setContentView(column(top, sheet.apply { layoutParams = row(MATCH_PARENT, 0, 1f) }, panel).apply { insets { setPadding(it.left, it.top, it.right, 0); panel.setPadding(0, dp(6), 0, it.bottom + dp(6)) } })
        fill()
        val busy = Busy(this, getString(R.string.loading))
        later({ uris.map { Pictures.load(this, it, 900_000) } }) { r ->
            busy.dismiss()
            r.onSuccess { sheet.show(it) }.onFailure { say(R.string.cannot_open); finish() }
        }
    }

    private fun fill() {
        panel.removeAllViews()
        val n = uris.size
        panel.addView(strip(*LAYOUTS[n]!!.indices.map { i -> LayoutIcon(this, LAYOUTS[n]!![i], i == sheet.layout) { sheet.layout = i; sheet.home(); fill() }.apply { layoutParams = row(dp(48), dp(48)).apply { setMargins(dp(4), dp(4), dp(4), dp(4)) } } }.toTypedArray()))
        panel.addView(strip(*listOf(1f to "1:1", 4 / 5f to "4:5", 9 / 16f to "9:16", 3 / 4f to "3:4", 4 / 3f to "4:3", 16 / 9f to "16:9").map { (r, t) -> chip(t, r == sheet.ratio) { sheet.ratio = r; sheet.home(); fill() } }.toTypedArray()).apply { setPadding(0, dp(4), 0, dp(4)) })
        panel.addView(line(
            slider(getString(R.string.gap), 0, 60, (sheet.gap * 1000).toInt(), 12) { sheet.gap = it / 1000f; sheet.invalidate() }.apply { layoutParams = row(0, WRAP_CONTENT, 1f) },
            slider(getString(R.string.round_corners), 0, 100, (sheet.round * 1000).toInt()) { sheet.round = it / 1000f; sheet.invalidate() }.apply { layoutParams = row(0, WRAP_CONTENT, 1f) },
        ))
        panel.addView(colors(sheet.back, false) { sheet.back = it; sheet.invalidate(); fill() })
    }

    private fun save() {
        val busy = Busy(this, getString(R.string.saving))
        val long = 3000
        val w = if (sheet.ratio >= 1) long else (long * sheet.ratio).toInt()
        val h = if (sheet.ratio >= 1) (long / sheet.ratio).toInt() else long
        later({
            // Read again, larger, for the finished sheet.
            val big = uris.map { Pictures.load(this, it, 2_500_000) }
            val b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            sheet.paint(Canvas(b), w.toFloat(), h.toFloat(), big)
            Library.add(this, "collage-${System.currentTimeMillis() / 1000}.jpg", "image/jpeg", Library.OWN) { Pictures.write(b, 0, Prefs.quality, it) }
        }) { r ->
            busy.dismiss()
            r.onSuccess {
                Library.load(App.it)
                Sheet(this, getString(R.string.saved))
                    .item(R.drawable.ic_share, getString(R.string.share)) { Partners.share(this, listOf(it), listOf("image/jpeg")) }
                    .item(R.drawable.ic_edit, getString(R.string.edit)) { startActivity(Intent(this, EditorActivity::class.java).setDataAndType(it, "image/jpeg")); finish() }
                    .item(R.drawable.ic_check, getString(R.string.done)) { finish() }.show()
            }.onFailure { say(R.string.save_failed) }
        }
    }

    companion object {
        private fun grid(vararg rows: Int): List<Box> = rows.flatMapIndexed { y, n -> (0 until n).map { x -> Box(x / n.toFloat(), y / rows.size.toFloat(), (x + 1) / n.toFloat(), (y + 1) / rows.size.toFloat()) } }
        private fun sideways(l: List<Box>) = l.map { Box(it.t, it.l, it.b, it.r) }
        private fun big(n: Int, part: Float) = listOf(Box(0f, 0f, 1f, part)) + (0 until n - 1).map { Box(it / (n - 1f), part, (it + 1) / (n - 1f), 1f) }
        private fun both(l: List<Box>) = listOf(l, sideways(l))

        /** Where the photos go, as parts of the sheet, for each number of photos. */
        val LAYOUTS: Map<Int, List<List<Box>>> = mapOf(
            2 to both(grid(2)) + both(big(2, .66f)),
            3 to both(big(3, .6f)) + both(grid(3)) + both(grid(1, 2).reversed()),
            4 to listOf(grid(2, 2)) + both(big(4, .66f)) + both(grid(4)) + both(grid(1, 2, 1)),
            5 to both(grid(2, 3)) + both(big(5, .7f)) + both(grid(1, 2, 2)),
            6 to both(grid(3, 3)) + both(grid(1, 2, 3)) + both(big(6, .75f)),
            7 to both(grid(2, 3, 2)) + both(grid(1, 3, 3)),
            8 to both(grid(3, 2, 3)) + both(grid(4, 4)) + both(grid(2, 3, 3)),
            9 to listOf(grid(3, 3, 3)) + both(grid(2, 3, 4)) + both(grid(1, 4, 4)),
        )
    }

    @SuppressLint("ViewConstructor")
    private class LayoutIcon(c: Context, val boxes: List<Box>, val on: Boolean, f: () -> Unit) : View(c) {
        private val p = android.graphics.Paint(1)
        init { touch(if (on) c.getColor(R.color.accent_soft) else 0); setOnClickListener { f() }; contentDescription = c.getString(R.string.layout); isSelected = on }
        override fun onDraw(c: Canvas) {
            p.color = context.getColor(if (on) R.color.accent else R.color.faint)
            val m = dp(10); val s = width - 2 * m; val g = dp(1)
            for (b in boxes) c.drawRect(m + b.l * s + g, m + b.t * s + g, m + b.r * s - g, m + b.b * s - g, p)
        }
    }

    /** Shows the sheet; each photo can be moved, enlarged, and swapped with another by holding it. */
    private class SheetView(val a: CollageActivity) : View(a) {
        var layout = 0
        var ratio = 1f
        var gap = .012f
        var round = 0f
        var back = -1
        private var pictures: List<Bitmap> = emptyList()
        /** For each place: which photo, how far enlarged, and how far moved as a part of the space there is. */
        private var order = IntArray(0); private var zoom = FloatArray(0); private var panX = FloatArray(0); private var panY = FloatArray(0)
        private var held = -1; private var swap = -1; private var over = -1

        fun show(l: List<Bitmap>) { pictures = l; order = IntArray(l.size) { it }; home() }
        fun home() { zoom = FloatArray(pictures.size) { 1f }; panX = FloatArray(pictures.size); panY = FloatArray(pictures.size); invalidate() }

        private fun area(): RectF { val m = dp(12).toFloat(); val k = min((width - 2 * m) / ratio, height - 2 * m); return RectF((width - k * ratio) / 2, (height - k) / 2, (width + k * ratio) / 2, (height + k) / 2) }
        private fun cell(b: Box, w: Float, h: Float): RectF {
            val g = gap * max(w, h)
            // The gap is as wide at the edge as between the photos.
            val iw = w - g; val ih = h - g
            return RectF(g / 2 + b.l * iw + g / 2, g / 2 + b.t * ih + g / 2, g / 2 + b.r * iw - g / 2, g / 2 + b.b * ih - g / 2)
        }
        private val boxes get() = LAYOUTS[pictures.size]!![layout]

        fun paint(c: Canvas, w: Float, h: Float, l: List<Bitmap>) {
            c.drawColor(back)
            boxes.forEachIndexed { i, b ->
                val r = cell(b, w, h)
                val p = l[order[i]]
                val k = max(r.width() / p.width, r.height() / p.height) * zoom[i]
                val sx = (p.width * k - r.width()) / 2; val sy = (p.height * k - r.height()) / 2
                c.save()
                val q = round * max(w, h)
                c.clipPath(Path().apply { addRoundRect(r, q, q, Path.Direction.CW) })
                c.drawBitmap(p, Matrix().apply { setScale(k, k); postTranslate(r.centerX() - p.width * k / 2 + panX[i] * sx, r.centerY() - p.height * k / 2 + panY[i] * sy) }, Pictures.smooth)
                if (i == swap || i == over) c.drawColor(if (i == swap) 0x66FFFFFF else 0x6635D07F)
                c.restore()
            }
        }

        override fun onDraw(c: Canvas) {
            if (pictures.isEmpty()) return
            val r = area()
            c.save(); c.clipRect(r); c.translate(r.left, r.top)
            paint(c, r.width(), r.height(), pictures)
            c.restore()
        }

        private fun at(x: Float, y: Float): Int { val r = area(); return boxes.indexOfFirst { cell(it, r.width(), r.height()).contains(x - r.left, y - r.top) } }

        private val pinch = ScaleGestureDetector(a, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
            override fun onScale(d: ScaleGestureDetector): Boolean { if (held >= 0) { zoom[held] = (zoom[held] * d.scaleFactor).coerceIn(1f, 5f); invalidate() }; return true }
        })
        private val moves = GestureDetector(a, object : GestureDetector.SimpleOnGestureListener() {
            override fun onDown(e: MotionEvent): Boolean { held = at(e.x, e.y); return true }
            override fun onScroll(s: MotionEvent?, e: MotionEvent, dx: Float, dy: Float): Boolean {
                if (held < 0 || swap >= 0) return true
                val r = area(); val b = cell(boxes[held], r.width(), r.height()); val p = pictures[order[held]]
                val k = max(b.width() / p.width, b.height() / p.height) * zoom[held]
                val sx = (p.width * k - b.width()) / 2; val sy = (p.height * k - b.height()) / 2
                if (sx > 1) panX[held] = (panX[held] - dx / sx).coerceIn(-1f, 1f)
                if (sy > 1) panY[held] = (panY[held] - dy / sy).coerceIn(-1f, 1f)
                invalidate()
                return true
            }
            override fun onLongPress(e: MotionEvent) { if (held >= 0) { swap = held; performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS); invalidate() } }
        })

        @SuppressLint("ClickableViewAccessibility")
        override fun onTouchEvent(e: MotionEvent): Boolean {
            if (pictures.isEmpty()) return false
            pinch.onTouchEvent(e); moves.onTouchEvent(e)
            if (swap >= 0) {
                over = at(e.x, e.y).takeIf { it != swap } ?: -1
                if (e.actionMasked == MotionEvent.ACTION_UP) {
                    if (over >= 0) { val o = order[swap]; order[swap] = order[over]; order[over] = o; for (i in listOf(swap, over)) { zoom[i] = 1f; panX[i] = 0f; panY[i] = 0f } }
                    swap = -1; over = -1
                } else if (e.actionMasked == MotionEvent.ACTION_CANCEL) { swap = -1; over = -1 }
                invalidate()
            }
            return true
        }
    }
}
