package com.ingun.photos

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.RecyclerView
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/** A square that shows a photo or a video. */
@SuppressLint("ViewConstructor")
class Tile(c: Context) : FrameLayout(c) {
    val image = ImageView(c).apply { scaleType = ImageView.ScaleType.CENTER_CROP; setBackgroundColor(c.getColor(R.color.raised)) }
    private val length = c.text("", 12f, true, -1).apply {
        setShadowLayer(dp(3).toFloat(), 0f, 0f, 0xCC000000.toInt())
        setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.ic_play_small, 0, 0, 0)
        setPadding(dp(4), dp(2), dp(6), dp(2))
    }
    private val heart = ImageView(c).apply { setImageResource(R.drawable.ic_heart_small) }
    private val tick = ImageView(c)

    init {
        addView(image, box())
        addView(length, box(WRAP_CONTENT, WRAP_CONTENT, Gravity.BOTTOM or Gravity.END))
        addView(heart, box(dp(20), dp(20), Gravity.BOTTOM or Gravity.START).apply { setMargins(dp(4), 0, 0, dp(4)) })
        addView(tick, box(dp(24), dp(24), Gravity.TOP or Gravity.START).apply { setMargins(dp(6), dp(6), 0, 0) })
    }

    override fun onMeasure(w: Int, h: Int) = super.onMeasure(w, w)

    fun show(m: Media, size: Int, picking: Boolean, picked: Boolean) {
        Thumbs.into(image, m, size)
        length.visibility = if (m.video) VISIBLE else GONE
        if (m.video) length.text = timeText(m.duration)
        heart.visibility = if (m.favorite) VISIBLE else GONE
        mark(picking, picked)
        contentDescription = (if (m.video) context.getString(R.string.video) + " " + length.text else context.getString(R.string.photo)) + ", " +
            android.text.format.DateUtils.formatDateTime(context, m.taken, android.text.format.DateUtils.FORMAT_SHOW_DATE or android.text.format.DateUtils.FORMAT_SHOW_TIME)
    }

    fun mark(picking: Boolean, picked: Boolean) {
        isSelected = picked
        tick.visibility = if (picking) VISIBLE else GONE
        tick.setImageResource(if (picked) R.drawable.ic_tick_on else R.drawable.ic_tick_off)
        val s = if (picked) .84f else 1f
        image.scaleX = s; image.scaleY = s
    }
}

/** Photos and videos under the days they were taken. Pinching changes how many go in a row. */
@SuppressLint("ViewConstructor", "ClickableViewAccessibility")
class Grid(private val a: Screen, private val dated: Boolean = true, val open: (List<Media>, Int) -> Unit) : FrameLayout(a) {
    private var rows: List<Any> = emptyList()
    var items: List<Media> = emptyList(); private set
    private var places = IntArray(0)
    val picked = LinkedHashSet<Long>()
    var picking = false; private set
    var onPick: () -> Unit = {}
    /** A picture was chosen for another app; no picking of several. */
    var single = false

    private val layout = GridLayoutManager(a, Prefs.columns)
    private val adapter = Rows()
    val list = RecyclerView(a).apply {
        layoutManager = layout
        adapter = this@Grid.adapter
        itemAnimator = null
        setHasFixedSize(true)
        clipToPadding = false
        recycledViewPool.setMaxRecycledViews(1, 40)
    }
    private val empty = a.text("", 16f, color = a.getColor(R.color.faint)).apply { gravity = Gravity.CENTER; setPadding(dp(32), 0, dp(32), 0); visibility = GONE }
    private val scroller = Scroller()

    init {
        addView(list, box())
        addView(empty, box())
        addView(scroller, box(dp(200), ViewGroup.LayoutParams.MATCH_PARENT, Gravity.END))
        layout.spanSizeLookup = object : GridLayoutManager.SpanSizeLookup() {
            override fun getSpanSize(p: Int) = if (rows[p] is String) layout.spanCount else 1
        }
        list.addOnScrollListener(object : RecyclerView.OnScrollListener() {
            override fun onScrolled(r: RecyclerView, dx: Int, dy: Int) = scroller.moved(dy)
        })
        val pinch = ScaleGestureDetector(a, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
            private var k = 1f
            override fun onScaleBegin(d: ScaleGestureDetector): Boolean { k = 1f; return true }
            override fun onScale(d: ScaleGestureDetector): Boolean {
                k *= d.scaleFactor
                val now = layout.spanCount
                val next = if (k > 1.3f) now - 1 else if (k < .77f) now + 1 else now
                if (next != now) { k = 1f; if (next in 2..8) columns(next) }
                return true
            }
        })
        var sweep: Sweep? = null
        list.addOnItemTouchListener(object : RecyclerView.SimpleOnItemTouchListener() {
            override fun onInterceptTouchEvent(r: RecyclerView, e: MotionEvent): Boolean {
                if (e.pointerCount > 1) pinch.onTouchEvent(e)
                if (e.actionMasked == MotionEvent.ACTION_DOWN) { pinch.onTouchEvent(e); held = -1 }
                if (e.actionMasked == MotionEvent.ACTION_MOVE && held >= 0 && picking) { sweep = Sweep(held); return true }
                return e.pointerCount > 1
            }
            override fun onTouchEvent(r: RecyclerView, e: MotionEvent) {
                pinch.onTouchEvent(e)
                sweep?.to(e)
                if (e.actionMasked == MotionEvent.ACTION_UP || e.actionMasked == MotionEvent.ACTION_CANCEL) { sweep = null; held = -1 }
            }
        })
    }

    private var held = -1

    /** After a long press, moving the finger on picks everything on the way. */
    private inner class Sweep(val from: Int) {
        private val before = LinkedHashSet(picked)
        private var last = from
        fun to(e: MotionEvent) {
            if (e.y > list.height - dp(90)) list.scrollBy(0, dp(12)) else if (e.y < dp(90) + list.paddingTop) list.scrollBy(0, -dp(12))
            val v = list.findChildViewUnder(e.x, e.y) ?: return
            val at = list.getChildAdapterPosition(v)
            if (at < 0 || at == last) return
            last = at
            picked.clear(); picked.addAll(before)
            for (i in minOf(from, at)..maxOf(from, at)) (rows[i] as? Media)?.let { picked.add(it.id) }
            marks(); onPick()
        }
    }

    private fun columns(n: Int) {
        Prefs.columns = n
        val at = layout.findFirstVisibleItemPosition()
        layout.spanCount = n
        adapter.notifyDataSetChanged()
        if (at > 0) list.scrollToPosition(at)
    }

    fun space(top: Int, bottom: Int) { list.setPadding(0, top, 0, bottom); scroller.setPadding(0, top, 0, bottom) }

    fun show(l: List<Media>, nothing: String) {
        if (l == items && rows.isNotEmpty()) return
        items = l
        val out = ArrayList<Any>(l.size + l.size / 8)
        val at = IntArray(l.size)
        var day = ""
        val days = Days(a)
        l.forEachIndexed { i, m ->
            if (dated) { val d = days.of(m.taken); if (d != day) { day = d; out.add(d) } }
            at[i] = out.size
            out.add(m)
        }
        rows = out
        places = at
        picked.retainAll(l.mapTo(HashSet()) { it.id })
        if (picking && picked.isEmpty()) stop()
        empty.text = nothing
        empty.visibility = if (l.isEmpty()) VISIBLE else GONE
        layout.spanCount = Prefs.columns
        adapter.notifyDataSetChanged()
    }

    val chosen get() = items.filter { it.id in picked }

    fun pick(m: Media?) {
        picking = true
        if (m != null) picked.add(m.id)
        marks(); onPick()
    }

    fun all() { if (picked.size == items.size) picked.clear() else items.forEach { picked.add(it.id) }; marks(); onPick() }

    fun stop() { picking = false; picked.clear(); marks(); onPick() }

    fun reveal(i: Int) { places.getOrNull(i)?.let { p -> if (p < layout.findFirstCompletelyVisibleItemPosition() || p > layout.findLastCompletelyVisibleItemPosition()) list.scrollToPosition(p) } }

    private fun marks() {
        for (i in 0 until list.childCount) {
            val v = list.getChildAt(i) as? Tile ?: continue
            val m = rows.getOrNull(list.getChildAdapterPosition(v)) as? Media ?: continue
            v.mark(picking, m.id in picked)
        }
    }

    private inner class Holder(v: View) : RecyclerView.ViewHolder(v)

    private inner class Rows : RecyclerView.Adapter<Holder>() {
        override fun getItemCount() = rows.size
        override fun getItemViewType(p: Int) = if (rows[p] is String) 0 else 1
        override fun onCreateViewHolder(parent: ViewGroup, type: Int): Holder {
            val v: View = if (type == 0) a.text("", 15f, true).apply { setPadding(dp(14), dp(18), dp(14), dp(10)) } else Tile(a).apply { setPadding(dp(1), dp(1), dp(1), dp(1)) }
            v.layoutParams = RecyclerView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, WRAP_CONTENT)
            val h = Holder(v)
            v.setOnClickListener {
                val p = h.bindingAdapterPosition
                when (val r = rows.getOrNull(p)) {
                    is Media -> if (picking) { if (!picked.remove(r.id)) picked.add(r.id); marks(); onPick() } else open(items, places.binarySearch(p).coerceAtLeast(0))
                    // The date picks its whole day.
                    is String -> if (picking) {
                        val day = rows.drop(p + 1).takeWhile { it is Media }.map { (it as Media).id }
                        if (picked.containsAll(day)) picked.removeAll(day.toSet()) else picked.addAll(day)
                        marks(); onPick()
                    }
                }
            }
            v.setOnLongClickListener {
                val p = h.bindingAdapterPosition
                val m = rows.getOrNull(p) as? Media
                if (m == null || single) return@setOnLongClickListener false
                held = p
                v.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
                pick(m)
                true
            }
            return h
        }
        override fun onBindViewHolder(h: Holder, p: Int) {
            val r = rows[p]
            if (r is Media) {
                val size = (list.width / layout.spanCount).coerceIn(96, 400)
                (h.itemView as Tile).show(r, size, picking, r.id in picked)
            } else (h.itemView as TextView).text = r as String
        }
    }

    /** A handle at the right edge, for going far; it tells the month. */
    private inner class Scroller : View(a) {
        private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
        private val words = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = dp(14).toFloat(); typeface = Fonts.bold }
        private var held = false
        private var shown = false
        private val hide = Runnable { shown = false; invalidate() }
        private val month = SimpleDateFormat("LLL yyyy", a.resources.configuration.locales[0])

        private val far get() = (list.computeVerticalScrollRange() - list.computeVerticalScrollExtent()).coerceAtLeast(1)
        private val track get() = height - paddingTop - paddingBottom - dp(48)
        private val y0 get() = paddingTop + track * (list.computeVerticalScrollOffset().toFloat() / far).coerceIn(0f, 1f)

        fun moved(dy: Int) {
            if (dy == 0 || rows.size < 60) return
            shown = true; removeCallbacks(hide); if (!held) postDelayed(hide, 1200); invalidate()
        }

        override fun onDraw(c: Canvas) {
            if (!shown && !held) return
            val y = y0
            fill.color = a.getColor(if (held) R.color.accent else R.color.handle)
            c.drawRoundRect(RectF(width - dp(10).toFloat(), y, width - dp(4).toFloat(), y + dp(48)), dp(3).toFloat(), dp(3).toFloat(), fill)
            if (!held || !dated) return
            val m = (layout.findFirstVisibleItemPosition().coerceAtLeast(0) until rows.size).firstNotNullOfOrNull { rows[it] as? Media } ?: return
            val s = month.format(Date(m.taken))
            val w = words.measureText(s)
            val right = width - dp(28).toFloat()
            c.drawRoundRect(RectF(right - w - dp(24), y + dp(6), right, y + dp(42)), dp(18).toFloat(), dp(18).toFloat(), fill)
            words.color = a.getColor(R.color.on_accent)
            c.drawText(s, right - w - dp(12), y + dp(29), words)
        }

        override fun onTouchEvent(e: MotionEvent): Boolean {
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> { if (!shown || e.x < width - dp(32) || e.y !in y0 - dp(12)..y0 + dp(60)) return false; held = true; removeCallbacks(hide); parent.requestDisallowInterceptTouchEvent(true) }
                MotionEvent.ACTION_MOVE -> if (track > 0) list.scrollToPosition((((e.y - paddingTop - dp(24)) / track).coerceIn(0f, 1f) * (rows.size - 1)).toInt())
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> { held = false; postDelayed(hide, 1200) }
            }
            invalidate()
            return true
        }
    }
}

/** Names for days: today, yesterday, or the date. */
class Days(a: Context) {
    private val locale: Locale = a.resources.configuration.locales[0]
    private val near = SimpleDateFormat(android.text.format.DateFormat.getBestDateTimePattern(locale, "EEEEdMMMM"), locale)
    private val far = SimpleDateFormat(android.text.format.DateFormat.getBestDateTimePattern(locale, "dMMMMyyyy"), locale)
    private val today = a.getString(R.string.today)
    private val yesterday = a.getString(R.string.yesterday)
    private val k = Calendar.getInstance()
    private val year = k[Calendar.YEAR]
    private val now = k[Calendar.DAY_OF_YEAR]
    private var last = 0
    private var name = ""

    fun of(ms: Long): String {
        k.timeInMillis = ms
        val key = k[Calendar.YEAR] * 1000 + k[Calendar.DAY_OF_YEAR]
        if (key == last) return name
        last = key
        val ago = if (k[Calendar.YEAR] == year) now - k[Calendar.DAY_OF_YEAR] else 999
        name = when { ago == 0 -> today; ago == 1 -> yesterday; k[Calendar.YEAR] == year -> near.format(Date(ms)); else -> far.format(Date(ms)) }
        return name
    }
}
