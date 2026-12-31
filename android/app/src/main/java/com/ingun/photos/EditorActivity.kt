package com.ingun.photos

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.GridLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.roundToInt

/** Edits a photo. Every step can be undone until it is saved, and the original stays unless the person replaces it. */
class EditorActivity : Screen() {
    private enum class Tool(val icon: Int, val label: Int) {
        CROP(R.drawable.ic_crop, R.string.crop), ADJUST(R.drawable.ic_tune, R.string.adjust), FILTER(R.drawable.ic_filter, R.string.filters),
        DRAW(R.drawable.ic_draw, R.string.draw), TEXT(R.drawable.ic_text, R.string.text), STICKER(R.drawable.ic_sticker, R.string.stickers),
        HIDE(R.drawable.ic_mosaic, R.string.hide), HEAL(R.drawable.ic_heal, R.string.heal), BORDER(R.drawable.ic_border, R.string.border),
    }

    private lateinit var uri: Uri
    private var name = "photo"
    private var source: Bitmap? = null
    private var steps = ArrayList<Edits>().apply { add(Edits()) }
    private var step = 0
    private var saved = 0
    private var edits = Edits()
    private var tool: Tool? = null
    private var nextId = 1

    private lateinit var view: EditView
    private lateinit var panel: LinearLayout
    private lateinit var tools: LinearLayout
    private lateinit var top: LinearLayout
    private lateinit var undo: ImageView
    private lateinit var redo: ImageView

    override val restyles get() = false

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val from = intent.data ?: @Suppress("DEPRECATION") intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM) ?: return finish()
        uri = from
        view = EditView(this)
        top = line(
            icon(R.drawable.ic_close, R.string.close) { @Suppress("DEPRECATION") onBackPressed() },
            View(this).apply { layoutParams = row(0, 1, 1f) },
            icon(R.drawable.ic_undo, R.string.undo) { go(step - 1) }.also { undo = it },
            icon(R.drawable.ic_redo, R.string.redo) { go(step + 1) }.also { redo = it },
            icon(R.drawable.ic_compare, R.string.compare) { say(R.string.compare_hint) }.also { hold(it) },
            button(getString(R.string.save)) { save() }.apply { layoutParams = row(WRAP_CONTENT, dp(40)).apply { setMargins(dp(8), 0, dp(12), 0) } },
        ).apply { minimumHeight = dp(56) }
        panel = column()
        tools = line()
        val bar = strip().apply { removeAllViews(); addView(tools.apply { setPadding(dp(6), dp(4), dp(6), dp(6)) }); setBackgroundColor(getColor(R.color.bar)) }
        setContentView(column(top, view.apply { layoutParams = row(MATCH_PARENT, 0, 1f) }, panel.apply { setBackgroundColor(getColor(R.color.bar)) }, bar).apply {
            insets { setPadding(it.left, it.top, it.right, 0); bar.setPadding(0, 0, 0, it.bottom) }
        })
        view.onMark = { commit(edits.copy(marks = edits.marks + it)) }
        view.onLabel = { commit(edits.copy(marks = view.edits.marks)) }
        view.onHeal = { x, y -> heal(x, y) }
        view.onBox = { b -> edits.geometry.copy(box = b).let { view.geometry = it; pending = it } }
        view.hand.onChoose = { if (tool == Tool.TEXT || tool == Tool.STICKER) open(tool!!) }
        view.hand.onEdit = { if (it.words.picture.isEmpty()) write(it) }
        view.hand.onDelete = { l -> view.hand.chosen = -1; commit(edits.copy(marks = edits.marks.filter { it !== l && !(it is Label && it.id == l.id) })); tool?.let(::open) }
        showTools(); buttons()
        load()
    }

    private fun load() {
        val busy = Busy(this, getString(R.string.loading))
        runCatching { contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) name = it.getString(0) ?: name } }
        val m = resources.displayMetrics
        later({ Pictures.load(this, uri, (m.widthPixels * m.heightPixels).coerceIn(900_000, 2_600_000)) }) { r ->
            busy.dismiss()
            source = r.getOrElse { say(R.string.cannot_open); return@later finish() }
            render()
        }
    }

    // Steps

    private fun commit(e: Edits) {
        if (e == steps[step]) { edits = e; view.edits = e; view.invalidate(); return }
        while (steps.size > step + 1) steps.removeAt(steps.lastIndex)
        steps.add(e); step++
        if (saved > step) saved = -1
        edits = e
        render(); buttons()
    }

    private fun go(to: Int) {
        if (to !in steps.indices) return
        step = to
        edits = steps[to]
        pending = null
        if (tool == Tool.CROP) enterCrop() else render()
        buttons()
        tool?.let(::open)
    }

    private fun buttons() {
        undo.alpha = if (step > 0) 1f else .35f
        redo.alpha = if (step < steps.lastIndex) 1f else .35f
    }

    // Rendering: only what a change touches is done again.

    private val painter = Executors.newSingleThreadExecutor()
    private var turn = 0
    private var healedFor: Any? = null; private var healed: Bitmap? = null
    private var turnedFor: Any? = null; private var turned: Bitmap? = null

    private fun render(e: Edits = edits) {
        val src = source ?: return
        val id = ++turn
        view.edits = e
        view.invalidate()
        painter.execute {
            if (id != turn) return@execute
            if (healedFor != e.heals) { healed = Draw.healed(src, e.heals); healedFor = e.heals }
            val key = e.heals to e.geometry
            if (turnedFor != key) { turned = Draw.turned(healed!!, e.geometry); turnedFor = key }
            val plain = turned!!
            val out = if (e.look.isPlain) plain else plain.copy(Bitmap.Config.ARGB_8888, true).also { Pictures.paint(it, e.look) }
            val hides = e.border.kind == 2 || tool == Tool.HIDE || e.marks.any { it is Stroke && it.brush.ordinal > Brush.ERASER.ordinal }
            val hidden = if (hides) Draw.Hidden(out) else null
            main.post { if (id == turn && !isDestroyed) { view.photo = out; view.before = plain; view.hidden = hidden; view.invalidate() } }
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun hold(v: View) = v.setOnTouchListener { _, e ->
        if (e.actionMasked == MotionEvent.ACTION_DOWN) view.comparing = true
        if (e.actionMasked == MotionEvent.ACTION_UP || e.actionMasked == MotionEvent.ACTION_CANCEL) view.comparing = false
        false
    }

    // Tools

    private fun showTools() {
        tools.removeAllViews()
        for (t in Tool.values()) tools.addView(tool(t.icon, getString(t.label), t == tool) { if (tool == t) close() else { leave(); tool = t; open(t); showTools() } })
    }

    private fun leave() {
        pending?.let { g -> pending = null; source?.let { commit(edits.with(g, it.width, it.height)) } }
        if (tool == Tool.CROP) { view.mode = EditView.Mode.LOOK; render() }
    }

    private fun close() { leave(); tool = null; view.mode = EditView.Mode.LOOK; panel.removeAllViews(); showTools() }

    private fun open(t: Tool) {
        panel.removeAllViews()
        when (t) {
            Tool.CROP -> { if (view.mode != EditView.Mode.CROP) enterCrop(); crop() }
            Tool.ADJUST -> { view.mode = EditView.Mode.LOOK; adjust() }
            Tool.FILTER -> { view.mode = EditView.Mode.LOOK; filters() }
            Tool.DRAW -> draw()
            Tool.TEXT, Tool.STICKER -> { if (view.mode != EditView.Mode.LABEL) view.mode = EditView.Mode.LABEL; if (view.hand.now() != null) labelPanel() else if (t == Tool.TEXT) textStart() else stickers() }
            Tool.HIDE -> hide()
            Tool.HEAL -> heals()
            Tool.BORDER -> { view.mode = EditView.Mode.LOOK; border() }
        }
    }

    private fun hint(id: Int) = text(getString(id), 13f, color = getColor(R.color.faint)).apply { gravity = Gravity.CENTER; setPadding(dp(16), dp(10), dp(16), dp(6)) }
    private fun chips(vararg v: View) = panel.addView(strip(*v).apply { setPadding(0, dp(6), 0, dp(6)) })

    // Crop

    private var pending: Geometry? = null

    private fun enterCrop() {
        val src = source ?: return
        view.geometry = edits.geometry
        val e = edits
        painter.execute {
            val h = Draw.healed(src, e.heals)
            val b = if (e.look.isPlain) h else h.copy(Bitmap.Config.ARGB_8888, true).also { Pictures.paint(it, e.look) }
            main.post { if (!isDestroyed && tool == Tool.CROP) { view.whole = b; view.mode = EditView.Mode.CROP } }
        }
    }

    private fun crop() {
        val src = source ?: return
        fun now() = pending ?: edits.geometry
        fun set(g: Geometry, done: Boolean) {
            pending = if (done) null else g
            view.geometry = g
            view.invalidate()
            if (done) commit(edits.with(g, src.width, src.height))
        }
        val ratios = listOf(0f to getString(R.string.free), -1f to getString(R.string.original), 1f to "1:1", 4 / 5f to "4:5", 3 / 4f to "3:4", 4 / 3f to "4:3", 2 / 3f to "2:3", 3 / 2f to "3:2", 9 / 16f to "9:16", 16 / 9f to "16:9", 21 / 9f to "21:9")
        val line = line()
        fun fill() {
            line.removeAllViews()
            for ((r, n) in ratios) {
                val real = if (r < 0) now().frame(src.width, src.height).let { it.first.toFloat() / it.second } else r
                line.addView(chip(n, view.ratio == real && (r >= 0 || true) && (r != 0f || view.ratio == 0f)) {
                    view.ratio = real
                    if (real > 0) { val (w, h) = now().frame(src.width, src.height); set(now().copy(box = Geometry.boxOf(real, w, h)), true) }
                    fill()
                })
            }
        }
        fill()
        val turnBar = slider(getString(R.string.straighten), -45, 45, now().angle.roundToInt(), unit = "°", end = { set(now(), true) }) { set(now().copy(angle = it.toFloat()), false) }
        val sideways = slider(getString(R.string.lean_x), -100, 100, (now().leanX * 100).roundToInt(), end = { set(now(), true) }) { set(now().copy(leanX = it / 100f), false) }
        val back = slider(getString(R.string.lean_y), -100, 100, (now().leanY * 100).roundToInt(), end = { set(now(), true) }) { set(now().copy(leanY = it / 100f), false) }
        panel.addView(this.line(
            icon(R.drawable.ic_rotate, R.string.rotate) { set(now().turned(), true); if (view.ratio > 0) view.ratio = 1 / view.ratio; fill() },
            icon(R.drawable.ic_flip, R.string.flip) { set(now().flipped(), true) },
            strip().apply { removeAllViews(); addView(line); layoutParams = row(0, WRAP_CONTENT, 1f) },
            icon(R.drawable.ic_reset, R.string.reset) { view.ratio = 0f; set(Geometry(), true); open(Tool.CROP) },
        ).apply { setPadding(dp(6), dp(4), dp(6), 0) })
        panel.addView(turnBar)
        panel.addView(line(sideways.apply { layoutParams = row(0, WRAP_CONTENT, 1f) }, back.apply { layoutParams = row(0, WRAP_CONTENT, 1f) }))
    }

    // Colour

    private var knob = 0
    private var channel = 0
    private var band = 0

    private class Knob(val label: Int, val icon: Int, val from: Int, val get: (Tone) -> Float, val set: (Tone, Float) -> Tone)

    private val knobs = listOf(
        Knob(R.string.exposure, R.drawable.ic_exposure, -100, { it.exposure }) { t, v -> t.copy(exposure = v) },
        Knob(R.string.brightness, R.drawable.ic_sun, -100, { it.brightness }) { t, v -> t.copy(brightness = v) },
        Knob(R.string.contrast, R.drawable.ic_contrast, -100, { it.contrast }) { t, v -> t.copy(contrast = v) },
        Knob(R.string.highlights, R.drawable.ic_highlights, -100, { it.highlights }) { t, v -> t.copy(highlights = v) },
        Knob(R.string.shadows, R.drawable.ic_shadows, -100, { it.shadows }) { t, v -> t.copy(shadows = v) },
        Knob(R.string.whites, R.drawable.ic_white, -100, { it.whites }) { t, v -> t.copy(whites = v) },
        Knob(R.string.blacks, R.drawable.ic_black, -100, { it.blacks }) { t, v -> t.copy(blacks = v) },
        Knob(R.string.saturation, R.drawable.ic_drop, -100, { it.saturation }) { t, v -> t.copy(saturation = v) },
        Knob(R.string.vibrance, R.drawable.ic_vibrance, -100, { it.vibrance }) { t, v -> t.copy(vibrance = v) },
        Knob(R.string.warmth, R.drawable.ic_warmth, -100, { it.warmth }) { t, v -> t.copy(warmth = v) },
        Knob(R.string.tint, R.drawable.ic_palette, -100, { it.tint }) { t, v -> t.copy(tint = v) },
        Knob(R.string.clarity, R.drawable.ic_clarity, -100, { it.clarity }) { t, v -> t.copy(clarity = v) },
        Knob(R.string.sharpness, R.drawable.ic_sharp, 0, { it.sharpness }) { t, v -> t.copy(sharpness = v) },
        Knob(R.string.fade, R.drawable.ic_fade, 0, { it.fade }) { t, v -> t.copy(fade = v) },
        Knob(R.string.vignette, R.drawable.ic_vignette, -100, { it.vignette }) { t, v -> t.copy(vignette = v) },
        Knob(R.string.grain, R.drawable.ic_grain, 0, { it.grain }) { t, v -> t.copy(grain = v) },
    )

    /** Shows a tone while a slider moves; [done] makes it a step to undo. */
    private fun tone(t: Tone, done: Boolean) {
        val e = edits.copy(look = edits.look.copy(tone = t))
        edits = e
        if (done) commit(e) else render(e)
    }

    private fun adjust() {
        val holder = FrameLayout(this)
        val row = line()
        val scroll = HorizontalScrollView(this).apply { isHorizontalScrollBarEnabled = false; addView(row.apply { setPadding(dp(6), dp(2), dp(6), dp(2)) }) }
        fun fill() {
            holder.removeAllViews()
            row.removeAllViews()
            row.addView(tool(R.drawable.ic_auto, getString(R.string.auto)) { auto() })
            fun add(i: Int, icon: Int, label: Int, changed: Boolean) = row.addView(tool(icon, getString(label) + if (changed) " •" else "", i == knob) { knob = i; fill() })
            add(100, R.drawable.ic_curve, R.string.curves, edits.look.tone.curves != Tone.FLAT)
            add(101, R.drawable.ic_colors, R.string.color_mix, edits.look.tone.bands != Tone.NO_BANDS)
            knobs.forEachIndexed { i, k -> add(i, k.icon, k.label, k.get(edits.look.tone) != 0f) }
            when (knob) {
                100 -> holder.addView(curves())
                101 -> holder.addView(mix())
                else -> { val k = knobs[knob]; holder.addView(slider(getString(k.label), k.from, 100, (k.get(edits.look.tone) * 100).roundToInt(), end = { tone(edits.look.tone, true) }) { tone(k.set(edits.look.tone, it / 100f), false) }) }
            }
        }
        fill()
        panel.addView(holder)
        panel.addView(scroll)
    }

    private fun auto() {
        val b = turned ?: return
        val s = Bitmap.createScaledBitmap(b, max(1, b.width / 8), max(1, b.height / 8), true)
        val t = autoTone(IntArray(s.width * s.height).also { s.getPixels(it, 0, s.width, 0, 0, s.width, s.height) })
        // A second tap takes it off again.
        tone(if (edits.look.tone == t) Tone() else t, true)
        open(Tool.ADJUST)
    }

    private fun curves(): View {
        val c = column()
        val colors = listOf(getColor(R.color.ink), 0xFFFF4B4B.toInt(), 0xFF2FB56A.toInt(), 0xFF3B82FF.toInt())
        val names = listOf(R.string.all, R.string.red, R.string.green, R.string.blue)
        fun fill() {
            c.removeAllViews()
            c.addView(strip(*names.mapIndexed { i, n -> chip(getString(n), i == channel) { channel = i; fill() } }.toTypedArray(), icon(R.drawable.ic_reset, R.string.reset, size = 40) { tone(edits.look.tone.copy(curves = Tone.FLAT), true); fill() }))
            c.addView(CurveView(this, edits.look.tone.curves[channel], colors[channel]) { p, done -> tone(edits.look.tone.copy(curves = edits.look.tone.curves.toMutableList().also { it[channel] = p }), done) }, row(MATCH_PARENT, dp(170)).apply { setMargins(dp(16), 0, dp(16), 0) })
        }
        fill()
        return c
    }

    private fun mix(): View {
        val c = column()
        val dots = listOf(0xFFF04040, 0xFFF08A30, 0xFFE8D030, 0xFF40B850, 0xFF30B8C0, 0xFF3A70F0, 0xFF8A50E0, 0xFFE048B0).map { it.toInt() }
        val names = listOf(R.string.red, R.string.orange, R.string.yellow, R.string.green, R.string.cyan, R.string.blue, R.string.purple, R.string.pink)
        fun fill() {
            c.removeAllViews()
            c.addView(strip(*dots.mapIndexed { i, d ->
                View(this).apply { background = shape(d, 99f, getColor(if (i == band) R.color.ink else R.color.line), dp(if (i == band) 3 else 1)); contentDescription = getString(names[i]); setOnClickListener { band = i; fill() }; layoutParams = row(dp(32), dp(32)).apply { setMargins(dp(5), dp(4), dp(5), dp(4)) } }
            }.toTypedArray()))
            fun now() = edits.look.tone.bands[band]
            fun set(v: Triple<Float, Float, Float>) = tone(edits.look.tone.copy(bands = edits.look.tone.bands.toMutableList().also { it[band] = v }), false)
            val end = { tone(edits.look.tone, true) }
            c.addView(slider(getString(R.string.hue), -100, 100, (now().first * 100).roundToInt(), end = end) { set(now().copy(first = it / 100f)) })
            c.addView(slider(getString(R.string.saturation), -100, 100, (now().second * 100).roundToInt(), end = end) { set(now().copy(second = it / 100f)) })
            c.addView(slider(getString(R.string.lightness), -100, 100, (now().third * 100).roundToInt(), end = end) { set(now().copy(third = it / 100f)) })
        }
        fill()
        return c
    }

    private fun filters() {
        val b = turned ?: return
        val holder = FrameLayout(this)
        fun strength() {
            holder.removeAllViews()
            if (edits.look.filter.isNotEmpty()) holder.addView(slider(getString(R.string.strength), 0, 100, (edits.look.strength * 100).roundToInt(), 100, end = { commit(edits) }) { edits = edits.copy(look = edits.look.copy(strength = it / 100f)); render() })
            else holder.addView(hint(R.string.filter_hint))
        }
        panel.addView(holder)
        panel.addView(filterStrip(this, b, { edits.look.filter }) { f -> commit(edits.copy(look = edits.look.copy(filter = f, strength = 1f))); strength() })
        strength()
    }

    // Drawing

    private var drawWidth = 20

    private fun draw() {
        val row = line()
        fun fill() {
            view.color = drawColor; view.size = drawWidth / 1000f
            row.removeAllViews()
            for ((b, i, n) in listOf(Triple(Brush.PEN, R.drawable.ic_draw, R.string.pen), Triple(Brush.MARKER, R.drawable.ic_marker, R.string.marker), Triple(Brush.NEON, R.drawable.ic_neon, R.string.neon), Triple(Brush.ERASER, R.drawable.ic_eraser, R.string.eraser)))
                row.addView(tool(i, getString(n), view.mode == EditView.Mode.DRAW && view.brush == b) { view.mode = EditView.Mode.DRAW; view.brush = b; fill() })
            for ((f, i, n) in listOf(Triple(Figure.ARROW, R.drawable.ic_arrow, R.string.arrow), Triple(Figure.LINE, R.drawable.ic_line, R.string.line), Triple(Figure.BOX, R.drawable.ic_square, R.string.rectangle), Triple(Figure.OVAL, R.drawable.ic_circle, R.string.oval)))
                row.addView(tool(i, getString(n), view.mode == EditView.Mode.FIGURE && view.figure == f) { if (view.mode == EditView.Mode.FIGURE && view.figure == f) view.filled = !view.filled else view.filled = false; view.mode = EditView.Mode.FIGURE; view.figure = f; fill() })
        }
        if (view.mode != EditView.Mode.DRAW && view.mode != EditView.Mode.FIGURE || view.brush.ordinal > Brush.ERASER.ordinal) { view.mode = EditView.Mode.DRAW; view.brush = Brush.PEN }
        val swatches = FrameLayout(this)
        fun colors() { swatches.removeAllViews(); swatches.addView(colors(drawColor, false) { drawColor = it; view.color = it; colors() }) }
        fill(); colors()
        panel.addView(slider(getString(R.string.thickness), 2, 120, drawWidth, 20) { drawWidth = it; view.size = it / 1000f })
        panel.addView(swatches)
        panel.addView(strip().apply { removeAllViews(); addView(row.apply { setPadding(dp(6), 0, dp(6), 0) }) })
    }

    private var drawColor = 0xFFFF3B4E.toInt()

    private fun hide() {
        view.mode = EditView.Mode.DRAW
        if (view.brush != Brush.BLUR) view.brush = Brush.MOSAIC
        view.size = .1f
        render()
        panel.addView(hint(R.string.hide_hint))
        panel.addView(slider(getString(R.string.thickness), 20, 300, 100, 100) { view.size = it / 1000f })
        chips(chip(getString(R.string.mosaic), view.brush == Brush.MOSAIC) { view.brush = Brush.MOSAIC; panel.removeAllViews(); hide() }, chip(getString(R.string.blur), view.brush == Brush.BLUR) { view.brush = Brush.BLUR; panel.removeAllViews(); hide() })
    }

    private var healSize = 40

    private fun heals() {
        view.mode = EditView.Mode.HEAL
        view.size = healSize / 1000f
        panel.addView(hint(R.string.heal_hint))
        panel.addView(slider(getString(R.string.size), 8, 150, healSize, 40) { healSize = it; view.size = it / 1000f })
    }

    private fun heal(x: Float, y: Float) {
        val src = source ?: return
        val g = edits.geometry
        val (w, h) = g.size(src.width, src.height)
        val back = g.matrix(src.width, src.height).inverse()
        val (sx, sy) = back.map(x * w, y * h)
        val edge = back.map(x * w + healSize / 1000f * minOf(w, h), y * h)
        val r = Draw.far(sx, sy, edge.first, edge.second)
        commit(edits.copy(heals = edits.heals + Heal(sx / src.width, sy / src.height, r / minOf(src.width, src.height))))
    }

    // Text and stickers

    private fun put(w: Words) {
        val id = nextId + (edits.marks.filterIsInstance<Label>().maxOfOrNull { it.id } ?: 0)
        view.mode = EditView.Mode.LABEL
        commit(edits.copy(marks = edits.marks + Label(id, w)))
        view.hand.chosen = id
        view.invalidate()
        tool?.let(::open)
    }

    private fun words(w: Words, done: Boolean = true) {
        val l = view.hand.now() ?: return
        val e = edits.copy(marks = edits.marks.map { if (it is Label && it.id == l.id) it.copy(words = w) else it })
        if (done) commit(e) else { edits = e; view.edits = e; view.invalidate() }
    }

    private fun write(l: Label?) = prompt(getString(R.string.text), l?.words?.text ?: "", true) { s ->
        if (s.isNotBlank()) { if (l == null) put(Words(s.trim(), shadow = true, font = 1)) else words((view.hand.now() ?: l).words.copy(text = s.trim())) }
    }

    private fun textStart() {
        panel.addView(hint(R.string.text_hint))
        panel.addView(button(getString(R.string.add_text)) { write(null) }, row(WRAP_CONTENT, WRAP_CONTENT).apply { gravity = Gravity.CENTER_HORIZONTAL; setMargins(0, dp(4), 0, dp(12)) })
    }

    private fun stickers() = panel.addView(stickerPanel(this) { w -> later({ Draw.prepare(this, w.picture) }) { put(w) } })

    private fun labelPanel() = panel.addView(wordsPanel(this, { view.hand.now()?.words }, { w, done -> words(w, done) }, { view.hand.now()?.let(::write) }) { view.hand.chosen = -1; view.invalidate(); tool?.let(::open) })

    // Border

    private fun border() {
        fun set(b: Border, done: Boolean = true) { val e = edits.copy(border = b); edits = e; if (done) commit(e) else { view.edits = e; view.invalidate() } }
        fun again() { panel.removeAllViews(); border() }
        val b = edits.border
        chips(*listOf(R.string.none, R.string.color, R.string.blurred).mapIndexed { i, n -> chip(getString(n), b.kind == i) { set(edits.border.copy(kind = i)); again() } }.toTypedArray())
        if (b.kind > 0) {
            if (b.kind == 1) panel.addView(colors(b.color, false) { set(edits.border.copy(color = it)); again() })
            chips(*listOf(0f to getString(R.string.even), 1f to "1:1", 4 / 5f to "4:5", 9 / 16f to "9:16", 16 / 9f to "16:9").map { (r, n) -> chip(n, b.ratio == r) { set(edits.border.copy(ratio = r)); again() } }.toTypedArray())
            panel.addView(slider(getString(R.string.thickness), 0, 40, (b.width * 100).roundToInt(), 5, end = { set(edits.border) }) { set(edits.border.copy(width = it / 100f), false) })
        }
        panel.addView(slider(getString(R.string.round_corners), 0, 100, (b.round * 100).roundToInt(), end = { set(edits.border) }) { set(edits.border.copy(round = it / 100f), false) })
    }

    // Saving

    private fun save() {
        val t = tool
        if (t == Tool.CROP) { leave(); close() }
        val known = Library.find(this, uri)
        val s = Sheet(this, getString(R.string.save))
        val src = source ?: return
        val info = Pictures.info(this, uri)
        val room = Pictures.room(this)
        var part = 1f
        val note = text("", 13f, color = getColor(R.color.faint))
        val formats = line()
        val sizes = line()
        fun full(): Pair<Int, Int> {
            val w = info?.w ?: src.width; val h = info?.h ?: src.height
            val k = kotlin.math.sqrt(minOf(1f, room / (w.toFloat() * h))) * part
            val (a, b) = edits.geometry.size((w * k).toInt(), (h * k).toInt())
            return edits.border.layout(a, b).let { it[0] to it[1] }
        }
        fun fill() {
            formats.removeAllViews(); sizes.removeAllViews()
            listOf("JPG", "PNG", "WebP").forEachIndexed { i, n -> formats.addView(chip(n, Prefs.format == i) { Prefs.format = i; fill() }) }
            listOf(1f, .75f, .5f, .25f).forEach { p -> sizes.addView(chip(if (p == 1f) getString(R.string.full_size) else "${(p * 100).toInt()}%", part == p) { part = p; fill() }) }
            val (w, h) = full()
            note.text = "$w × $h" + if (info != null && info.w.toLong() * info.h > room) "\n" + getString(R.string.shrunk) else ""
        }
        fill()
        s.pad(formats)
        s.body.addView(slider(getString(R.string.quality), 40, 100, Prefs.quality, 95) { Prefs.quality = it })
        s.pad(sizes); s.pad(note)
        s.pad(button(getString(R.string.save_copy)) { s.dismiss(); write(known, part, false) })
        // Only a file of the library in a format that can be written may be replaced.
        val own = known != null && known.mime in Pictures.mimes
        if (own) s.pad(button(getString(R.string.replace), false) {
            s.dismiss()
            confirm(getString(R.string.replace_title), getString(R.string.replace_text), getString(R.string.replace)) { Library.writable(this, listOf(known!!.uri)) { write(known, part, true) } }
        })
        s.show()
    }

    private fun write(known: Media?, part: Float, over: Boolean) {
        val e = edits
        val at = step
        val busy = Busy(this, getString(R.string.saving))
        val format = if (over) Pictures.mimes.indexOf(known!!.mime) else Prefs.format
        val quality = Prefs.quality
        later({
            val details = Pictures.exif(this, Pictures.original(this, uri)) ?: Pictures.exif(this, uri)
            // With too little memory left it is tried again smaller, not lost.
            var room = (Pictures.room(this) * part * part).toInt()
            info(uri)?.let { room = minOf(room.toLong(), (it.w.toLong() * it.h * part * part).toLong()).toInt() }
            var done: Bitmap? = null
            while (done == null) try { done = Draw.finish(Pictures.load(this, uri, room), e) } catch (x: OutOfMemoryError) { room /= 2; if (room < 1_000_000) throw x }
            val f = Shared.file(this, "edit-${System.nanoTime()}.${Pictures.ends[format]}")
            try {
                f.outputStream().use { Pictures.write(done, format, quality, it) }
                done.recycle()
                Pictures.copyDetails(this, details, f)
                if (over) { contentResolver.openOutputStream(known!!.uri, "wt")!!.use { o -> f.inputStream().use { it.copyTo(o) } }; known.uri }
                else Library.add(this, "${name.substringBeforeLast('.')}-${getString(R.string.edited_suffix)}.${Pictures.ends[format]}", Pictures.mimes[format], Library.folderOf(known), known?.taken?.takeIf { it > 0 } ?: System.currentTimeMillis()) { o -> f.inputStream().use { it.copyTo(o) } }
            } finally { f.delete() }
        }) { r ->
            busy.dismiss()
            r.onSuccess { out ->
                saved = at
                Library.load(App.it)
                setResult(RESULT_OK, Intent().setDataAndType(out, Pictures.mimes[format]).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
                if (over || intent.action == Intent.ACTION_EDIT) { say(R.string.saved); return@onSuccess finish() }
                val s = Sheet(this, getString(R.string.saved))
                s.item(R.drawable.ic_share, getString(R.string.share)) { Partners.share(this, listOf(out), listOf(Pictures.mimes[format])) }
                s.item(R.drawable.ic_edit, getString(R.string.keep_editing)) {}
                s.item(R.drawable.ic_check, getString(R.string.done)) { finish() }
                s.show()
            }.onFailure { say(if (it is OutOfMemoryError) R.string.no_memory else R.string.save_failed) }
        }
    }

    private fun info(u: Uri) = Pictures.info(this, u)

    @Deprecated("Kept so that every version of Android goes back the same way")
    @SuppressLint("MissingSuperCall", "GestureBackNavigation")
    override fun onBackPressed() {
        when {
            view.hand.chosen >= 0 -> { view.hand.chosen = -1; view.invalidate(); tool?.let(::open) }
            tool != null -> close()
            step == saved || step == 0 -> finish()
            else -> confirm(getString(R.string.leave_title), getString(R.string.leave_text), getString(R.string.leave)) { finish() }
        }
    }

    override fun onDestroy() { painter.shutdown(); super.onDestroy() }
}

/** The names of [FILTERS], in the same order. */
private val FILTER_NAMES = intArrayOf(
    R.string.filter_vivid, R.string.filter_bright, R.string.filter_warm, R.string.filter_cool, R.string.filter_portrait,
    R.string.filter_food, R.string.filter_nature, R.string.filter_sunset, R.string.filter_film, R.string.filter_retro,
    R.string.filter_cinema, R.string.filter_pastel, R.string.filter_matte, R.string.filter_drama, R.string.filter_night,
    R.string.filter_mono, R.string.filter_noir, R.string.filter_silver, R.string.filter_sepia,
)

/** The filters, each shown on the picture itself. */
fun filterStrip(a: Screen, picture: Bitmap, now: () -> String, pick: (String) -> Unit): View {
    val k = a.dp(64)
    val small = run {
        val s = k.toFloat() / minOf(picture.width, picture.height)
        val b = Bitmap.createBitmap(k, k, Bitmap.Config.ARGB_8888)
        Canvas(b).drawBitmap(picture, android.graphics.Matrix().apply { setScale(s, s); postTranslate((k - picture.width * s) / 2, (k - picture.height * s) / 2) }, Pictures.smooth)
        b
    }
    val row = a.line().apply { setPadding(a.dp(8), a.dp(2), a.dp(8), a.dp(4)) }
    val names = ArrayList<TextView>()
    fun mark() = names.forEach { it.setTextColor(a.getColor(if (it.tag == now()) R.color.accent else R.color.ink)); it.typeface = if (it.tag == now()) Fonts.bold else Fonts.regular }
    for (f in listOf("") + FILTERS.keys) {
        val id = if (f.isEmpty()) R.string.none else FILTER_NAMES[FILTERS.keys.indexOf(f)]
        val label = a.text(a.getString(id), 12f).apply { gravity = Gravity.CENTER; maxLines = 1; tag = f; setPadding(0, a.dp(4), 0, 0) }
        names.add(label)
        val image = ImageView(a).apply { clipToOutline = true; background = shape(a.getColor(R.color.raised), a.dp(10).toFloat()) }
        work.execute { val b = small.copy(Bitmap.Config.ARGB_8888, true); Pictures.paint(b, Look(filter = f)); main.post { image.setImageBitmap(b) } }
        row.addView(a.column(image.apply { layoutParams = row(k, k) }, label.apply { layoutParams = row(k, WRAP_CONTENT) }).apply {
            setPadding(a.dp(4), a.dp(4), a.dp(4), a.dp(4))
            contentDescription = a.getString(id)
            touch()
            setOnClickListener { pick(f); mark() }
            layoutParams = row(WRAP_CONTENT, WRAP_CONTENT)
        })
    }
    mark()
    return HorizontalScrollView(a).apply { isHorizontalScrollBarEnabled = false; addView(row) }
}

/** Emoji, and a picture of one's own. */
fun stickerPanel(a: Screen, pick: (Words) -> Unit): View {
    val all = ("😀 😂 🥰 😍 😎 🤩 🥳 😭 😡 😱 🤔 😴 🙏 👍 👏 💪 ✌️ 👋 👀 💋 ❤️ 🧡 💛 💚 💙 💜 🖤 💕 💯 ✨ ⭐ 🌟 🔥 💥 💦 🎉 🎈 🎁 🎂 🎵 🌸 🌹 🌻 🍀 🌈 ☀️ 🌙 ☁️ ⚡ ❄️ 🐱 🐶 🐰 🐻 🐼 🦋 🍜 🍰 ☕ 🍻 ✈️ 🚗 🏖️ 🏔️ 📍 📷 🎬 🏆 ✅ ❌ ❗ ❓ ➡️ ⬅️ ⬆️ ⬇️").split(' ')
    val per = (a.resources.displayMetrics.widthPixels / a.dp(48)).coerceAtLeast(6)
    val g = GridLayout(a).apply { columnCount = per }
    all.forEach { s -> g.addView(a.text(s, 26f, color = 0xFF000000.toInt()).apply { gravity = Gravity.CENTER; touch(); contentDescription = s; setOnClickListener { pick(Words(s, size = .18f)) } }, android.view.ViewGroup.LayoutParams(a.resources.displayMetrics.widthPixels / per, a.dp(46))) }
    return a.column(
        a.button(a.getString(R.string.own_picture), false) { MainActivity.pick(a, "image/*", false) { pick(Words("", size = .3f, picture = it[0].toString())) } }.apply { layoutParams = row(WRAP_CONTENT, WRAP_CONTENT).apply { gravity = Gravity.CENTER_HORIZONTAL; setMargins(0, a.dp(8), 0, a.dp(4)) } },
        android.widget.ScrollView(a).apply { addView(g); layoutParams = row(MATCH_PARENT, a.dp(150)) },
    )
}

/** Which part of [wordsPanel] was open last; the panel is made again after every change. */
private var wordsPart = "style"

/** A small picture of words in a ready-made look. */
private fun styleTile(a: Screen, style: Words, on: Boolean): ImageView {
    val w = a.dp(64); val h = a.dp(48)
    val b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    Canvas(b).apply { translate(w / 2f, h / 2f); Draw.words(this, style.copy(text = "Aa กข", size = .3f), h.toFloat()) }
    return ImageView(a).apply {
        setImageBitmap(b)
        scaleType = ImageView.ScaleType.CENTER
        clipToOutline = true
        background = shape(0xFF8A93A6.toInt(), a.dp(10).toFloat(), a.getColor(if (on) R.color.accent else R.color.line), a.dp(if (on) 3 else 1))
    }
}

/** The looks of a text: ready-made styles, colours, font, size, outline, background, light and so on. */
fun wordsPanel(a: Screen, now: () -> Words?, set: (Words, Boolean) -> Unit, write: () -> Unit, done: () -> Unit): View {
    val c = a.column()
    fun label(id: Int) = a.text(a.getString(id), 13f, color = a.getColor(R.color.faint)).apply { setPadding(a.dp(18), a.dp(4), a.dp(18), 0) }
    fun fill() {
        val w = now() ?: return
        c.removeAllViews()
        val plain = w.picture.isEmpty()
        when (if (plain) wordsPart else "opacity") {
            "style" -> c.addView(a.strip(*Words.STYLES.map { st ->
                styleTile(a, st, w.styled(st) == w).apply { contentDescription = a.getString(R.string.styles); setOnClickListener { set(now()!!.styled(st), true); fill() }; layoutParams = row(a.dp(64), a.dp(48)).apply { setMargins(a.dp(4), a.dp(8), a.dp(4), a.dp(8)) } }
            }.toTypedArray()))
            "color" -> {
                c.addView(a.colors(w.color, false) { set(now()!!.copy(color = it), true); fill() })
                c.addView(label(R.string.gradient))
                c.addView(a.colors(w.color2, true) { set(now()!!.copy(color2 = it), true); fill() })
            }
            "font" -> c.addView(a.strip(*Draw.fonts.mapIndexed { i, f -> a.chip("Aa กข", i == w.font) { set(now()!!.copy(font = i), true); fill() }.apply { typeface = f } }.toTypedArray()).apply { setPadding(0, a.dp(6), 0, a.dp(6)) })
            "size" -> {
                c.addView(a.slider(a.getString(R.string.size), 3, 60, (w.size * 100).roundToInt(), 9, end = { now()?.let { set(it, true) } }) { v -> now()?.let { set(it.copy(size = v / 100f), false) } })
                c.addView(a.slider(a.getString(R.string.spacing), -10, 60, (w.spacing * 100).roundToInt(), 0, end = { now()?.let { set(it, true) } }) { v -> now()?.let { set(it.copy(spacing = v / 100f), false) } })
            }
            "outline" -> {
                c.addView(a.colors(w.outline, true) { set(now()!!.copy(outline = it), true); fill() })
                if (w.outline != 0) c.addView(a.slider(a.getString(R.string.thickness), 30, 300, (w.thick * 100).roundToInt(), 100, end = { now()?.let { set(it, true) } }) { v -> now()?.let { set(it.copy(thick = v / 100f), false) } })
            }
            "back" -> c.addView(a.colors(w.back, true) { set(now()!!.copy(back = it), true); fill() })
            "glow" -> c.addView(a.colors(w.glow, true) { set(now()!!.copy(glow = it), true); fill() })
            else -> c.addView(a.slider(a.getString(R.string.opacity), 5, 100, (w.alpha * 100).roundToInt(), 100, end = { now()?.let { set(it, true) } }) { v -> now()?.let { set(it.copy(alpha = v / 100f), false) } })
        }
        val row = a.line().apply { setPadding(a.dp(6), 0, a.dp(6), 0) }
        if (plain) {
            row.addView(a.tool(R.drawable.ic_keyboard, a.getString(R.string.edit)) { write() })
            listOf(
                Triple("style", R.drawable.ic_text, R.string.styles), Triple("color", R.drawable.ic_palette, R.string.color), Triple("font", R.drawable.ic_font, R.string.font),
                Triple("size", R.drawable.ic_resize, R.string.size), Triple("outline", R.drawable.ic_outline, R.string.outline), Triple("back", R.drawable.ic_text_box, R.string.background),
                Triple("glow", R.drawable.ic_neon, R.string.glow), Triple("opacity", R.drawable.ic_opacity, R.string.opacity),
            ).forEach { (k, icon, n) -> row.addView(a.tool(icon, a.getString(n), k == wordsPart) { wordsPart = k; fill() }) }
            row.addView(a.tool(R.drawable.ic_shadows, a.getString(R.string.shadow), w.shadow) { set(now()!!.copy(shadow = !w.shadow), true); fill() })
            row.addView(a.tool(listOf(R.drawable.ic_align_left, R.drawable.ic_align_center, R.drawable.ic_align_right)[w.align], a.getString(R.string.align)) { set(now()!!.copy(align = (w.align + 1) % 3), true); fill() })
        }
        row.addView(a.tool(R.drawable.ic_check, a.getString(R.string.done)) { done() })
        c.addView(HorizontalScrollView(a).apply { isHorizontalScrollBarEnabled = false; isFillViewport = !plain; addView(row) })
    }
    fill()
    return c
}
