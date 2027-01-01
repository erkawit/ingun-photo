package com.ingun.photos

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.RectF
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.util.Log
import android.view.Gravity
import android.view.MotionEvent
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.annotation.OptIn
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.ExperimentalApi
import androidx.media3.common.util.UnstableApi
import androidx.media3.transformer.CompositionPlayer
import java.io.File
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Cuts and joins videos and photos into a film, with music, voice, titles and changeovers. */
@OptIn(UnstableApi::class, ExperimentalApi::class)
class VideoActivity : Screen() {
    private var steps = ArrayList<Film>().apply { add(Film()) }
    private var step = 0
    private var saved = 0
    private val film get() = steps[step]
    /** The film while a finger is still changing it. */
    private var shown = Film()

    private var player: CompositionPlayer? = null
    private lateinit var stage: Stage
    private lateinit var line: TimelineView
    private lateinit var panel: LinearLayout
    private lateinit var tools: LinearLayout
    private lateinit var clock: TextView
    private lateinit var play: ImageView
    private lateinit var undo: ImageView
    private lateinit var redo: ImageView
    /** Which part of the chosen thing is being changed. */
    private var part = ""
    /** The button that writes the film, which shows how far it is while that goes on behind the editor. */
    private lateinit var exporting: TextView

    override val restyles get() = false

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        Footage.tidy(this)
        stage = Stage(this)
        line = TimelineView(this)
        clock = text("0:00", 13f).apply { gravity = Gravity.CENTER }
        play = icon(R.drawable.ic_play, R.string.play) { toggle() }
        undo = icon(R.drawable.ic_undo, R.string.undo) { go(step - 1) }
        redo = icon(R.drawable.ic_redo, R.string.redo) { go(step + 1) }
        val top = line(
            icon(R.drawable.ic_close, R.string.close) { @Suppress("DEPRECATION") onBackPressed() },
            View(this).apply { layoutParams = row(0, 1, 1f) }, undo, redo,
            button(getString(R.string.export)) { export() }.apply { exporting = this; layoutParams = row(WRAP_CONTENT, dp(40)).apply { setMargins(dp(8), 0, dp(12), 0) } },
        ).apply { minimumHeight = dp(56) }
        val middle = line(
            icon(R.drawable.ic_add, R.string.add_clips) { addClips() }, View(this).apply { layoutParams = row(0, 1, 1f) }, play, clock.apply { minWidth = dp(100) },
            View(this).apply { layoutParams = row(0, 1, 1f) }, icon(R.drawable.ic_aspect, R.string.shape) { chooseShape() },
        ).apply { setPadding(dp(6), 0, dp(6), 0) }
        panel = column()
        tools = line().apply { setPadding(dp(6), dp(2), dp(6), dp(6)) }
        val bar = strip().apply { removeAllViews(); addView(tools) }
        setContentView(column(top, stage.apply { layoutParams = row(MATCH_PARENT, 0, 1f) }, middle, line, column(panel, bar).apply { setBackgroundColor(getColor(R.color.bar)) }).apply {
            insets { setPadding(it.left, it.top, it.right, 0); bar.setPadding(0, 0, 0, it.bottom) }
        })
        line.onHold = { player?.pause() }
        line.onSeek = { t -> seek(t) }
        line.onChoose = { part = ""; stage.follow(); menu() }
        line.onChange = { f, done -> if (done) commit(f) else { shown = f; stage.invalidate(); tell() } }
        line.onJoin = { id -> line.chosen = id; part = "join"; menu() }
        @Suppress("DEPRECATION")
        val uris = intent.getParcelableArrayListExtra<Uri>("uris") ?: intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM) ?: listOfNotNull(intent.data ?: intent.getParcelableExtra(Intent.EXTRA_STREAM))
        if (uris.isEmpty()) return finish()
        add(uris, true)
        menu(); buttons()
    }

    private fun add(uris: List<Uri>, first: Boolean = false) {
        val busy = Busy(this, getString(R.string.loading))
        val id = film.nextId
        later({ uris.take(100).mapIndexed { i, u -> runCatching { Footage.clip(this, id + i, u) }.getOrNull() } }) { r ->
            busy.dismiss()
            val l = r.getOrDefault(emptyList()).filterNotNull()
            if (l.size < uris.size) say(R.string.some_unreadable)
            if (l.isEmpty()) { if (first) finish(); return@later }
            if (first) { steps = arrayListOf(Film(l)); show() } else {
                val at = if (film.clips.isEmpty()) 0 else film.clipAt(line.time).let { if (line.time - film.startOf(it) > film.clips[it].length / 2) it + 1 else it }
                commit(film.copy(clips = film.clips.take(at) + l + film.clips.drop(at)))
            }
        }
    }

    // Steps

    private fun commit(f: Film) {
        if (f == film) { show(); return }
        while (steps.size > step + 1) steps.removeAt(steps.lastIndex)
        steps.add(f); step++
        if (saved > step) saved = -1
        show()
    }

    private fun go(to: Int) { if (to in steps.indices) { step = to; show() } }
    private fun buttons() { undo.alpha = if (step > 0) 1f else .35f; redo.alpha = if (step < steps.lastIndex) 1f else .35f }

    private fun show() {
        val old = played
        shown = film
        line.film = film
        line.time = line.time
        stage.requestLayout(); stage.invalidate()
        buttons(); menu(); tell()
        // Titles are drawn over the player, so new words need no new film.
        if (old?.copy(titles = film.titles) != film) prepare()
    }

    // Playing

    private var played: Film? = null

    private fun prepare() {
        // While a film is written the phone's decoders are busy with it; the preview comes back when it is done.
        if (Export.state is Export.State.Working) return
        val was = player?.isPlaying == true
        player?.release(); player = null
        played = film
        if (film.clips.isEmpty()) return
        val (w, h) = film.size(PREVIEW)
        // The player does not draw a resting picture again when its surface changes, so the surface keeps its size and is only shown larger or smaller.
        stage.surface.holder.setFixedSize(w, h)
        val p = CompositionPlayer.Builder(this).build()
        player = p
        p.addListener(object : Player.Listener {
            override fun onIsPlayingChanged(on: Boolean) {
                play.setImageResource(if (on) R.drawable.ic_pause else R.drawable.ic_play)
                play.contentDescription = getString(if (on) R.string.pause else R.string.play)
                if (on) { window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); tick() } else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
            override fun onPlayerError(e: PlaybackException) {
                Log.e("Video", "player", e)
                if (player !== p) return
                // The film can still be written; only this phone's preview gave up.
                say(R.string.preview_failed)
            }
        })
        runCatching {
            p.setVideoSurfaceView(stage.surface)
            p.setComposition(Movie.build(film, w, h, false), line.time / 1000)
            p.prepare()
            if (was) p.play()
        }.onFailure { Log.e("Video", "prepare", it); say(R.string.preview_failed) }
    }

    private fun toggle() {
        val p = player ?: return
        if (p.isPlaying) return p.pause()
        if (stage.hand.chosen >= 0) { stage.hand.chosen = -1 }
        if (p.playbackState == Player.STATE_ENDED || line.time >= film.length - SECOND / 20) { p.seekTo(0); line.time = 0 }
        p.play()
    }

    private val ticker = object : Runnable {
        override fun run() {
            val p = player ?: return
            line.time = p.currentPosition * 1000
            tell(); stage.invalidate()
            if (p.isPlaying) stage.postOnAnimation(this)
        }
    }
    private fun tick() { stage.removeCallbacks(ticker); stage.postOnAnimation(ticker) }

    private var waiting = false
    private fun seek(t: Long) {
        tell(); stage.invalidate()
        if (waiting) return
        // A phone cannot show every place a finger passes; the last one always is shown.
        waiting = true
        stage.postDelayed({ waiting = false; player?.seekTo(line.time / 1000) }, 60)
    }

    private fun tell() { clock.text = "${timeText(line.time / 1000)} / ${timeText(shown.length / 1000)}" }

    override fun onPause() { super.onPause(); player?.pause(); stopVoice() }
    override fun onStop() { super.onStop(); player?.release(); player = null }
    override fun onStart() { super.onStart(); if (player == null && film.clips.isNotEmpty()) prepare() }
    override fun onDestroy() { Export.listener = null; line.close(); super.onDestroy() }

    /** The film with the titles over it, which can be moved by hand. */
    @SuppressLint("ViewConstructor", "ClickableViewAccessibility")
    private inner class Stage(c: Context) : FrameLayout(c) {
        val surface = SurfaceView(c)
        private val cover = object : View(c) {
            override fun onDraw(k: Canvas) {
                val r = RectF(0f, 0f, width.toFloat(), height.toFloat())
                val short = min(r.width(), r.height())
                k.clipRect(r)
                for (t in shown.layered) {
                    val held = t.id == hand.chosen
                    val p = t.pose(line.time) ?: if (held) Pose(.4f, 1f, 0f, 0f) else continue
                    k.save()
                    k.translate((t.text.x + if (held) 0f else p.side) * r.width(), (t.text.y + if (held) 0f else p.down) * r.height())
                    k.rotate(t.text.turn + if (held) 0f else p.turn)
                    if (!held) k.scale(p.scale, p.scale)
                    Draw.typed(k, t.text, short, Draw.letters(t.text, if (held) 1f else p.part), if (held) max(p.alpha, .4f) else p.alpha)
                    k.restore()
                }
                hand.draw(k, r)
            }
            override fun onTouchEvent(e: MotionEvent): Boolean {
                val used = hand.touch(e, RectF(0f, 0f, width.toFloat(), height.toFloat()))
                if (!used && e.actionMasked == MotionEvent.ACTION_DOWN) return true
                if (!used && e.actionMasked == MotionEvent.ACTION_UP) toggle()
                invalidate()
                return true
            }
        }
        val hand: LabelHand = LabelHand(cover, { shown.layered.filter { it.pose(line.time) != null || it.id == line.chosen }.map { Label(it.id, it.text) } }) { l, done ->
            val f = shown.title(l.id) { it.copy(text = l.words) }
            shown = f
            if (done) commit(f)
        }

        init {
            addView(surface, box(1, 1, Gravity.CENTER)); addView(cover, box(1, 1, Gravity.CENTER))
            hand.onChoose = { player?.pause(); line.chosen = it?.id ?: 0; part = ""; menu() }
            hand.onEdit = { if (it.words.picture.isEmpty()) write(it.id) }
            hand.onDelete = { hand.chosen = -1; commit(film.without(it.id)) }
        }

        /** The title chosen on the timeline is the one to move here. */
        fun follow() { hand.chosen = if (film.titles.any { it.id == line.chosen }) line.chosen else -1; cover.invalidate() }
        override fun invalidate() { super.invalidate(); cover.invalidate() }

        override fun onMeasure(w: Int, h: Int) {
            val (a, b) = film.size(PREVIEW)
            val mw = MeasureSpec.getSize(w) - dp(16); val mh = MeasureSpec.getSize(h) - dp(8)
            val k = min(mw / a.toFloat(), mh / b.toFloat())
            for (v in listOf<View>(surface, cover)) v.layoutParams.apply { width = max(1, (a * k).toInt()); height = max(1, (b * k).toInt()) }
            super.onMeasure(w, h)
        }
    }

    // Tools

    private fun clip() = film.clips.find { it.id == line.chosen }
    private fun title() = film.titles.find { it.id == line.chosen }
    private fun sound() = film.sounds.find { it.id == line.chosen }

    private fun menu() {
        tools.removeAllViews(); panel.removeAllViews()
        fun add(icon: Int, label: Int, on: Boolean = false, f: () -> Unit) = tools.addView(tool(icon, getString(label), on) { f() })
        fun open(name: String) { part = if (part == name) "" else name; menu() }
        val c = clip(); val t = title(); val s = sound()
        if (c != null || t != null || s != null) add(R.drawable.ic_back, R.string.back) { line.chosen = 0; part = ""; stage.follow(); menu() }
        when {
            c != null -> {
                if (part != "join") add(R.drawable.ic_split, R.string.split) { split() }
                if (!c.photo) add(R.drawable.ic_speed, R.string.speed, part == "speed") { open("speed") } else add(R.drawable.ic_time, R.string.length, part == "length") { open("length") }
                if (!c.photo && c.sound) add(R.drawable.ic_sound, R.string.volume, part == "volume") { open("volume") }
                add(R.drawable.ic_filter, R.string.filters, part == "filter") { open("filter") }
                add(R.drawable.ic_tune, R.string.adjust, part == "adjust") { open("adjust") }
                add(R.drawable.ic_crop, R.string.crop, part == "crop") { open("crop") }
                if (film.clips.last().id != c.id) add(R.drawable.ic_join, R.string.changeover, part == "join") { open("join") }
                add(R.drawable.ic_copy, R.string.duplicate) { commit(film.twice(c.id)) }
                if (!c.photo && c.sound) add(R.drawable.ic_music, R.string.take_sound) { takeSound(c) }
                add(R.drawable.ic_trim_start, R.string.cut_start) { cut(true) }
                add(R.drawable.ic_trim_end, R.string.cut_end) { cut(false) }
                if (!c.photo) add(R.drawable.ic_freeze, R.string.freeze) { freeze(c) }
                add(R.drawable.ic_delete, R.string.delete) { if (film.clips.size == 1) say(R.string.last_clip) else { commit(film.without(c.id)); line.chosen = 0 } }
                clipPanel(c)
            }
            t != null -> {
                add(R.drawable.ic_motion, R.string.motion, part == "motion") { open("motion") }
                if (t.text.picture.isEmpty()) add(R.drawable.ic_keyboard, R.string.edit) { write(t.id) }
                add(R.drawable.ic_palette, R.string.style, part == "style") { open("style") }
                if (t.text.picture.isEmpty() && film.titles.count { it.text.picture.isEmpty() } > 1) add(R.drawable.ic_text, R.string.style_for_all) {
                    commit(film.copy(titles = film.titles.map { if (it.text.picture.isEmpty()) it.copy(text = it.text.styled(t.text).copy(alpha = t.text.alpha)) else it })); say(R.string.done)
                }
                // The copy gets a row of its own on the timeline, a little lower in the picture.
                add(R.drawable.ic_copy, R.string.duplicate) { val id = film.nextId; commit(film.titleTwice(t.id).title(id) { it.copy(text = it.text.copy(y = min(.95f, t.text.y + .1f))) }); line.chosen = id; stage.follow(); menu(); say(R.string.copy_new_layer) }
                add(R.drawable.ic_delete, R.string.delete) { stage.hand.chosen = -1; commit(film.without(t.id)) }
                titlePanel(t)
            }
            s != null -> {
                add(R.drawable.ic_sound, R.string.volume, part == "volume") { open("volume") }
                add(R.drawable.ic_split, R.string.split) { splitSound(s) }
                add(R.drawable.ic_fade_in, R.string.fade_in, s.fadeIn) { commit(film.sound(s.id) { it.copy(fadeIn = !it.fadeIn) }) }
                add(R.drawable.ic_fade_out, R.string.fade_out, s.fadeOut) { commit(film.sound(s.id) { it.copy(fadeOut = !it.fadeOut) }) }
                add(R.drawable.ic_delete, R.string.delete) { commit(film.without(s.id)) }
                if (part == "volume") panel.addView(slider(getString(R.string.volume), 0, 200, (s.volume * 100).roundToInt(), 100, "%", { commit(shown) }) { v -> shown = film.sound(s.id) { it.copy(volume = v / 100f) } })
            }
            else -> {
                add(R.drawable.ic_split, R.string.split) { split() }
                add(R.drawable.ic_trim_start, R.string.cut_start) { cut(true) }
                add(R.drawable.ic_trim_end, R.string.cut_end) { cut(false) }
                add(R.drawable.ic_text, R.string.text) { write(0) }
                add(R.drawable.ic_sticker, R.string.stickers, part == "sticker") { open("sticker") }
                add(R.drawable.ic_music, R.string.music) { addMusic() }
                add(if (recorder == null) R.drawable.ic_mic else R.drawable.ic_stop, if (recorder == null) R.string.voice else R.string.stop, recorder != null) { voice() }
                add(R.drawable.ic_aspect, R.string.shape) { chooseShape() }
                add(if (film.muted) R.drawable.ic_mute else R.drawable.ic_sound, R.string.clip_sound, film.muted) { commit(film.copy(muted = !film.muted)) }
                add(R.drawable.ic_photo, R.string.save_frame) { saveFrame() }
                if (part == "sticker") panel.addView(stickerPanel(this) { w -> later({ Draw.prepare(this, w.picture) }) { addTitle(w) } })
            }
        }
    }

    private fun clipPanel(c: Clip) {
        fun live(f: (Clip) -> Clip) { shown = film.change(c.id, f) }
        val end = { commit(shown) }
        when (part) {
            "speed" -> {
                val l = listOf(.25f, .5f, .75f, 1f, 1.25f, 1.5f, 2f, 3f, 4f)
                panel.addView(strip(*l.map { v -> chip("$v×", c.speed == v) { commit(film.change(c.id) { it.copy(speed = v) }) } }.toTypedArray()).apply { setPadding(0, dp(10), 0, dp(6)) })
            }
            "length" -> panel.addView(slider(getString(R.string.length), 1, 150, (c.length * 10 / SECOND).toInt(), 30, "", end) { v -> live { it.copy(from = 0, to = v * SECOND / 10, whole = max(it.whole, v * SECOND / 10)) } })
            "volume" -> panel.addView(slider(getString(R.string.volume), 0, 200, (c.volume * 100).roundToInt(), 100, "%", end) { v -> live { it.copy(volume = v / 100f) } })
            "filter" -> {
                if (c.look.filter.isNotEmpty()) panel.addView(slider(getString(R.string.strength), 0, 100, (c.look.strength * 100).roundToInt(), 100, "", end) { v -> live { it.copy(look = it.look.copy(strength = v / 100f)) } })
                val id = c.id
                later({ if (c.photo) Pictures.load(this, Uri.parse(c.uri), 60_000) else Pictures.frame(this, Uri.parse(c.uri), c.from, 200)!! }) { r ->
                    val b: Bitmap = r.getOrNull() ?: return@later
                    if (part == "filter" && clip()?.id == id) panel.addView(filterStrip(this, b, { clip()?.look?.filter ?: "" }) { f -> commit(film.change(id) { it.copy(look = it.look.copy(filter = f, strength = 1f)) }) })
                }
                panel.addView(button(getString(R.string.for_all), false) { commit(film.copy(clips = film.clips.map { it.copy(look = c.look) })); say(R.string.done) }, row(WRAP_CONTENT, WRAP_CONTENT).apply { gravity = Gravity.CENTER_HORIZONTAL; setMargins(0, dp(6), 0, dp(4)) })
            }
            "adjust" -> {
                val box = column()
                fun knob(label: Int, get: (Tone) -> Float, set: (Tone, Float) -> Tone) = box.addView(slider(getString(label), -100, 100, (get(c.look.tone) * 100).roundToInt(), 0, "", end) { v -> live { it.copy(look = it.look.copy(tone = set(it.look.tone, v / 100f))) } })
                knob(R.string.exposure, { it.exposure }) { t, v -> t.copy(exposure = v) }
                knob(R.string.contrast, { it.contrast }) { t, v -> t.copy(contrast = v) }
                knob(R.string.highlights, { it.highlights }) { t, v -> t.copy(highlights = v) }
                knob(R.string.shadows, { it.shadows }) { t, v -> t.copy(shadows = v) }
                knob(R.string.saturation, { it.saturation }) { t, v -> t.copy(saturation = v) }
                knob(R.string.warmth, { it.warmth }) { t, v -> t.copy(warmth = v) }
                knob(R.string.tint, { it.tint }) { t, v -> t.copy(tint = v) }
                knob(R.string.fade, { it.fade }) { t, v -> t.copy(fade = max(0f, v)) }
                panel.addView(android.widget.ScrollView(this).apply { addView(box) }, row(MATCH_PARENT, dp(170)))
            }
            "crop" -> {
                panel.addView(strip(
                    icon(R.drawable.ic_rotate, R.string.rotate) { commit(film.change(c.id) { it.copy(quarters = (it.quarters + 1) % 4) }) },
                    icon(R.drawable.ic_flip, R.string.flip) { commit(film.change(c.id) { it.copy(flip = !it.flip) }) },
                    chip(getString(R.string.show_all), !c.fill) { commit(film.change(c.id) { it.copy(fill = false) }) },
                    chip(getString(R.string.fill_frame), c.fill) { commit(film.change(c.id) { it.copy(fill = true) }) },
                    icon(R.drawable.ic_reset, R.string.reset) { commit(film.change(c.id) { it.copy(quarters = 0, flip = false, fill = false, zoom = 1f, panX = 0f, panY = 0f) }) },
                ).apply { setPadding(0, dp(6), 0, 0) })
                panel.addView(slider(getString(R.string.zoom), 100, 400, (c.zoom * 100).roundToInt(), 100, "%", end) { v -> live { it.copy(zoom = v / 100f) } })
                panel.addView(line(
                    slider(getString(R.string.sideways), -100, 100, (c.panX * 100).roundToInt(), 0, "", end) { v -> live { it.copy(panX = v / 100f) } }.apply { layoutParams = row(0, WRAP_CONTENT, 1f) },
                    slider(getString(R.string.up_down), -100, 100, (c.panY * 100).roundToInt(), 0, "", end) { v -> live { it.copy(panY = v / 100f) } }.apply { layoutParams = row(0, WRAP_CONTENT, 1f) },
                ))
            }
            "join" -> {
                val names = listOf(R.string.none, R.string.join_fade, R.string.join_white, R.string.join_zoom, R.string.join_slide, R.string.join_spin, R.string.join_up, R.string.join_shrink)
                panel.addView(strip(*Join.values().mapIndexed { i, j -> chip(getString(names[i]), c.join == j) {
                    commit(film.change(c.id) { it.copy(join = j) })
                    // Shows the changeover at once.
                    if (j != Join.NONE) { val at = film.startOf(film.clips.indexOfFirst { it.id == c.id } + 1); line.time = max(0, at - SECOND); player?.seekTo(line.time / 1000); player?.play() }
                } }.toTypedArray()).apply { setPadding(0, dp(10), 0, dp(4)) })
                panel.addView(button(getString(R.string.for_all), false) { commit(film.copy(clips = film.clips.map { it.copy(join = c.join) })); say(R.string.done) }, row(WRAP_CONTENT, WRAP_CONTENT).apply { gravity = Gravity.CENTER_HORIZONTAL; setMargins(0, dp(6), 0, dp(6)) })
            }
        }
    }

    private fun titlePanel(t: Title) {
        when (part) {
            "motion" -> {
                val names = listOf(R.string.none, R.string.join_fade, R.string.motion_rise, R.string.motion_pop, R.string.join_spin, R.string.join_slide, R.string.motion_drop, R.string.join_zoom, R.string.motion_type)
                fun tryOut(coming: Boolean) {
                    val k = film.titles.find { it.id == t.id } ?: return
                    stage.hand.chosen = -1
                    line.time = if (coming) k.start else max(k.start, k.end - (if (k.outTime > 0) k.outTime else k.usual) - SECOND / 2)
                    player?.seekTo(line.time / 1000); player?.play()
                }
                fun label(id: Int) = text(getString(id), 13f, color = getColor(R.color.faint)).apply { setPadding(dp(18), dp(8), dp(18), 0) }
                // Coming in and going out, each with its kind and its seconds.
                panel.addView(label(R.string.motion_in))
                panel.addView(strip(*Entry.values().mapIndexed { i, e -> chip(getString(names[i]), t.entry == e) { commit(film.title(t.id) { it.copy(entry = e) }); tryOut(true) } }.toTypedArray()).apply { setPadding(0, dp(4), 0, 0) })
                panel.addView(slider(getString(R.string.motion_time), 1, 30, ((if (t.inTime > 0) t.inTime else t.usual) / (SECOND / 10)).toInt().coerceIn(1, 30), 4, "", { commit(shown); tryOut(true) }, { getString(R.string.seconds_short, it / 10f) }) { v -> shown = film.title(t.id) { it.copy(inTime = v * SECOND / 10) } })
                panel.addView(label(R.string.motion_out))
                panel.addView(strip(*Entry.values().filter { it != Entry.TYPE || t.leaving == Entry.TYPE }.map { e -> chip(getString(names[e.ordinal]), t.leaving == e) { commit(film.title(t.id) { it.copy(exit = e) }); tryOut(false) } }.toTypedArray()).apply { setPadding(0, dp(4), 0, 0) })
                panel.addView(slider(getString(R.string.motion_time), 1, 30, ((if (t.outTime > 0) t.outTime else t.usual) / (SECOND / 10)).toInt().coerceIn(1, 30), 4, "", { commit(shown); tryOut(false) }, { getString(R.string.seconds_short, it / 10f) }) { v -> shown = film.title(t.id) { it.copy(outTime = v * SECOND / 10) } })
            }
            // It reads what is shown, not what was last kept: a slider lets go with the value it shows.
            "style" -> panel.addView(wordsPanel(this, { (shown.titles.find { it.id == t.id } ?: title())?.text }, { w, done ->
                val f = film.title(t.id) { it.copy(text = w) }
                if (done) { val keep = part; commit(f); part = keep } else { shown = f; stage.invalidate() }
            }, { write(t.id) }) { part = ""; menu() })
        }
    }

    private fun split() {
        val f = film.split(line.time)
        if (f === film) say(R.string.split_hint) else { line.chosen = 0; commit(f) }
    }

    /** Cuts away the part of the clip at the line that comes before it, or after it. */
    private fun cut(before: Boolean) {
        val f = if (before) film.cutBefore(line.time) else film.cutAfter(line.time)
        if (f === film || f == film) return say(R.string.split_hint)
        val i = film.clipAt(line.time)
        // The line stays at the cut, which is now the start or the end of the clip.
        line.time = if (before) f.startOf(i) else max(f.startOf(i), f.startOf(i) + f.clips[i].length - SECOND / 30)
        line.chosen = 0; part = ""
        commit(f)
        player?.seekTo(line.time / 1000)
    }

    /** Holds the frame at the line for two seconds: the clip is split there and the still frame put between. */
    private fun freeze(c: Clip) {
        player?.pause()
        val i = film.clips.indexOfFirst { it.id == c.id }
        if (i < 0) return
        val into = (line.time - film.startOf(i)).coerceIn(0, c.length)
        val at = c.from + (into * c.speed.toDouble()).toLong()
        val time = line.time
        val busy = Busy(this, getString(R.string.working))
        later({
            val b = Pictures.frame(this, Uri.parse(c.uri), at, 0, true) ?: error("No frame")
            val f = File(Footage.dir(this), "freeze-${System.nanoTime()}.jpg")
            f.outputStream().use { Pictures.write(b, 0, 95, it) }
            Uri.fromFile(f).toString() to (b.width to b.height)
        }) { r ->
            busy.dismiss()
            val (uri, dims) = r.getOrElse { return@later say(R.string.failed) }
            val parts = film.split(time)
            // At the very start or end of a clip there is nothing to split: the frame goes before or after it.
            val place = if (parts !== film) i + 1 else if (into < c.length / 2) i else i + 1
            val still = Clip(parts.nextId, uri, true, 2 * SECOND, 0, 2 * SECOND, dims.first, dims.second, look = c.look, quarters = c.quarters, flip = c.flip, fill = c.fill, zoom = c.zoom, panX = c.panX, panY = c.panY)
            commit(parts.copy(clips = parts.clips.take(place) + still + parts.clips.drop(place)))
            line.chosen = still.id; part = ""; menu()
        }
    }

    private fun splitSound(s: Sound) {
        val at = line.time
        if (at < s.start + SECOND / 5 || at > s.end - SECOND / 5) return say(R.string.split_hint)
        val cut = s.from + at - s.start
        commit(film.copy(sounds = film.sounds.flatMap { if (it.id == s.id) listOf(it.copy(to = cut, fadeOut = false), it.copy(id = film.nextId, from = cut, start = at, fadeIn = false)) else listOf(it) }))
    }

    private fun write(id: Int) {
        player?.pause()
        val t = film.titles.find { it.id == id }
        prompt(getString(R.string.text), t?.text?.text ?: "", true) { s ->
            if (s.isBlank()) return@prompt
            if (t == null) addTitle(Words(s.trim(), y = .8f, font = 1, outline = 0xFF000000.toInt())) else commit(film.title(id) { it.copy(text = it.text.copy(text = s.trim())) })
        }
    }

    private fun addTitle(w: Words) {
        player?.pause()
        val id = film.nextId
        val start = min(line.time, max(0, film.length - SECOND))
        commit(film.copy(titles = film.titles + Title(id, w, start, min(film.length, start + 3 * SECOND))))
        // Inside the title, past its entry, where it can be seen and moved.
        line.time = min(start + SECOND / 2, film.length); player?.seekTo(line.time / 1000)
        line.chosen = id; part = ""; stage.follow(); menu()
    }

    private fun addClips() = MainActivity.pick(this, "*/*", true) { add(it) }

    private fun addMusic() {
        player?.pause()
        val i = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("audio/*")
        ask(i) { r, d ->
            val uri = d?.data
            if (r != RESULT_OK || uri == null) return@ask
            var name = getString(R.string.music)
            runCatching { contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) name = it.getString(0)?.substringBeforeLast('.') ?: name } }
            sound(uri, name, line.time.takeIf { it < film.length - SECOND } ?: 0)
        }
    }

    private fun sound(uri: Uri, name: String, start: Long) = later({ Footage.sound(this, film.nextId, uri, name, start) }) { r ->
        r.onSuccess { commit(film.copy(sounds = film.sounds + it)); line.chosen = it.id; menu() }.onFailure { say(R.string.no_sound) }
    }

    /** Puts the sound of a clip below it, where it can be cut on its own. */
    private fun takeSound(c: Clip) {
        if (c.speed != 1f) return say(R.string.take_sound_speed)
        val s = Sound(film.nextId, c.uri, getString(R.string.clip_sound), c.whole, film.startOf(film.clips.indexOf(c)), c.from, c.to, c.volume)
        commit(film.change(c.id) { it.copy(volume = 0f) }.let { it.copy(sounds = it.sounds + s) })
    }

    // Voice

    private var recorder: MediaRecorder? = null
    private var voiceFile: File? = null
    private var voiceStart = 0L

    private fun voice() {
        if (recorder != null) return stopVoice()
        permit(Manifest.permission.RECORD_AUDIO) { ok ->
            if (!ok) return@permit say(R.string.mic_denied)
            val f = File(Footage.dir(this), "voice-${System.nanoTime()}.m4a")
            @Suppress("DEPRECATION")
            val r = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(this) else MediaRecorder()
            runCatching {
                r.setAudioSource(MediaRecorder.AudioSource.MIC)
                r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                r.setAudioSamplingRate(48000); r.setAudioEncodingBitRate(128000)
                r.setOutputFile(f.path)
                r.prepare(); r.start()
            }.onFailure { r.release(); return@permit say(R.string.mic_failed) }
            recorder = r; voiceFile = f; voiceStart = min(line.time, max(0, film.length - SECOND))
            // The film runs along silently, so that it can be spoken to.
            player?.volume = 0f; player?.seekTo(voiceStart / 1000); player?.play()
            menu()
        }
    }

    private fun stopVoice() {
        val r = recorder ?: return
        recorder = null
        val ok = runCatching { r.stop() }.isSuccess
        r.release()
        player?.pause(); player?.volume = 1f
        val f = voiceFile
        if (ok && f != null) sound(Uri.fromFile(f), getString(R.string.voice), voiceStart) else say(R.string.mic_failed)
        menu()
    }

    private fun chooseShape() {
        val names = listOf(getString(R.string.original), "16:9", "9:16", "1:1", "4:5", "4:3", "21:9")
        choose(getString(R.string.shape), names, film.shape.ordinal) { commit(film.copy(shape = Shape.values()[it])) }
    }

    private fun saveFrame() {
        val i = film.clipAt(line.time)
        val c = film.clips.getOrNull(i) ?: return
        val at = c.from + ((line.time - film.startOf(i)) * c.speed.toDouble()).toLong()
        val busy = Busy(this, getString(R.string.saving))
        later({
            val b = if (c.photo) Pictures.load(this, Uri.parse(c.uri), 3_000_000) else Pictures.frame(this, Uri.parse(c.uri), at, 0, true)!!.copy(Bitmap.Config.ARGB_8888, true)
            Pictures.paint(b, c.look)
            Library.add(this, "frame-${System.currentTimeMillis() / 1000}.jpg", "image/jpeg", Library.OWN) { Pictures.write(b, 0, 95, it) }
        }) { busy.dismiss(); say(if (it.isSuccess) R.string.saved else R.string.failed) }
    }

    // Export

    /** The short side of the film to write, or [QUICK] to copy a video that was only cut, or 0 before it is chosen. */
    private var size = 0
    private var quality = 1
    private var smaller = false

    /** The size that a film is first offered at: not larger than its first clip, so that nothing is enlarged for nothing, and 1080p at most. */
    private fun firstSize(): Int {
        val c = film.clips.firstOrNull() ?: return 1080
        val short = if (c.w > 0 && c.h > 0) min(c.w, c.h) else 1080
        return SIZES.filter { it <= 1080 }.lastOrNull { it <= short + 8 } ?: SIZES[0]
    }

    private fun export() {
        player?.pause()
        if (film.clips.isEmpty()) return
        if (Export.state is Export.State.Working) return say(R.string.exporting)
        if (size == 0 || size == QUICK && !film.quick) size = if (film.quick) QUICK else firstSize()
        val s = Sheet(this, getString(R.string.export))
        val sizes = line(); val qualities = line(); val kinds = line()
        val note = text("", 13f, color = getColor(R.color.faint))
        fun fill() {
            for (l in listOf(sizes, qualities, kinds)) l.removeAllViews()
            if (film.quick) sizes.addView(chip(getString(R.string.quick_save), size == QUICK) { size = QUICK; fill() })
            SIZES.forEach { n -> sizes.addView(chip(when (n) { 2160 -> "4K"; 1440 -> "2K"; else -> "${n}p" }, size == n) { size = n; fill() }) }
            qualities.visibility = if (size == QUICK) View.GONE else View.VISIBLE
            kinds.visibility = qualities.visibility
            listOf(R.string.quality_low, R.string.quality_normal, R.string.quality_high).forEachIndexed { i, n -> qualities.addView(chip(getString(n), quality == i) { quality = i; fill() }) }
            kinds.addView(chip("MP4 (H.264)", !smaller) { smaller = false; fill() }); kinds.addView(chip("MP4 (HEVC)", smaller) { smaller = true; fill() })
            if (size == QUICK) {
                val c = film.clips[0]
                note.text = "${c.w} × ${c.h} · ${timeText(film.length / 1000)}\n" + getString(R.string.quick_text)
                return
            }
            val (w, h) = film.size(size)
            val bytes = (Export.bitrate(w, h, quality) * (if (smaller) .65 else 1.0) + 128_000) / 8 * film.length / 1e6
            note.text = "$w × $h · ${timeText(film.length / 1000)} · " + getString(R.string.about_size, sizeText(this, bytes.toLong())) +
                if (smaller) "\n" + getString(R.string.hevc_slower) else ""
        }
        fill()
        s.pad(strip().apply { removeAllViews(); addView(sizes) }); s.pad(qualities); s.pad(kinds); s.pad(note)
        s.pad(button(getString(R.string.save_film)) {
            s.dismiss()
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) permit(Manifest.permission.POST_NOTIFICATIONS) { write() } else write()
        })
        s.show()
    }

    private fun write() {
        val quick = size == QUICK && film.quick
        val (w, h) = film.size(if (quick) 1080 else size)
        val at = step
        // The preview and the export would otherwise fight over the phone's decoders.
        player?.release(); player = null; played = null
        val s = Sheet(this, getString(R.string.exporting))
        val bar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply { max = 100; progressTintList = android.content.res.ColorStateList.valueOf(getColor(R.color.accent)) }
        val number = text("0%", 15f)
        s.pad(bar); s.pad(number); s.pad(text(getString(R.string.exporting_text), 13f, color = getColor(R.color.faint)))
        s.pad(button(getString(R.string.keep_working)) { s.dismiss() })
        s.pad(button(getString(R.string.cancel), false) { Export.cancel(this) })
        s.setCancelable(false)
        s.show()
        Export.listener = { st ->
            when (st) {
                is Export.State.Working -> { bar.progress = st.progress; number.text = "${st.progress}%"; exporting.text = getString(R.string.export) + " ${st.progress}%" }
                is Export.State.Idle -> { Export.listener = null; s.dismiss(); exporting.text = getString(R.string.export); prepare() }
                is Export.State.Failed -> { Export.listener = null; s.dismiss(); exporting.text = getString(R.string.export); prepare(); confirm(getString(R.string.export_failed), getString(R.string.export_failed_text) + "\n\n" + st.why, getString(R.string.ok)) {} }
                is Export.State.Done -> {
                    Export.listener = null; s.dismiss(); saved = at; exporting.text = getString(R.string.export); prepare()
                    setResult(RESULT_OK, Intent().setDataAndType(st.uri, "video/mp4").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
                    Sheet(this, getString(R.string.film_saved))
                        .item(R.drawable.ic_play, getString(R.string.play)) { startActivity(Intent(this, ViewerActivity::class.java).setDataAndType(st.uri, "video/mp4")) }
                        .item(R.drawable.ic_share, getString(R.string.share)) { Partners.share(this, listOf(st.uri), listOf("video/mp4")) }
                        .item(R.drawable.ic_edit, getString(R.string.keep_editing)) {}
                        .item(R.drawable.ic_check, getString(R.string.done)) { finish() }.show()
                }
            }
        }
        Export.start(this, Export.Job(film, if (quick) 1080 else size, Export.bitrate(w, h, quality), smaller, "film-${java.text.SimpleDateFormat("yyyyMMdd-HHmmss", java.util.Locale.ROOT).format(java.util.Date())}.mp4", quick))
    }

    @Deprecated("Kept so that every version of Android goes back the same way")
    @SuppressLint("MissingSuperCall", "GestureBackNavigation")
    override fun onBackPressed() {
        when {
            part.isNotEmpty() -> { part = ""; menu() }
            line.chosen != 0 -> { line.chosen = 0; stage.follow(); menu() }
            step == saved || step == 0 -> finish()
            else -> confirm(getString(R.string.leave_title), getString(R.string.leave_film), getString(R.string.leave)) { finish() }
        }
    }

    private companion object {
        const val PREVIEW = 540
        const val QUICK = -1
        val SIZES = listOf(480, 720, 1080, 1440, 2160)
    }
}
