package com.ingun.photos

import android.app.Activity
import android.app.AlertDialog
import android.app.Dialog
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.Window
import android.view.WindowInsets
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

val main = Handler(Looper.getMainLooper())
/** Reading the library, saving, and other single jobs. */
val work: ExecutorService = Executors.newFixedThreadPool(2)

fun Context.dp(x: Number): Int = Math.round(x.toFloat() * resources.displayMetrics.density)
fun View.dp(x: Number): Int = context.dp(x)
fun Context.say(text: String) = Toast.makeText(applicationContext, text, Toast.LENGTH_LONG).show()
fun Context.say(id: Int) = say(getString(id))
val Context.night get() = resources.configuration.uiMode and 0x30 == 0x20

/** Runs [job] away from the screen, then [done] with what it gave, unless the screen has closed. */
fun <T> Activity.later(job: () -> T, done: (Result<T>) -> Unit) = work.execute {
    val r = runCatching(job)
    main.post { if (!isDestroyed) done(r) }
}

object Fonts {
    lateinit var regular: Typeface
    lateinit var bold: Typeface
    fun load(c: Context) {
        regular = c.resources.getFont(R.font.anuphan)
        bold = c.resources.getFont(R.font.anuphan_semibold)
    }
}

/** Every screen: its language, theme, colours and the space for the system's bars. */
abstract class Screen : Activity() {
    private var look = ""
    private val results = HashMap<Int, (Int, Intent?) -> Unit>()
    private val answers = HashMap<Int, (Boolean) -> Unit>()
    private var next = 100

    override fun attachBaseContext(base: Context) = super.attachBaseContext(Prefs.wrap(base))

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        look = Prefs.look(this)
        window.setBackgroundDrawable(ColorDrawable(getColor(R.color.back)))
        lightBars(!night)
    }

    override fun onResume() {
        super.onResume()
        if (look != Prefs.look(this) && restyles) recreate()
    }

    /** Whether a new language or theme may start the screen over. An editor would lose its work. */
    open val restyles get() = true

    fun lightBars(light: Boolean) {
        val flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        val v = window.decorView
        @Suppress("DEPRECATION")
        v.systemUiVisibility = v.systemUiVisibility and flags.inv() or (if (light) flags else 0) or
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
        @Suppress("DEPRECATION")
        if (Build.VERSION.SDK_INT < 35) { window.statusBarColor = 0; window.navigationBarColor = 0 }
        if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
    }

    fun ask(i: Intent, then: (Int, Intent?) -> Unit) {
        val code = next++
        results[code] = then
        try { startActivityForResult(i, code) } catch (_: Exception) { results.remove(code); say(R.string.no_app) }
    }

    /** The system's own question, such as whether files may go to the trash. */
    fun ask(p: android.app.PendingIntent, then: (Boolean) -> Unit) {
        val code = next++
        results[code] = { r, _ -> then(r == RESULT_OK) }
        startIntentSenderForResult(p.intentSender, code, null, 0, 0, 0)
    }

    fun permit(vararg names: String, then: (Boolean) -> Unit) {
        val code = next++
        answers[code] = then
        requestPermissions(names, code)
    }

    @Deprecated("The only one that needs no extra library")
    override fun onActivityResult(code: Int, result: Int, data: Intent?) { results.remove(code)?.invoke(result, data) }
    override fun onRequestPermissionsResult(code: Int, names: Array<String>, r: IntArray) { answers.remove(code)?.invoke(r.isNotEmpty() && r.any { it == 0 }) }
}

/** Calls [f] with the space that the system's bars, a notch and the keyboard take. */
fun View.insets(f: (Rect) -> Unit) {
    setOnApplyWindowInsetsListener { _, i ->
        f(if (Build.VERSION.SDK_INT >= 30) i.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()).let { Rect(it.left, it.top, it.right, it.bottom) }
        else @Suppress("DEPRECATION") Rect(i.systemWindowInsetLeft, i.systemWindowInsetTop, i.systemWindowInsetRight, i.systemWindowInsetBottom))
        i
    }
    requestApplyInsets()
}

fun box(w: Int = MATCH_PARENT, h: Int = MATCH_PARENT, gravity: Int = Gravity.TOP or Gravity.START) = FrameLayout.LayoutParams(w, h, gravity)
fun row(w: Int = MATCH_PARENT, h: Int = WRAP_CONTENT, weight: Float = 0f) = LinearLayout.LayoutParams(w, h, weight)

fun shape(color: Int, radius: Float, line: Int = 0, width: Int = 0) = GradientDrawable().apply { setColor(color); cornerRadius = radius; if (width > 0) setStroke(width, line) }

fun View.touch(color: Int = 0, radius: Number = 12, line: Int = 0) = apply {
    val r = dp(radius).toFloat()
    background = RippleDrawable(ColorStateList.valueOf(context.getColor(R.color.press)), if (color != 0 || line != 0) shape(color, r, line, if (line != 0) dp(1) else 0) else null, shape(Color.WHITE, r))
}

fun Context.column(vararg views: View) = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; views.forEach { addView(it, it.layoutParams ?: row()) } }
fun Context.line(vararg views: View) = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL; views.forEach { addView(it, it.layoutParams ?: row(WRAP_CONTENT)) } }

fun Context.text(s: CharSequence, size: Float = 15f, bold: Boolean = false, color: Int = getColor(R.color.ink)) = TextView(this).apply {
    text = s
    textSize = size
    typeface = if (bold) Fonts.bold else Fonts.regular
    setTextColor(color)
}

fun Context.icon(id: Int, label: Int, tint: Int = getColor(R.color.ink), size: Int = 48, onClick: (View) -> Unit) = ImageView(this).apply {
    setImageResource(id)
    imageTintList = ColorStateList.valueOf(tint)
    scaleType = ImageView.ScaleType.CENTER_INSIDE
    val p = (dp(size) - dp(24)) / 2
    setPadding(p, p, p, p)
    touch(radius = size / 2)
    if (label != 0) { contentDescription = context.getString(label); tooltipText = contentDescription }
    setOnClickListener(onClick)
    layoutParams = row(dp(size), dp(size))
}

/** A tool: a picture with its name below. */
fun Context.tool(id: Int, label: String, on: Boolean = false, onClick: (View) -> Unit): LinearLayout {
    val c = getColor(if (on) R.color.accent else R.color.ink)
    return column(
        ImageView(this).apply { setImageResource(id); imageTintList = ColorStateList.valueOf(c); layoutParams = row(dp(24), dp(24)) },
        text(label, 12f, color = c).apply { gravity = Gravity.CENTER; maxLines = 1; ellipsize = TextUtils.TruncateAt.END; setPadding(0, dp(4), 0, 0) },
    ).apply {
        gravity = Gravity.CENTER
        setPadding(dp(6), dp(8), dp(6), dp(8))
        minimumWidth = dp(68)
        touch(if (on) getColor(R.color.accent_soft) else 0)
        contentDescription = label
        isSelected = on
        setOnClickListener(onClick)
        layoutParams = row(WRAP_CONTENT, WRAP_CONTENT)
    }
}

fun Context.button(label: String, filled: Boolean = true, onClick: (View) -> Unit) = text(label, 15f, true, getColor(if (filled) R.color.on_accent else R.color.accent)).apply {
    gravity = Gravity.CENTER
    minHeight = dp(44)
    setPadding(dp(18), dp(8), dp(18), dp(8))
    touch(if (filled) getColor(R.color.accent) else 0, 22, if (filled) 0 else getColor(R.color.line))
    setOnClickListener(onClick)
}

fun Context.chip(label: String, on: Boolean, onClick: (View) -> Unit) = text(label, 14f, on, getColor(if (on) R.color.on_accent else R.color.ink)).apply {
    gravity = Gravity.CENTER
    minHeight = dp(36)
    setPadding(dp(14), dp(4), dp(14), dp(4))
    touch(getColor(if (on) R.color.accent else R.color.raised), 18)
    isSelected = on
    setOnClickListener(onClick)
    layoutParams = row(WRAP_CONTENT, WRAP_CONTENT).apply { marginEnd = dp(8) }
}

/** Things side by side that scroll when there are too many. */
fun Context.strip(vararg views: View) = HorizontalScrollView(this).apply {
    isHorizontalScrollBarEnabled = false
    isFillViewport = true
    addView(line(*views).apply { gravity = Gravity.CENTER; setPadding(dp(10), 0, dp(10), 0) })
}

/** A slider with its name and value. [live] is called while it moves, [end] when it is let go. A tap on the name puts it back to [zero]. */
fun Context.slider(label: String, from: Int, to: Int, value: Int, zero: Int = 0, unit: String = "", end: () -> Unit = {}, say: (Int) -> String = { "$it$unit" }, live: (Int) -> Unit): LinearLayout {
    val number = text(say(value), 14f, color = getColor(R.color.faint)).apply { gravity = Gravity.END; minWidth = dp(48) }
    val bar = SeekBar(this).apply {
        max = to - from
        progress = value - from
        contentDescription = label
        progressTintList = ColorStateList.valueOf(getColor(R.color.accent))
        thumbTintList = progressTintList
        setPadding(dp(16), dp(10), dp(16), dp(10))
        setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(b: SeekBar, p: Int, user: Boolean) { number.text = say(p + from); live(p + from); if (!user) end() }
            override fun onStartTrackingTouch(b: SeekBar) = b.parent.requestDisallowInterceptTouchEvent(true)
            override fun onStopTrackingTouch(b: SeekBar) = end()
        })
    }
    val name = text(label, 14f).apply {
        layoutParams = row(0, WRAP_CONTENT, 1f)
        setPadding(0, dp(6), 0, dp(2))
        setOnClickListener { bar.progress = zero - from }
    }
    return column(line(name, number).apply { setPadding(dp(18), 0, dp(18), 0) }, bar)
}

/** A sheet from the bottom edge. */
class Sheet(private val a: Activity, title: String? = null) : Dialog(a) {
    val body = a.column()
    private val outer: LinearLayout

    init {
        requestWindowFeature(Window.FEATURE_NO_TITLE)
        outer = a.column()
        outer.background = shape(a.getColor(R.color.sheet), a.dp(20).toFloat())
        outer.addView(View(a).apply { background = shape(a.getColor(R.color.line), 99f) }, row(a.dp(36), a.dp(4)).apply { gravity = Gravity.CENTER; topMargin = a.dp(10); bottomMargin = a.dp(6) })
        if (title != null) outer.addView(a.text(title, 18f, true).apply { setPadding(a.dp(20), a.dp(8), a.dp(20), a.dp(8)) })
        body.setPadding(0, 0, 0, a.dp(12))
        outer.addView(ScrollView(a).apply { addView(body) }, row(MATCH_PARENT, 0, 1f).apply { height = WRAP_CONTENT })
        setContentView(FrameLayout(a).apply {
            addView(outer, box(minOf(a.dp(560), a.resources.displayMetrics.widthPixels), WRAP_CONTENT, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL))
            setOnClickListener { cancel() }
            outer.isClickable = true
            insets { outer.setPadding(0, 0, 0, it.bottom); setPadding(0, it.top, 0, 0) }
        })
        window!!.apply {
            setBackgroundDrawable(ColorDrawable(0))
            setLayout(MATCH_PARENT, MATCH_PARENT)
            setWindowAnimations(R.style.Slide)
            setDimAmount(.35f)
            clearFlags(android.view.WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION)
            addFlags(android.view.WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS)
            // The sheet itself goes on below the navigation bar.
            @Suppress("DEPRECATION")
            decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
                (if (a.night) 0 else View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR)
            @Suppress("DEPRECATION")
            if (Build.VERSION.SDK_INT < 35) { statusBarColor = 0; navigationBarColor = 0 }
            if (Build.VERSION.SDK_INT >= 29) isNavigationBarContrastEnforced = false
        }
    }

    fun item(icon: Int, label: String, detail: String? = null, onClick: () -> Unit) = apply {
        body.addView(a.line(
            ImageView(a).apply { setImageResource(icon); imageTintList = ColorStateList.valueOf(a.getColor(R.color.ink)); layoutParams = row(a.dp(24), a.dp(24)).apply { marginEnd = a.dp(18) } },
            a.column(a.text(label, 16f)).apply { if (detail != null) addView(a.text(detail, 13f, color = a.getColor(R.color.faint))); layoutParams = row(0, WRAP_CONTENT, 1f) },
        ).apply {
            minimumHeight = a.dp(52)
            setPadding(a.dp(20), a.dp(8), a.dp(20), a.dp(8))
            touch(radius = 0)
            setOnClickListener { dismiss(); onClick() }
        })
    }

    fun pad(v: View) = apply { body.addView(v, row().apply { setMargins(a.dp(20), a.dp(6), a.dp(20), a.dp(6)) }) }
}

/** One of several, with a dot at the one in use. */
fun Activity.choose(title: String, options: List<String>, now: Int, pick: (Int) -> Unit) {
    val s = Sheet(this, title)
    options.forEachIndexed { i, o -> s.item(if (i == now) R.drawable.ic_radio_on else R.drawable.ic_radio_off, o) { pick(i) } }
    s.show()
}

fun Activity.confirm(title: String, message: String?, yes: String, no: String = getString(R.string.cancel), onNo: () -> Unit = {}, onYes: () -> Unit) {
    AlertDialog.Builder(this).setTitle(title).setMessage(message).setPositiveButton(yes) { _, _ -> onYes() }.setNegativeButton(no) { _, _ -> onNo() }.show()
}

fun Activity.prompt(title: String, value: String, lines: Boolean = false, onYes: (String) -> Unit) {
    val e = EditText(this).apply {
        setText(value)
        setSelection(value.length)
        typeface = Fonts.regular
        isSingleLine = !lines
        if (lines) maxLines = 5
        requestFocus()
    }
    val d = AlertDialog.Builder(this).setTitle(title).setView(FrameLayout(this).apply { addView(e); setPadding(dp(20), dp(8), dp(20), 0) })
        .setPositiveButton(R.string.ok) { _, _ -> onYes(e.text.toString()) }.setNegativeButton(R.string.cancel, null).create()
    @Suppress("DEPRECATION")
    d.window?.setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE or android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
    d.show()
}

/** Covers the screen while something is being done that must not be disturbed. */
class Busy(a: Activity, message: String) : Dialog(a) {
    init {
        requestWindowFeature(Window.FEATURE_NO_TITLE)
        setCancelable(false)
        setContentView(a.line(android.widget.ProgressBar(a), a.text(message, 15f).apply { setPadding(a.dp(16), 0, 0, 0) }).apply {
            setPadding(a.dp(24), a.dp(20), a.dp(28), a.dp(20))
            background = shape(a.getColor(R.color.sheet), a.dp(16).toFloat())
        })
        window!!.setBackgroundDrawable(ColorDrawable(0))
        show()
    }
}

/** A swatch for each colour; the last one opens three sliders for any other. */
fun Activity.colors(now: Int, none: Boolean, pick: (Int) -> Unit): View {
    val all = listOf(-1, 0xFF000000.toInt(), 0xFF8A93A6.toInt(), 0xFFFF3B4E.toInt(), 0xFFFF8A1F.toInt(), 0xFFFFCC1F.toInt(), 0xFF35D07F.toInt(), 0xFF2FB9E8.toInt(), 0xFF2F80FF.toInt(), 0xFFA05CE6.toInt(), 0xFFFF4FA0.toInt(), 0xFF7A4B2A.toInt())
    fun dot(c: Int, on: Boolean, f: (View) -> Unit) = View(this).apply {
        background = shape(c, 99f, getColor(if (on) R.color.accent else R.color.line), dp(if (on) 3 else 1))
        setOnClickListener(f)
        contentDescription = "#%06X".format(c and 0xFFFFFF)
        layoutParams = row(dp(34), dp(34)).apply { setMargins(dp(5), dp(6), dp(5), dp(6)) }
    }
    val views = ArrayList<View>()
    if (none) views.add(icon(R.drawable.ic_block, R.string.none, getColor(if (now == 0) R.color.accent else R.color.faint), 40) { pick(0) })
    all.forEach { c -> views.add(dot(c, c == now) { pick(c) }) }
    views.add(icon(R.drawable.ic_palette, R.string.other_color, size = 40) {
        var c = if (now == 0) -1 else now
        val hsv = FloatArray(3).also { Color.colorToHSV(c, it) }
        val s = Sheet(this, getString(R.string.other_color))
        val shown = View(this)
        fun show() { c = Color.HSVToColor(hsv); shown.background = shape(c, dp(12).toFloat(), getColor(R.color.line), dp(1)) }
        show()
        s.body.addView(shown, row(MATCH_PARENT, dp(56)).apply { setMargins(dp(20), dp(8), dp(20), dp(8)) })
        s.body.addView(slider(getString(R.string.hue), 0, 360, hsv[0].toInt()) { hsv[0] = it.toFloat(); show() })
        s.body.addView(slider(getString(R.string.saturation), 0, 100, (hsv[1] * 100).toInt()) { hsv[1] = it / 100f; show() })
        s.body.addView(slider(getString(R.string.brightness), 0, 100, (hsv[2] * 100).toInt()) { hsv[2] = it / 100f; show() })
        s.pad(button(getString(R.string.done)) { s.dismiss(); pick(c) })
        s.show()
    })
    return strip(*views.toTypedArray())
}

fun sizeText(c: Context, bytes: Long): String = android.text.format.Formatter.formatShortFileSize(c, bytes)
fun timeText(ms: Long): String { val s = ms / 1000; return if (s >= 3600) "%d:%02d:%02d".format(s / 3600, s / 60 % 60, s % 60) else "%d:%02d".format(s / 60, s % 60) }
