package com.ingun.photos

import android.annotation.SuppressLint
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.graphics.drawable.AnimatedImageDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.view.Gravity
import android.view.TextureView
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.TextView
import androidx.annotation.OptIn
import androidx.exifinterface.media.ExifInterface
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.PagerSnapHelper
import androidx.recyclerview.widget.RecyclerView
import java.text.DateFormat
import java.util.Date
import kotlin.math.min

/** Shows photos and videos one at a time, from the gallery or from another app. */
class ViewerActivity : Screen() {
    private var items: List<Media> = emptyList()
    /** A file from another app that is not in the library. */
    private var guest: Uri? = null
    private var at = 0
    private var bin = false
    private var bars = true
    private var sliding = false

    private lateinit var root: FrameLayout
    private lateinit var pager: RecyclerView
    private lateinit var top: LinearLayout
    private lateinit var bottom: LinearLayout
    private lateinit var title: TextView
    private lateinit var time: TextView
    private lateinit var seek: LinearLayout
    private lateinit var bar: SeekBar
    private lateinit var now: TextView
    private lateinit var play: ImageView
    private var player: ExoPlayer? = null
    private var speed = 1f
    private var muted = false
    private var dragging = false

    private val now0 get() = items.getOrNull(at)
    private val update: () -> Unit = { refresh() }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        bin = intent.getBooleanExtra("bin", false)
        val from = intent.data
        if (from == null) {
            items = shown
            at = state?.getInt("at") ?: intent.getIntExtra("at", 0)
            if (items.isEmpty()) return finish()
            at = at.coerceIn(items.indices)
        } else {
            val known = Library.find(this, from)
            if (known != null) { items = Library.all.filter { it.bucket == known.bucket }; at = items.indexOf(known) }
            else { guest = from; items = listOf(stranger(from)); if (Library.allowed(this) && !Library.loaded) Library.watch(this) }
        }
        build()
        Library.listeners.add(update)
        settled()
    }

    /** What little is known about a file that another app shows here. */
    private fun stranger(uri: Uri): Media {
        var name = uri.lastPathSegment ?: ""
        var size = 0L
        runCatching {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { if (it.moveToFirst()) { name = it.getString(0) ?: name; size = it.getLong(1) } }
        }
        val mime = intent.type?.takeIf { !it.endsWith("*") } ?: contentResolver.getType(uri) ?: intent.type ?: "image/*"
        return Media(-1, mime.startsWith("video/"), name, uri.path ?: "", 0, "", 0, 0, size, 0, 0, 0, mime)
    }

    private fun uriOf(m: Media) = if (m.id < 0) guest!! else m.uri

    override fun onSaveInstanceState(s: Bundle) { super.onSaveInstanceState(s); s.putInt("at", at) }
    override fun onDestroy() { Library.listeners.remove(update); player?.release(); super.onDestroy() }
    override fun onPause() { super.onPause(); player?.pause(); slide(false) }

    private fun build() {
        root = FrameLayout(this).apply { setBackgroundColor(getColor(R.color.viewer)) }
        val lm = LinearLayoutManager(this, RecyclerView.HORIZONTAL, false)
        pager = RecyclerView(this).apply {
            layoutManager = lm
            adapter = Pages()
            itemAnimator = null
            setHasFixedSize(true)
        }
        val snap = PagerSnapHelper().apply { attachToRecyclerView(pager) }
        pager.scrollToPosition(at)
        pager.addOnScrollListener(object : RecyclerView.OnScrollListener() {
            override fun onScrollStateChanged(r: RecyclerView, s: Int) {
                if (s != RecyclerView.SCROLL_STATE_IDLE) return
                val p = snap.findSnapView(lm)?.let(lm::getPosition) ?: return
                if (p != at) { at = p; settled() }
            }
        })
        title = text("", 15f, true).apply { maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.MIDDLE }
        time = text("", 12f, color = getColor(R.color.faint))
        top = line().apply { setBackgroundColor(getColor(R.color.veil)) }
        now = text("", 13f).apply { minWidth = dp(84); gravity = Gravity.CENTER }
        bar = SeekBar(this).apply {
            progressTintList = ColorStateList.valueOf(getColor(R.color.accent)); thumbTintList = progressTintList
            contentDescription = getString(R.string.position)
            layoutParams = row(0, WRAP_CONTENT, 1f)
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(b: SeekBar, p: Int, user: Boolean) { if (user) { player?.seekTo(p.toLong()); clock() } }
                override fun onStartTrackingTouch(b: SeekBar) { dragging = true }
                override fun onStopTrackingTouch(b: SeekBar) { dragging = false }
            })
        }
        play = icon(R.drawable.ic_play, R.string.play) { toggle() }
        seek = line(play, bar, now, icon(R.drawable.ic_sound, R.string.sound) { v ->
            muted = !muted; player?.volume = if (muted) 0f else 1f
            (v as ImageView).setImageResource(if (muted) R.drawable.ic_mute else R.drawable.ic_sound)
        }, icon(R.drawable.ic_speed, R.string.speed) {
            val l = listOf(.25f, .5f, .75f, 1f, 1.25f, 1.5f, 2f, 3f)
            choose(getString(R.string.speed), l.map { "$it×" }, l.indexOf(speed)) { speed = l[it]; player?.setPlaybackSpeed(speed) }
        })
        bottom = column()
        bottom.setBackgroundColor(getColor(R.color.veil))
        root.addView(pager, box())
        root.addView(top, box(MATCH_PARENT, WRAP_CONTENT, Gravity.TOP))
        root.addView(bottom, box(MATCH_PARENT, WRAP_CONTENT, Gravity.BOTTOM))
        root.insets { r -> top.setPadding(r.left, r.top, r.right, 0); bottom.setPadding(r.left, 0, r.right, r.bottom) }
        setContentView(root)
    }

    /** A page came to rest: its bars, and its film if it is one. */
    private fun settled() {
        val m = now0 ?: return
        setResult(RESULT_OK, Intent().putExtra("id", m.id))
        title.text = m.name
        time.text = if (m.taken > 0) DateFormat.getDateTimeInstance(DateFormat.LONG, DateFormat.SHORT, resources.configuration.locales[0]).format(Date(m.taken)) else sizeText(this, m.size)
        top.removeAllViews()
        top.addView(icon(R.drawable.ic_back, R.string.back) { finish() })
        top.addView(column(title.also { (it.parent as? ViewGroup)?.removeView(it) }, time.also { (it.parent as? ViewGroup)?.removeView(it) }).apply { layoutParams = row(0, WRAP_CONTENT, 1f); setPadding(dp(4), dp(8), dp(4), dp(8)) })
        if (!bin && m.id >= 0) top.addView(icon(if (m.favorite) R.drawable.ic_heart_on else R.drawable.ic_heart, if (m.favorite) R.string.favorite_remove else R.string.favorite_add, getColor(if (m.favorite) R.color.heart else R.color.ink)) { Library.favorite(this, listOf(m), !m.favorite) {} })
        if (!bin) top.addView(icon(R.drawable.ic_info, R.string.details) { details(m) })
        bottom.removeAllViews()
        if (m.video) bottom.addView(seek)
        val tools = line()
        fun add(id: Int, label: Int, f: () -> Unit) = tools.addView(tool(id, getString(label)) { f() }.apply { layoutParams = row(0, WRAP_CONTENT, 1f).apply { setMargins(0, dp(4), 0, dp(4)) } })
        when {
            bin -> {
                add(R.drawable.ic_restore, R.string.restore) { Library.restore(this, listOf(m)) {} }
                add(R.drawable.ic_delete, R.string.delete_forever) { Library.delete(this, listOf(m)) {} }
            }
            m.id < 0 -> {
                add(R.drawable.ic_edit, R.string.edit) { edit(m) }
                add(R.drawable.ic_share, R.string.share) { Partners.share(this, listOf(uriOf(m)), listOf(m.mime)) }
            }
            else -> {
                add(R.drawable.ic_share, R.string.share) { Actions.share(this, listOf(m)) }
                add(R.drawable.ic_edit, R.string.edit) { edit(m) }
                add(R.drawable.ic_delete, R.string.delete) { Library.trash(this, listOf(m)) {} }
                add(R.drawable.ic_more, R.string.more) { more(m) }
            }
        }
        bottom.addView(tools)
        film(m)
    }

    private fun edit(m: Media) {
        player?.pause()
        startActivity(Intent(this, if (m.video) VideoActivity::class.java else EditorActivity::class.java).setDataAndType(uriOf(m), m.mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
    }

    private fun refresh() {
        if (guest != null) {
            val m = Library.find(this, guest!!) ?: return
            guest = null
            items = Library.all.filter { it.bucket == m.bucket }
            at = items.indexOf(m).coerceAtLeast(0)
        } else {
            val old = now0
            val by = (if (bin) Library.trash else Library.all).associateBy { it.id }
            val l = items.mapNotNull { by[it.id] }
            if (l == items) return
            items = l
            if (l.isEmpty()) return finish()
            at = l.indexOfFirst { it.id == old?.id }.let { if (it < 0) at else it }.coerceIn(l.indices)
        }
        pager.adapter!!.notifyDataSetChanged()
        pager.scrollToPosition(at)
        settled()
    }

    private fun more(m: Media) {
        val s = Sheet(this)
        if (!m.video) s.item(R.drawable.ic_slideshow, getString(R.string.slideshow)) { slide(true) }
        if (m.video) s.item(R.drawable.ic_photo, getString(R.string.save_frame)) { frame(m) }
        if (m.video) s.item(R.drawable.ic_media, getString(R.string.play_media)) { Partners.play(this, m) }
        s.item(R.drawable.ic_rename, getString(R.string.rename)) { rename(m) }
        s.item(R.drawable.ic_album, getString(R.string.album_add)) { Actions.group(this, listOf(m)) {} }
        s.item(R.drawable.ic_move, getString(R.string.move_to)) { Actions.move(this, listOf(m)) {} }
        s.item(R.drawable.ic_copy, getString(R.string.copy_to)) { Actions.copy(this, listOf(m)) {} }
        if (!m.video) s.item(R.drawable.ic_wallpaper, getString(R.string.use_as)) { Partners.wallpaper(this, m) }
        if (!m.video) s.item(R.drawable.ic_no_location, getString(R.string.share_private)) { sharePrivate(m) }
        s.item(R.drawable.ic_cloudshare, getString(R.string.cs_send)) { Nearby.send(this, listOf(m)) }
        s.item(R.drawable.ic_open, getString(R.string.open_with)) { Partners.openWith(this, m) }
        s.item(R.drawable.ic_folder, getString(R.string.show_folder)) { Partners.folder(this, m) }
        s.item(R.drawable.ic_compress, getString(R.string.send_compress)) { Partners.compress(this, listOf(m)) }
        s.item(R.drawable.ic_shield, getString(R.string.send_antivirus)) { Partners.check(this, m) }
        s.show()
    }

    private fun rename(m: Media) {
        val end = m.name.substringAfterLast('.', "")
        prompt(getString(R.string.rename), m.name.substringBeforeLast('.')) { n ->
            val clean = n.trim().replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), "_")
            if (clean.isNotEmpty()) Library.rename(this, m, if (end.isEmpty()) clean else "$clean.$end") {}
        }
    }

    private fun frame(m: Media) {
        val us = (player?.currentPosition ?: 0) * 1000
        val busy = Busy(this, getString(R.string.saving))
        later({
            val b = Pictures.frame(this, m.uri, us, 0, true) ?: error("No frame")
            Library.add(this, "${m.name.substringBeforeLast('.')}-${us / 1000}.jpg", "image/jpeg", Library.OWN) { Pictures.write(b, 0, 95, it) }
        }) { busy.dismiss(); say(if (it.isSuccess) R.string.saved else R.string.failed) }
    }

    /** Shares a copy that holds neither the place nor anything else about how it was taken. */
    private fun sharePrivate(m: Media) = later({
        val b = Pictures.load(this, m.uri, Pictures.room(this))
        Shared.file(this, "photo-${System.currentTimeMillis() % 100000}.jpg").also { f -> f.outputStream().use { Pictures.write(b, 0, 95, it) } }
    }) { r -> r.onSuccess { Partners.share(this, listOf(Shared.uri(this, it)), listOf("image/jpeg")) }.onFailure { say(R.string.failed) } }

    private fun details(m: Media) {
        val s = Sheet(this, getString(R.string.details))
        fun add(label: Int, value: String?) { if (!value.isNullOrBlank()) s.pad(column(text(getString(label), 13f, color = getColor(R.color.faint)), text(value, 15f).apply { setTextIsSelectable(true) })) }
        add(R.string.name, m.name)
        if (m.taken > 0) add(R.string.date, DateFormat.getDateTimeInstance(DateFormat.FULL, DateFormat.MEDIUM, resources.configuration.locales[0]).format(Date(m.taken)))
        val px = if (m.w > 0) "${m.w} × ${m.h}" + (if (!m.video) " (%.1f MP)".format(m.w * m.h.toLong() / 1e6) else "") else ""
        add(R.string.size, listOf(px, if (m.size > 0) sizeText(this, m.size) else "", if (m.video && m.duration > 0) timeText(m.duration) else "", m.mime).filter { it.isNotEmpty() }.joinToString(" · "))
        if (m.id >= 0) add(R.string.folder, m.path.substringBeforeLast('/'))
        s.show()
        if (m.video) return
        later({ Pictures.exif(this, Pictures.original(this, uriOf(m))) ?: Pictures.exif(this, uriOf(m)) }) { r ->
            val e = r.getOrNull() ?: return@later
            val maker = e.getAttribute(ExifInterface.TAG_MAKE) ?: ""
            val model = e.getAttribute(ExifInterface.TAG_MODEL) ?: ""
            add(R.string.camera, if (model.startsWith(maker, true)) model else "$maker $model".trim())
            val shutter = e.getAttributeDouble(ExifInterface.TAG_EXPOSURE_TIME, 0.0)
            add(R.string.exposure_info, listOfNotNull(
                e.getAttributeDouble(ExifInterface.TAG_F_NUMBER, 0.0).takeIf { it > 0 }?.let { "f/%.1f".format(it) },
                shutter.takeIf { it > 0 }?.let { if (it < 1) "1/${Math.round(1 / it)} s" else "%.1f s".format(it) },
                e.getAttributeInt(ExifInterface.TAG_PHOTOGRAPHIC_SENSITIVITY, 0).takeIf { it > 0 }?.let { "ISO $it" },
                e.getAttributeDouble(ExifInterface.TAG_FOCAL_LENGTH, 0.0).takeIf { it > 0 }?.let { "%.1f mm".format(it) },
            ).joinToString(" · "))
            val p = e.latLong ?: return@later
            if (p[0] == 0.0 && p[1] == 0.0) return@later
            add(R.string.place, "%.5f, %.5f".format(java.util.Locale.ROOT, p[0], p[1]))
            s.pad(button(getString(R.string.show_map), false) { if (!Partners.start(this, Intent(Intent.ACTION_VIEW, Uri.parse("geo:${p[0]},${p[1]}?q=${p[0]},${p[1]}")))) say(R.string.no_app) })
        }
    }

    // Looking

    private fun showBars(on: Boolean) {
        bars = on
        for (v in listOf(top, bottom)) v.animate().alpha(if (on) 1f else 0f).setDuration(150).withStartAction { if (on) v.visibility = View.VISIBLE }.withEndAction { if (!on) v.visibility = View.GONE }
        @Suppress("DEPRECATION")
        window.decorView.apply {
            val hide = View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            systemUiVisibility = if (on) systemUiVisibility and hide.inv() else systemUiVisibility or hide
        }
        root.setBackgroundColor(if (on) getColor(R.color.viewer) else 0xFF000000.toInt())
    }

    private val nextSlide = object : Runnable {
        override fun run() {
            if (!sliding) return
            var i = at
            do i = (i + 1) % items.size while (items[i].video && i != at)
            if (i == at + 1) pager.smoothScrollToPosition(i) else { pager.scrollToPosition(i); at = i; settled() }
            main.postDelayed(this, 4000)
        }
    }

    private fun slide(on: Boolean) {
        if (sliding == on) return
        sliding = on
        main.removeCallbacks(nextSlide)
        if (on) { window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); showBars(false); main.postDelayed(nextSlide, 3000) } else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    private inner class Page(val frame: FrameLayout) : RecyclerView.ViewHolder(frame) {
        val zoom = ZoomView(this@ViewerActivity)
        val film = TextureView(this@ViewerActivity)
        val start = icon(R.drawable.ic_play, R.string.play, -1, 72) { toggle() }.apply { background = shape(0x99000000.toInt(), 99f) }
        var turn = 0
        init {
            frame.addView(zoom, box())
            frame.addView(film, box(MATCH_PARENT, MATCH_PARENT, Gravity.CENTER))
            frame.addView(start, box(dp(72), dp(72), Gravity.CENTER))
            zoom.onTap = { if (sliding) { slide(false); showBars(true) } else showBars(!bars) }
            zoom.onUp = { if (!bin) now0?.let(::details) }
            zoom.onPull = { d, end ->
                if (end && d > dp(120)) finish()
                else { frame.translationY = if (end) 0f else d; root.background.alpha = if (end) 255 else (255 * (1 - min(1f, d / dp(400)))).toInt() }
            }
        }

        fun show(m: Media) {
            val id = ++turn
            frame.translationY = 0f
            zoom.clear()
            film.visibility = View.GONE
            start.visibility = if (m.video) View.VISIBLE else View.GONE
            val uri = uriOf(m)
            val screen = resources.displayMetrics.let { it.widthPixels * it.heightPixels }
            // First what is quick, then the picture itself.
            if (m.id >= 0) work.execute {
                val b = if (Build.VERSION.SDK_INT >= 29) runCatching { contentResolver.loadThumbnail(m.uri, android.util.Size(512, 512), null) }.getOrNull() else null
                if (b != null && b.width > 0) main.post { if (turn == id && !ready) zoom.show(b) }
            }
            ready = false
            decoders.execute {
                if (turn != id) return@execute
                val r = runCatching<() -> Unit> {
                    if (m.video) { val b = Pictures.frame(this@ViewerActivity, uri, 0, 1080)!!; { zoom.show(b) } }
                    else {
                        val d: android.graphics.drawable.Drawable? = if (Build.VERSION.SDK_INT >= 28 && (m.moving || m.id < 0)) moving(uri) else null
                        if (d != null) { { zoom.show(d) } } else {
                            val i = Pictures.info(this@ViewerActivity, uri)
                            val b: Bitmap = Pictures.load(this@ViewerActivity, uri, screen * 3 / 2);
                            { zoom.show(b, i, uri) }
                        }
                    }
                }
                main.post { if (turn == id && !isDestroyed) r.onSuccess { ready = true; it() }.onFailure { if (!ready) lost(m) } }
            }
        }
        private var ready = false

        private fun lost(m: Media) { if (m == now0) say(R.string.cannot_open) }
    }

    @androidx.annotation.RequiresApi(28)
    private fun moving(uri: Uri) = (ImageDecoder.decodeDrawable(ImageDecoder.createSource(contentResolver, uri)) { d, i, _ ->
        if (!i.isAnimated) d.setTargetSampleSize(8) else if (i.size.width > 1600) d.setTargetSampleSize(2)
    } as? AnimatedImageDrawable)

    private inner class Pages : RecyclerView.Adapter<Page>() {
        override fun getItemCount() = items.size
        override fun onCreateViewHolder(p: ViewGroup, t: Int) = Page(FrameLayout(this@ViewerActivity).apply { layoutParams = RecyclerView.LayoutParams(MATCH_PARENT, MATCH_PARENT) })
        override fun onBindViewHolder(h: Page, p: Int) = h.show(items[p])
        override fun onViewRecycled(h: Page) { h.turn++; h.zoom.clear() }
    }

    // Films

    private fun page() = pager.findViewHolderForAdapterPosition(at) as? Page

    private fun film(m: Media) {
        player?.release(); player = null
        play.setImageResource(R.drawable.ic_play)
        bar.progress = 0
        now.text = timeText(m.duration)
        bar.max = m.duration.toInt().coerceAtLeast(1)
        page()?.film?.visibility = View.GONE
    }

    @OptIn(UnstableApi::class)
    private fun toggle() {
        val m = now0 ?: return
        val p = player
        if (p != null) { if (p.isPlaying) p.pause() else { if (p.playbackState == Player.STATE_ENDED) p.seekTo(0); p.play() }; return }
        val g = page() ?: return
        val n = ExoPlayer.Builder(this).build()
        player = n
        n.setAudioAttributes(androidx.media3.common.AudioAttributes.Builder().setUsage(androidx.media3.common.C.USAGE_MEDIA).setContentType(androidx.media3.common.C.AUDIO_CONTENT_TYPE_MOVIE).build(), true)
        n.setHandleAudioBecomingNoisy(true)
        n.addListener(object : Player.Listener {
            override fun onVideoSizeChanged(s: VideoSize) {
                if (s.width == 0 || s.height == 0) return
                val r = s.width * s.pixelWidthHeightRatio / s.height
                val w = g.frame.width; val h = g.frame.height
                g.film.layoutParams = if (r > w.toFloat() / h) box(w, (w / r).toInt(), Gravity.CENTER) else box((h * r).toInt(), h, Gravity.CENTER)
            }
            override fun onRenderedFirstFrame() { g.zoom.clear() }
            override fun onIsPlayingChanged(on: Boolean) {
                play.setImageResource(if (on) R.drawable.ic_pause else R.drawable.ic_play)
                play.contentDescription = getString(if (on) R.string.pause else R.string.play)
                g.start.visibility = if (on) View.GONE else View.VISIBLE
                g.film.keepScreenOn = on
                if (on) tick()
            }
            override fun onPlaybackStateChanged(s: Int) { if (n.duration > 0) bar.max = n.duration.toInt(); clock() }
            override fun onPlayerError(e: PlaybackException) = confirm(getString(R.string.cannot_play), getString(R.string.cannot_play_text), getString(R.string.play_media)) { if (m.id >= 0) Partners.play(this@ViewerActivity, m) }
        })
        g.film.visibility = View.VISIBLE
        n.setVideoTextureView(g.film)
        n.setMediaItem(MediaItem.fromUri(uriOf(m)))
        n.setPlaybackSpeed(speed)
        n.volume = if (muted) 0f else 1f
        n.prepare()
        if (bar.progress > 0) n.seekTo(bar.progress.toLong())
        n.play()
        if (bars) main.postDelayed({ if (!isDestroyed && player === n && n.isPlaying && !dragging) showBars(false) }, 2500)
    }

    private fun clock() { val p = player ?: return; now.text = "${timeText(p.currentPosition)} / ${timeText(p.duration.coerceAtLeast(0))}" }

    private fun tick() {
        val p = player ?: return
        if (!dragging) bar.progress = p.currentPosition.toInt()
        clock()
        if (p.isPlaying) main.postDelayed({ if (player === p) tick() }, 100)
    }

    companion object {
        /** What the gallery showed; too long a list to pass along in an intent. */
        var shown: List<Media> = emptyList()
        private val decoders = java.util.concurrent.Executors.newFixedThreadPool(2)
    }
}
