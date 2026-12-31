package com.ingun.photos

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.view.GestureDetector
import android.view.Gravity
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import kotlin.math.max
import kotlin.math.min

/** Two to nine photos on one sheet. */
class CollageActivity : Screen() {
    private lateinit var sheet: SheetView
    private lateinit var panel: LinearLayout
    private var uris: MutableList<Uri> = ArrayList()
    /** Which part of the panel is open. */
    private var part = 0
    override val restyles get() = false

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        @Suppress("DEPRECATION")
        uris = (intent.getParcelableArrayListExtra<Uri>("uris") ?: arrayListOf()).take(9).toMutableList()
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
            r.onSuccess { sheet.show(it); fill() }.onFailure { say(R.string.cannot_open); finish() }
        }
    }

    fun fill() {
        panel.removeAllViews()
        val n = uris.size
        if (sheet.chosen >= 0) return photoPanel(sheet.chosen)
        when (part) {
            0 -> panel.addView(strip(*Layouts.all[n]!!.indices.map { i -> LayoutIcon(this, Layouts.all[n]!![i], i == sheet.layout) { sheet.layout = i; sheet.home(); fill() }.apply { layoutParams = row(dp(48), dp(48)).apply { setMargins(dp(4), dp(4), dp(4), dp(4)) } } }.toTypedArray()))
            1 -> panel.addView(strip(*RATIOS.map { (r, t) -> chip(t, r == sheet.ratio) { sheet.ratio = r; sheet.home(); fill() } }.toTypedArray()).apply { setPadding(0, dp(8), 0, dp(8)) })
            2 -> {
                panel.addView(line(
                    slider(getString(R.string.gap), 0, 60, (sheet.gap * 1000).toInt(), 12) { sheet.gap = it / 1000f; sheet.invalidate() }.apply { layoutParams = row(0, WRAP_CONTENT, 1f) },
                    slider(getString(R.string.border), 0, 80, (sheet.margin * 1000).toInt(), 12) { sheet.margin = it / 1000f; sheet.invalidate() }.apply { layoutParams = row(0, WRAP_CONTENT, 1f) },
                ))
                panel.addView(line(
                    slider(getString(R.string.round_corners), 0, 100, (sheet.round * 1000).toInt()) { sheet.round = it / 1000f; sheet.invalidate() }.apply { layoutParams = row(0, WRAP_CONTENT, 1f) },
                    chip(getString(R.string.shadow), sheet.shadow) { sheet.shadow = !sheet.shadow; sheet.invalidate(); fill() }.apply { (layoutParams as LinearLayout.LayoutParams).marginEnd = dp(16) },
                ))
            }
            3 -> {
                val b = sheet.backdrop
                panel.addView(colors(if (b.gradient < 0 && !b.blurred) b.color else 0, false) { sheet.backdrop = Backdrop(color = it); sheet.invalidate(); fill() })
                val swatches = Backdrop.GRADIENTS.mapIndexed { i, (from, to) ->
                    val on = b.gradient == i && !b.blurred
                    View(this).apply {
                        background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(from, to)).apply {
                            setShape(GradientDrawable.OVAL)
                            setStroke(dp(if (on) 3 else 1), getColor(if (on) R.color.accent else R.color.line))
                        }
                        contentDescription = getString(R.string.background)
                        setOnClickListener { sheet.backdrop = Backdrop(gradient = i); sheet.invalidate(); fill() }
                        layoutParams = row(dp(34), dp(34)).apply { setMargins(dp(5), dp(6), dp(5), dp(6)) }
                    }
                }
                panel.addView(strip(chip(getString(R.string.blurred), b.blurred) { sheet.backdrop = Backdrop(blurred = true); sheet.invalidate(); fill() }, *swatches.toTypedArray()))
            }
            4 -> sheet.firstRaw()?.let { first ->
                if (sheet.look.filter.isNotEmpty()) panel.addView(slider(getString(R.string.strength), 0, 100, (sheet.look.strength * 100).toInt(), 100, end = { sheet.paintAll() }) { sheet.look = sheet.look.copy(strength = it / 100f) })
                panel.addView(filterStrip(this, first, { sheet.look.filter }) { f -> sheet.look = Look(filter = f); sheet.paintAll(); fill() })
            }
        }
        val tools = line().apply { setPadding(dp(6), 0, dp(6), 0) }
        listOf(R.drawable.ic_collage to R.string.layout, R.drawable.ic_aspect to R.string.shape, R.drawable.ic_border to R.string.border, R.drawable.ic_colors to R.string.background, R.drawable.ic_filter to R.string.filters)
            .forEachIndexed { i, (icon, label) -> tools.addView(tool(icon, getString(label), i == part) { part = i; fill() }) }
        panel.addView(strip(tools))
        panel.addView(text(getString(R.string.collage_hint), 12f, color = getColor(R.color.faint)).apply { gravity = Gravity.CENTER; setPadding(dp(12), dp(2), dp(12), 0) })
    }

    /** The tools for the one photo that was tapped. */
    private fun photoPanel(place: Int) {
        val tools = line().apply { setPadding(dp(6), dp(4), dp(6), 0) }
        fun add(icon: Int, label: Int, f: () -> Unit) = tools.addView(tool(icon, getString(label)) { f() })
        add(R.drawable.ic_back, R.string.back) { sheet.chosen = -1; sheet.invalidate(); fill() }
        add(R.drawable.ic_photo, R.string.replace_photo) { replace(place) }
        add(R.drawable.ic_rotate, R.string.rotate) { sheet.turn(place) }
        add(R.drawable.ic_flip, R.string.flip) { sheet.mirror(place) }
        add(R.drawable.ic_square, if (sheet.fits(place)) R.string.fill_frame else R.string.show_all) { sheet.toggleFit(place); fill() }
        add(R.drawable.ic_reset, R.string.reset) { sheet.reset(place); fill() }
        panel.addView(strip(tools))
    }

    private fun replace(place: Int) = MainActivity.pick(this, "image/*", false) { l ->
        val u = l.firstOrNull() ?: return@pick
        later({ Pictures.load(this, u, 900_000) }) { r ->
            r.onSuccess { b -> uris[sheet.photoAt(place)] = u; sheet.replace(place, b) }.onFailure { say(R.string.cannot_open) }
        }
    }

    private fun save() {
        if (!sheet.ready) return
        val busy = Busy(this, getString(R.string.saving))
        val long = 3000
        val w = if (sheet.ratio >= 1) long else (long * sheet.ratio).toInt()
        val h = if (sheet.ratio >= 1) (long / sheet.ratio).toInt() else long
        val from = uris.toList()
        val how = sheet.how()
        later({
            // Read again, larger, for the finished sheet, and turned and coloured as on the screen.
            val big = from.mapIndexed { i, u -> how.make(Pictures.load(this, u, 2_500_000), i, true) }
            val b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            sheet.paint(Canvas(b), w.toFloat(), h.toFloat(), big, if (sheet.backdrop.blurred) soft(big[sheet.photoAt(0)]) else null, false)
            Library.add(this, "collage-${System.currentTimeMillis() / 1000}.jpg", "image/jpeg", Library.OWN) { Pictures.write(b, 0, Prefs.quality, it) }
        }) { r ->
            busy.dismiss()
            r.onSuccess {
                Library.load(App.it)
                Sheet(this, getString(R.string.saved))
                    .item(R.drawable.ic_share, getString(R.string.share)) { Partners.share(this, listOf(it), listOf("image/jpeg")) }
                    .item(R.drawable.ic_text, getString(R.string.add_text)) { startActivity(Intent(this, EditorActivity::class.java).setDataAndType(it, "image/jpeg")); finish() }
                    .item(R.drawable.ic_check, getString(R.string.done)) { finish() }.show()
            }.onFailure { say(R.string.save_failed) }
        }
    }

    companion object {
        val RATIOS = listOf(1f to "1:1", 4 / 5f to "4:5", 9 / 16f to "9:16", 3 / 4f to "3:4", 2 / 3f to "2:3", 4 / 3f to "4:3", 3 / 2f to "3:2", 16 / 9f to "16:9")

        /** A soft, blurred copy of a photo, for behind the others. */
        fun soft(b: Bitmap): Bitmap {
            val k = 160f / max(b.width, b.height)
            return Draw.blurred(Bitmap.createScaledBitmap(b, max(1, (b.width * k).toInt()), max(1, (b.height * k).toInt()), true), 6)
        }
    }

    /** How each photo is turned, mirrored and coloured, kept apart from the screen so that it can be used away from it. */
    private class How(val turns: IntArray, val flips: BooleanArray, val look: Look) {
        /** [b] as photo [i] is shown. [own] says whether [b] may be recycled. */
        fun make(b: Bitmap, i: Int, own: Boolean): Bitmap {
            var out = b
            if (turns[i] != 0 || flips[i]) {
                val m = Matrix().apply { postRotate(90f * turns[i]); if (flips[i]) postScale(-1f, 1f) }
                out = Bitmap.createBitmap(b, 0, 0, b.width, b.height, m, true)
                if (own && out !== b) b.recycle()
            }
            if (!look.isPlain) {
                // Colours are painted into the picture itself, never into the one kept as it was read.
                if (out === b) { out = b.copy(Bitmap.Config.ARGB_8888, true); if (own) b.recycle() }
                else if (!out.isMutable) { val c = out.copy(Bitmap.Config.ARGB_8888, true); out.recycle(); out = c }
                Pictures.paint(out, look)
            }
            return out
        }
        fun same(o: How) = turns.contentEquals(o.turns) && flips.contentEquals(o.flips) && look == o.look
    }

    @SuppressLint("ViewConstructor")
    private class LayoutIcon(c: Context, val boxes: List<Box>, val on: Boolean, f: () -> Unit) : View(c) {
        private val p = Paint(1)
        init { touch(if (on) c.getColor(R.color.accent_soft) else 0); setOnClickListener { f() }; contentDescription = c.getString(R.string.layout); isSelected = on }
        override fun onDraw(c: Canvas) {
            p.color = context.getColor(if (on) R.color.accent else R.color.faint)
            val m = dp(10); val s = width - 2 * m; val g = dp(1)
            for (b in boxes) c.drawRect(m + b.l * s + g, m + b.t * s + g, m + b.r * s - g, m + b.b * s - g, p)
        }
    }

    /** Shows the sheet; a photo is moved and enlarged with the fingers, swapped with another by holding it, and changed by tapping it. */
    private class SheetView(val a: CollageActivity) : View(a) {
        var layout = 0
        var ratio = 1f
        var gap = .012f
        var margin = .012f
        var round = 0f
        var shadow = false
        var backdrop = Backdrop()
        var look = Look()
        /** The place that was tapped, whose photo can be changed; -1 for none. */
        var chosen = -1
        /** The photos as read, and as shown: turned, mirrored and coloured. */
        private var raw: MutableList<Bitmap> = ArrayList()
        private var pictures: List<Bitmap> = emptyList()
        private var softBack: Bitmap? = null
        /** For each photo, how far turned and whether mirrored. */
        private var turns = IntArray(0); private var flips = BooleanArray(0)
        /** For each place: which photo, whether all of it shows, how far enlarged, and how far moved as a part of the space there is. */
        private var order = IntArray(0); private var whole = BooleanArray(0); private var zoom = FloatArray(0); private var panX = FloatArray(0); private var panY = FloatArray(0)
        private var held = -1; private var swap = -1; private var over = -1

        val ready get() = raw.isNotEmpty() && pictures.size == raw.size

        fun show(l: List<Bitmap>) {
            raw = l.toMutableList(); order = IntArray(l.size) { it }; turns = IntArray(l.size); flips = BooleanArray(l.size); whole = BooleanArray(l.size)
            home(); paintAll()
        }
        fun home() { zoom = FloatArray(raw.size) { 1f }; panX = FloatArray(raw.size); panY = FloatArray(raw.size); invalidate() }
        fun firstRaw() = raw.firstOrNull()
        fun photoAt(place: Int) = order.getOrElse(place) { place }
        fun fits(place: Int) = whole.getOrElse(place) { false }
        fun how() = How(turns.copyOf(), flips.copyOf(), look)

        /** Shows every photo again, after turning, mirroring, replacing or a new filter. */
        fun paintAll() {
            val l = raw.toList(); val h = how()
            a.later({ l.mapIndexed { i, b -> h.make(b, i, false) } }) { r ->
                r.onSuccess { done ->
                    if (!h.same(how()) || l != raw) return@onSuccess
                    pictures = done
                    softBack = soft(done[photoAt(0)])
                    invalidate()
                }
            }
        }

        private fun still(place: Int) { zoom[place] = 1f; panX[place] = 0f; panY[place] = 0f }
        fun turn(place: Int) { val i = photoAt(place); turns[i] = (turns[i] + 1) % 4; still(place); paintAll() }
        fun mirror(place: Int) { val i = photoAt(place); flips[i] = !flips[i]; paintAll() }
        fun toggleFit(place: Int) { whole[place] = !whole[place]; still(place); invalidate() }
        fun reset(place: Int) { val i = photoAt(place); turns[i] = 0; flips[i] = false; whole[place] = false; still(place); paintAll() }
        fun replace(place: Int, b: Bitmap) { val i = photoAt(place); raw[i] = b; turns[i] = 0; flips[i] = false; still(place); paintAll() }

        private fun area(): RectF { val m = dp(12).toFloat(); val k = min((width - 2 * m) / ratio, height - 2 * m); return RectF((width - k * ratio) / 2, (height - k) / 2, (width + k * ratio) / 2, (height + k) / 2) }
        private fun cell(b: Box, w: Float, h: Float): RectF {
            val g = gap * max(w, h); val m = margin * max(w, h)
            // The gap is the same between all photos; the border runs around them all.
            val iw = w - 2 * m + g; val ih = h - 2 * m + g
            return RectF(m - g / 2 + b.l * iw + g / 2, m - g / 2 + b.t * ih + g / 2, m - g / 2 + b.r * iw - g / 2, m - g / 2 + b.b * ih - g / 2)
        }
        private val boxes get() = Layouts.all[raw.size]!!.let { it[layout.coerceIn(it.indices)] }

        fun paint(c: Canvas, w: Float, h: Float, l: List<Bitmap>, soft: Bitmap?, screen: Boolean) {
            val b = backdrop
            when {
                b.blurred && soft != null -> {
                    val k = max(w / soft.width, h / soft.height)
                    c.drawColor(0xFF000000.toInt())
                    c.drawBitmap(soft, Matrix().apply { setScale(k, k); postTranslate((w - soft.width * k) / 2, (h - soft.height * k) / 2) }, Pictures.smooth)
                }
                b.gradient >= 0 -> {
                    val (from, to) = Backdrop.GRADIENTS[b.gradient.coerceIn(Backdrop.GRADIENTS.indices)]
                    c.drawRect(0f, 0f, w, h, Paint().apply { shader = LinearGradient(0f, 0f, w, h, from, to, Shader.TileMode.CLAMP) })
                }
                else -> c.drawColor(b.color)
            }
            val q = round * max(w, h)
            if (shadow) {
                // Hardware drawing shows this shadow since Android 9; the saved collage always has it.
                val s = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF000000.toInt(); setShadowLayer(max(w, h) * .012f, 0f, max(w, h) * .004f, 0x66000000) }
                boxes.forEachIndexed { i, box -> if (!whole[i]) c.drawRoundRect(cell(box, w, h), q, q, s) }
            }
            boxes.forEachIndexed { i, box ->
                val r = cell(box, w, h)
                val p = l[order[i]]
                val k = (if (whole[i]) min(r.width() / p.width, r.height() / p.height) else max(r.width() / p.width, r.height() / p.height)) * zoom[i]
                val sx = max(0f, (p.width * k - r.width()) / 2); val sy = max(0f, (p.height * k - r.height()) / 2)
                c.save()
                c.clipPath(Path().apply { addRoundRect(r, q, q, Path.Direction.CW) })
                c.drawBitmap(p, Matrix().apply { setScale(k, k); postTranslate(r.centerX() - p.width * k / 2 + panX[i] * sx, r.centerY() - p.height * k / 2 + panY[i] * sy) }, Pictures.smooth)
                if (screen && (i == swap || i == over)) c.drawColor(if (i == swap) 0x66FFFFFF else 0x6635D07F)
                c.restore()
                if (screen && i == chosen) c.drawRoundRect(r, q, q, Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = dp(3).toFloat(); color = a.getColor(R.color.accent) })
            }
        }

        override fun onDraw(c: Canvas) {
            if (!ready) return
            val r = area()
            c.save(); c.clipRect(r); c.translate(r.left, r.top)
            paint(c, r.width(), r.height(), pictures, softBack, true)
            c.restore()
        }

        private fun at(x: Float, y: Float): Int { val r = area(); return boxes.indexOfFirst { cell(it, r.width(), r.height()).contains(x - r.left, y - r.top) } }

        private val pinch = ScaleGestureDetector(a, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
            override fun onScale(d: ScaleGestureDetector): Boolean { if (held >= 0) { zoom[held] = (zoom[held] * d.scaleFactor).coerceIn(if (whole[held]) .3f else 1f, 5f); invalidate() }; return true }
        })
        private val moves = GestureDetector(a, object : GestureDetector.SimpleOnGestureListener() {
            override fun onDown(e: MotionEvent): Boolean { held = at(e.x, e.y); return true }
            override fun onSingleTapUp(e: MotionEvent): Boolean {
                val i = at(e.x, e.y)
                chosen = if (i == chosen) -1 else i
                invalidate(); a.fill()
                return true
            }
            override fun onScroll(s: MotionEvent?, e: MotionEvent, dx: Float, dy: Float): Boolean {
                if (held < 0 || swap >= 0 || !ready) return true
                val r = area(); val b = cell(boxes[held], r.width(), r.height()); val p = pictures[order[held]]
                val k = (if (whole[held]) min(b.width() / p.width, b.height() / p.height) else max(b.width() / p.width, b.height() / p.height)) * zoom[held]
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
            if (!ready) return false
            pinch.onTouchEvent(e); moves.onTouchEvent(e)
            if (swap >= 0) {
                over = at(e.x, e.y).takeIf { it != swap } ?: -1
                if (e.actionMasked == MotionEvent.ACTION_UP) {
                    if (over >= 0) {
                        val o = order[swap]; order[swap] = order[over]; order[over] = o
                        val w = whole[swap]; whole[swap] = whole[over]; whole[over] = w
                        still(swap); still(over)
                        if (swap == 0 || over == 0) softBack = soft(pictures[order[0]])
                    }
                    swap = -1; over = -1
                } else if (e.actionMasked == MotionEvent.ACTION_CANCEL) { swap = -1; over = -1 }
                invalidate()
            }
            return true
        }
    }
}
