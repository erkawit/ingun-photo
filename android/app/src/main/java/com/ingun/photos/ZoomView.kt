package com.ingun.photos

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapRegionDecoder
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.drawable.Animatable
import android.graphics.drawable.Drawable
import android.net.Uri
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.widget.OverScroller
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** One photo that can be enlarged. What a big photo hides at first is read from its file once it is looked at closely. */
@SuppressLint("ViewConstructor")
class ZoomView(c: Context) : View(c) {
    var onTap: () -> Unit = {}
    /** Pulled down while not enlarged: how far, and whether the finger let go. */
    var onPull: (Float, Boolean) -> Unit = { _, _ -> }
    var onUp: () -> Unit = {}

    private var picture: Bitmap? = null
    private var moving: Drawable? = null
    private var w = 0f
    private var h = 0f
    private val m = Matrix()
    private var scale = 1f
    private var fit = 1f
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG)
    private val scroll = OverScroller(c)

    private var uri: Uri? = null
    private var info: Pictures.Info? = null
    private var sharp: Bitmap? = null
    private val sharpAt = RectF()
    private var asked = 0

    val zoomed get() = scale > fit * 1.02f

    fun clear() { stop(); picture = null; moving = null; sharp = null; uri = null; info = null; asked++; invalidate() }

    fun show(b: Bitmap, real: Pictures.Info? = null, from: Uri? = null) {
        val first = picture == null && moving == null
        picture = b
        info = real; uri = from
        size(real?.w?.toFloat() ?: b.width.toFloat(), real?.h?.toFloat() ?: b.height.toFloat(), first)
    }

    fun show(d: Drawable) {
        moving = d
        d.callback = this
        d.setBounds(0, 0, d.intrinsicWidth, d.intrinsicHeight)
        size(d.intrinsicWidth.toFloat(), d.intrinsicHeight.toFloat(), picture == null)
        if (d is Animatable) d.start()
    }

    private fun size(nw: Float, nh: Float, first: Boolean) {
        // A thumbnail that becomes the real picture keeps its place.
        val same = !first && w > 0 && abs(nw / nh - w / h) < .02f && zoomed
        val k = nw / max(1f, w)
        w = nw; h = nh
        if (same) { m.preScale(1 / k, 1 / k); scale /= k; fit = fitting() } else home()
        invalidate()
    }

    override fun verifyDrawable(d: Drawable) = d === moving || super.verifyDrawable(d)
    private fun fitting() = if (w <= 0 || width == 0) 1f else min(width / w, height / h)
    private fun home() { fit = fitting(); scale = fit; m.setScale(fit, fit); m.postTranslate((width - w * fit) / 2, (height - h * fit) / 2); sharp = null }
    override fun onSizeChanged(a: Int, b: Int, c: Int, d: Int) = home()

    override fun onDraw(c: Canvas) {
        if (w <= 0) return
        c.save()
        c.concat(m)
        val d = moving
        val p = picture
        if (d != null) d.draw(c) else if (p != null) c.drawBitmap(p, null, RectF(0f, 0f, w, h), paint)
        sharp?.let { c.drawBitmap(it, null, sharpAt, paint) }
        c.restore()
    }

    private fun zoom(k: Float, x: Float, y: Float) {
        val to = (scale * k).coerceIn(fit * .8f, max(fit * 4, 4f * resources.displayMetrics.density / 2))
        m.postScale(to / scale, to / scale, x, y)
        scale = to
        settle(); invalidate()
    }

    /** Keeps the picture from leaving the screen. */
    private fun settle() {
        val r = RectF(0f, 0f, w, h)
        m.mapRect(r)
        val dx = if (r.width() <= width) (width - r.width()) / 2 - r.left else if (r.left > 0) -r.left else if (r.right < width) width - r.right else 0f
        val dy = if (r.height() <= height) (height - r.height()) / 2 - r.top else if (r.top > 0) -r.top else if (r.bottom < height) height - r.bottom else 0f
        m.postTranslate(dx, dy)
    }

    private fun glide(to: Float, x: Float, y: Float) {
        val from = scale
        android.animation.ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 200
            addUpdateListener { val s = from + (to - from) * it.animatedFraction; zoom(s / scale, x, y); if (it.animatedFraction == 1f) closer() }
            start()
        }
    }

    /** Reads the part on the screen from the file, when the copy in memory is too coarse for it. */
    private fun closer() {
        val i = info ?: return
        val from = uri ?: return
        val p = picture ?: return
        if (moving != null || !zoomed || p.width >= i.w * .98f) return
        if (scale * w <= p.width * 1.1f) return
        val back = Matrix()
        if (!m.invert(back)) return
        val see = RectF(0f, 0f, width.toFloat(), height.toFloat())
        back.mapRect(see)
        if (!see.intersect(0f, 0f, w, h)) return
        val turn = asked + 1
        asked = turn
        var sample = 1
        while (scale * sample * 2 <= 1f) sample *= 2
        reader.execute {
            if (turn != asked) return@execute
            val b = runCatching { region(from, i, see, sample) }.getOrNull() ?: return@execute
            post { if (turn == asked) { sharp = b; sharpAt.set(see); invalidate() } else b.recycle() }
        }
    }

    private fun region(from: Uri, i: Pictures.Info, see: RectF, sample: Int): Bitmap? {
        // The file may lie on its side; the part is looked up there and then turned.
        val raw = if (i.turn % 180 == 0) i.w to i.h else i.h to i.w
        val up = Matrix().apply {
            if (i.mirror) { postScale(-1f, 1f); postTranslate(raw.first.toFloat(), 0f) }
            postRotate(i.turn.toFloat())
            when (i.turn) { 90 -> postTranslate(i.w.toFloat(), 0f); 180 -> postTranslate(i.w.toFloat(), i.h.toFloat()); 270 -> postTranslate(0f, i.h.toFloat()) }
        }
        val down = Matrix().also { up.invert(it) }
        val r = RectF(see).also { down.mapRect(it) }
        @Suppress("DEPRECATION")
        val d = context.contentResolver.openInputStream(from)!!.use { BitmapRegionDecoder.newInstance(it, false) } ?: return null
        val part = try {
            d.decodeRegion(Rect(r.left.toInt(), r.top.toInt(), r.right.toInt(), r.bottom.toInt()), BitmapFactory.Options().apply { inSampleSize = sample })
        } finally { d.recycle() } ?: return null
        if (i.turn == 0 && !i.mirror) return part
        val t = Matrix().apply { if (i.mirror) postScale(-1f, 1f); postRotate(i.turn.toFloat()) }
        return Bitmap.createBitmap(part, 0, 0, part.width, part.height, t, true)
    }

    fun stop() { (moving as? Animatable)?.stop(); scroll.forceFinished(true) }

    private var pull = 0f
    private var pulling = false

    private val pinch = ScaleGestureDetector(c, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
        override fun onScaleBegin(d: ScaleGestureDetector): Boolean { parent.requestDisallowInterceptTouchEvent(true); return true }
        override fun onScale(d: ScaleGestureDetector): Boolean { zoom(d.scaleFactor, d.focusX, d.focusY); return true }
    })

    private val gestures = GestureDetector(c, object : GestureDetector.SimpleOnGestureListener() {
        override fun onDown(e: MotionEvent): Boolean { scroll.forceFinished(true); if (zoomed) parent.requestDisallowInterceptTouchEvent(true); return true }
        override fun onSingleTapConfirmed(e: MotionEvent): Boolean { onTap(); return true }
        override fun onDoubleTap(e: MotionEvent): Boolean {
            if (zoomed) glide(fit, e.x, e.y) else glide(max(fit * 2.5f, max(width / w, height / h)), e.x, e.y)
            return true
        }
        override fun onScroll(a: MotionEvent?, b: MotionEvent, dx: Float, dy: Float): Boolean {
            if (pinch.isInProgress || b.pointerCount > 1) return true
            if (zoomed) {
                val r = RectF(0f, 0f, w, h).also { m.mapRect(it) }
                // At the edge the pager may take over.
                if (abs(dx) > abs(dy) * 1.5f && (dx < 0 && r.left >= -1 || dx > 0 && r.right <= width + 1)) parent.requestDisallowInterceptTouchEvent(false)
                m.postTranslate(-dx, -dy); settle(); invalidate()
            } else if (pulling || abs(dy) > abs(dx) * 1.5f) {
                pulling = true
                parent.requestDisallowInterceptTouchEvent(true)
                pull -= dy
                if (pull > 0) onPull(pull, false)
            }
            return true
        }
        override fun onFling(a: MotionEvent?, b: MotionEvent, vx: Float, vy: Float): Boolean {
            if (!zoomed) return false
            val r = RectF(0f, 0f, w, h).also { m.mapRect(it) }
            scroll.fling(r.left.toInt(), r.top.toInt(), vx.toInt(), vy.toInt(), (width - r.width()).toInt().coerceAtMost(0), 0, (height - r.height()).toInt().coerceAtMost(0), 0)
            postInvalidateOnAnimation()
            return true
        }
    })

    override fun computeScroll() {
        if (!scroll.computeScrollOffset()) return
        val r = RectF(0f, 0f, w, h).also { m.mapRect(it) }
        m.postTranslate(scroll.currX - r.left, scroll.currY - r.top)
        settle()
        if (scroll.isFinished) closer()
        postInvalidateOnAnimation()
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(e: MotionEvent): Boolean {
        pinch.onTouchEvent(e)
        gestures.onTouchEvent(e)
        if (e.actionMasked == MotionEvent.ACTION_UP || e.actionMasked == MotionEvent.ACTION_CANCEL) {
            if (pulling) { if (pull > 0) onPull(pull, true) else if (pull < -dp(80)) onUp() }
            pulling = false; pull = 0f
            if (scale < fit) glide(fit, width / 2f, height / 2f) else closer()
        }
        return true
    }

    private companion object { val reader = Executors.newSingleThreadExecutor()!! }
}
