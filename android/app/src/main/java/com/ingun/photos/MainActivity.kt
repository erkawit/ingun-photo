package com.ingun.photos

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.provider.Settings
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import java.text.SimpleDateFormat
import java.util.Date

/** The gallery: photos by day, albums, tools and search. Also where other apps come to pick a picture. */
class MainActivity : Screen() {
    private enum class Tab(val icon: Int, val label: Int) { PHOTOS(R.drawable.ic_photo, R.string.photos), ALBUMS(R.drawable.ic_album, R.string.albums), CREATE(R.drawable.ic_create, R.string.create) }

    /** A part of the library, opened from the albums. */
    private class Part(val title: String, val empty: String, val bin: Boolean = false, val group: Long = 0, val list: () -> List<Media>)

    private var tab = Tab.PHOTOS
    private var part: Part? = null
    private var searching = false
    private var query = ""
    private var kind = 0

    private lateinit var top: LinearLayout
    private lateinit var content: FrameLayout
    private lateinit var bottom: LinearLayout
    private lateinit var grid: Grid
    private lateinit var search: LinearLayout
    private var room = android.graphics.Rect()

    // What another app wants, if it opened this one to pick something.
    private val picks by lazy { intent.action == Intent.ACTION_PICK || intent.action == Intent.ACTION_GET_CONTENT }
    private val many by lazy { intent.getBooleanExtra(Intent.EXTRA_ALLOW_MULTIPLE, false) }
    private val wants by lazy { (intent.getStringArrayExtra(Intent.EXTRA_MIME_TYPES)?.joinToString(" ") ?: intent.type ?: "") + " " + (intent.data ?: "") }

    private val update: () -> Unit = { fill() }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        top = line().apply { setBackgroundColor(getColor(R.color.back)) }
        bottom = line().apply { setBackgroundColor(getColor(R.color.bar)) }
        content = FrameLayout(this)
        grid = Grid(this) { l, i -> open(l, i) }
        grid.onPick = { bars() }
        grid.single = picks && !many
        search = searchBar()
        val page = column(top, content.apply { layoutParams = row(MATCH_PARENT, 0, 1f) }, bottom)
        setContentView(FrameLayout(this).apply {
            addView(page, box())
            insets { room = it; this@MainActivity.top.setPadding(it.left, it.top, it.right, 0); this@MainActivity.bottom.setPadding(it.left, 0, it.right, it.bottom); content.setPadding(it.left, 0, it.right, 0) }
        })
        state?.let { tab = Tab.values()[it.getInt("tab")] }
        Library.listeners.add(update)
        Groups.listeners.add(update)
        if (picks && many) grid.pick(null)
        bars()
        fill()
        if (!picks) Updater.auto(this)
    }

    override fun onSaveInstanceState(s: Bundle) { super.onSaveInstanceState(s); s.putInt("tab", tab.ordinal) }
    override fun onDestroy() { Library.listeners.remove(update); Groups.listeners.remove(update); super.onDestroy() }

    override fun onStart() {
        super.onStart()
        if (Library.allowed(this)) Library.watch(this)
        fill()
        if (!picks) Updater.resume(this)
    }

    override fun onNewIntent(i: Intent) { super.onNewIntent(i); if (i.getBooleanExtra("trash", false)) openPart(trash()) }

    @Deprecated("Kept so that every version of Android goes back the same way")
    @SuppressLint("MissingSuperCall", "GestureBackNavigation")
    override fun onBackPressed() {
        when {
            grid.picking && !picks -> grid.stop()
            searching -> { searching = false; query = ""; kind = 0; hideKeys(); bars(); fill() }
            part != null -> { part = null; bars(); fill() }
            tab != Tab.PHOTOS -> go(Tab.PHOTOS)
            else -> finish()
        }
    }

    private fun go(t: Tab) {
        if (t == tab && part == null && !searching) { if (t == Tab.PHOTOS) grid.list.scrollToPosition(0); return }
        tab = t; part = null; searching = false; query = ""
        grid.stopQuietly()
        bars(); fill()
    }

    private fun Grid.stopQuietly() { if (picking && !picks) stop() }

    // The bars

    private fun bars() {
        top.removeAllViews()
        bottom.removeAllViews()
        val n = grid.picked.size
        fun title(s: String) = text(s, 20f, true).apply { layoutParams = row(0, WRAP_CONTENT, 1f).apply { marginStart = dp(16) }; maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END; minHeight = dp(56); gravity = Gravity.CENTER_VERTICAL }
        if (searching) { top.addView(search); if (grid.picking) pickBar(n) else tabs(); return }
        if (grid.picking) {
            top.addView(icon(R.drawable.ic_close, R.string.cancel) { if (picks) finish() else grid.stop() })
            top.addView(title(if (n == 0) getString(R.string.choose_items) else resources.getQuantityString(R.plurals.chosen, n, n)))
            top.addView(icon(R.drawable.ic_select_all, R.string.select_all) { grid.all() })
            if (picks) { if (n > 0) top.addView(button(getString(R.string.done)) { give(grid.chosen) }, row(WRAP_CONTENT, dp(40)).apply { marginEnd = dp(12) }) } else pickBar(n)
            return
        }
        val p = part
        if (p != null) {
            top.addView(icon(R.drawable.ic_back, R.string.back) { part = null; bars(); fill() })
            top.addView(title(p.title).apply { (layoutParams as LinearLayout.LayoutParams).marginStart = dp(4) })
            if (p.bin && Library.trash.isNotEmpty()) top.addView(button(getString(R.string.empty_trash), false) { Library.delete(this, Library.trash) { fill() } }, row(WRAP_CONTENT, dp(40)).apply { marginEnd = dp(12) })
            if (p.group != 0L && !picks) top.addView(icon(R.drawable.ic_add, R.string.album_add_photos) { fillGroup(p.group) })
        } else {
            if (picks) top.addView(icon(R.drawable.ic_close, R.string.cancel) { finish() })
            else top.addView(ImageView(this).apply { setImageResource(R.drawable.logo) }, row(dp(34), dp(34)).apply { marginStart = dp(16) })
            top.addView(title(getString(if (picks) R.string.choose_items else R.string.app_name)).apply { (layoutParams as LinearLayout.LayoutParams).marginStart = dp(10) })
        }
        if (part == null && tab == Tab.ALBUMS && !picks) top.addView(icon(R.drawable.ic_add, R.string.new_album) { newGroup() })
        if (part?.bin != true) top.addView(icon(R.drawable.ic_search, R.string.search) { startSearch() })
        if (!picks) top.addView(icon(R.drawable.ic_more, R.string.more) { menu() })
        if (part == null) tabs()
        else bottom.minimumHeight = 0
    }

    private fun tabs() {
        for (t in Tab.values()) {
            if (picks && t == Tab.CREATE) continue
            bottom.addView(tool(t.icon, getString(t.label), t == tab && !searching) { go(t) }.apply { layoutParams = row(0, WRAP_CONTENT, 1f).apply { setMargins(dp(8), dp(6), dp(8), dp(6)) } })
        }
    }

    private fun pickBar(n: Int) {
        val l = grid.chosen
        fun add(id: Int, label: Int, f: () -> Unit) = bottom.addView(tool(id, getString(label)) { if (l.isEmpty()) say(R.string.choose_items) else f() }.apply { alpha = if (n == 0) .4f else 1f; layoutParams = row(0, WRAP_CONTENT, 1f).apply { setMargins(0, dp(6), 0, dp(6)) } })
        val done = { grid.stopQuietly() }
        if (part?.bin == true) {
            add(R.drawable.ic_restore, R.string.restore) { Library.restore(this, l, done) }
            add(R.drawable.ic_delete, R.string.delete_forever) { Library.delete(this, l, done) }
            return
        }
        add(R.drawable.ic_share, R.string.share) { Actions.share(this, l) }
        add(R.drawable.ic_edit, R.string.edit) {
            if (l.size == 1) Actions.edit(this, l[0])
            else startActivity(Intent(this, VideoActivity::class.java).putParcelableArrayListExtra("uris", ArrayList(l.sortedBy { it.taken }.map { it.uri })))
            done()
        }
        add(R.drawable.ic_delete, R.string.delete) { Library.trash(this, l, done) }
        part?.group?.takeIf { it != 0L }?.let { g -> add(R.drawable.ic_close, R.string.album_remove) { Groups.remove(g, l.map { it.id }); done() } }
        add(R.drawable.ic_more, R.string.more) { Actions.more(this, l, done) }
    }

    private fun menu() {
        val s = Sheet(this)
        if (tab == Tab.PHOTOS || part != null) s.item(R.drawable.ic_check, getString(R.string.select)) { grid.pick(null) }
        if (tab == Tab.ALBUMS && part == null) s.item(R.drawable.ic_add, getString(R.string.new_album)) { newGroup() }
        Groups.find(part?.group ?: 0L)?.let { g ->
            s.item(R.drawable.ic_add, getString(R.string.album_add_photos)) { fillGroup(g.id) }
            s.item(R.drawable.ic_rename, getString(R.string.rename)) {
                prompt(getString(R.string.rename), g.name) { n -> if (Groups.clean(n).isNotEmpty()) { Groups.rename(g.id, n); Groups.find(g.id)?.let { openPart(groupPart(it)) } } }
            }
            s.item(R.drawable.ic_delete, getString(R.string.album_delete)) {
                confirm(getString(R.string.album_delete_title, g.name), getString(R.string.album_delete_text), getString(R.string.album_delete)) { Groups.delete(g.id); part = null; bars(); fill() }
            }
        }
        s.item(R.drawable.ic_trash, getString(R.string.trash)) { openPart(trash()) }
        s.item(R.drawable.ic_settings, getString(R.string.settings)) { startActivity(Intent(this, SettingsActivity::class.java)) }
        s.show()
    }

    // The pages

    private fun fill() {
        if (!Library.allowed(this)) return show(welcome())
        val p = part
        when {
            searching -> grid.show(found(), getString(if (query.isBlank() && kind == 0) R.string.search_hint else R.string.nothing_found))
            p != null -> { grid.show(p.list().filter(::fits), p.empty); if (!grid.picking) bars() }
            tab == Tab.PHOTOS -> grid.show(Library.all.filter(::fits), getString(if (Library.loaded) R.string.no_photos else R.string.loading))
            tab == Tab.ALBUMS -> return show(albums())
            else -> return show(create())
        }
        if (grid.parent == null) show(grid)
        content.findViewWithTag<View>("partly")?.let { content.removeView(it) }
        if (Library.partly(this) && part == null && !searching) content.addView(partly(), box(MATCH_PARENT, WRAP_CONTENT, Gravity.BOTTOM))
    }

    private fun fits(m: Media) = !picks || (!wants.contains("image/") && !wants.contains("video/") && !wants.contains("/images/") && !wants.contains("/video/")) ||
        (if (m.video) wants.contains("video/") || wants.contains("/video/") else wants.contains("image/") || wants.contains("/images/"))

    private fun show(v: View) {
        if (v.parent === content && content.childCount == 1) return
        content.removeAllViews()
        content.addView(v, box())
    }

    private fun welcome() = ScrollView(this).apply {
        isFillViewport = true
        addView(column().apply {
            gravity = Gravity.CENTER
            setPadding(dp(32), dp(24), dp(32), dp(24))
            addView(ImageView(context).apply { setImageResource(R.drawable.logo) }, row(dp(128), dp(128)))
            addView(text(getString(R.string.welcome), 22f, true).apply { gravity = Gravity.CENTER; setPadding(0, dp(20), 0, dp(8)) })
            addView(text(getString(R.string.welcome_text), 15f, color = getColor(R.color.faint)).apply { gravity = Gravity.CENTER; setPadding(0, 0, 0, dp(24)) })
            addView(button(getString(R.string.allow)) { askAccess() }, row(WRAP_CONTENT, WRAP_CONTENT))
        })
    }

    private fun askAccess() = permit(*Library.reads) {
        if (Library.allowed(this)) { Library.watch(this); bars(); fill() }
        // Asked twice before: only the system's settings can still allow it.
        else if (!shouldShowRequestPermissionRationale(Library.reads[0])) startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
    }

    private fun partly() = line(
        text(getString(R.string.partly), 14f).apply { layoutParams = row(0, WRAP_CONTENT, 1f) },
        button(getString(R.string.allow_more), false) { askAccess() },
    ).apply { tag = "partly"; setPadding(dp(16), dp(8), dp(12), dp(8)); setBackgroundColor(getColor(R.color.raised)) }

    private fun trash() = Part(getString(R.string.trash), getString(if (Build.VERSION.SDK_INT >= 30) R.string.trash_empty else R.string.trash_none), true) { Library.trash }
    private fun groupPart(g: Group) = Part(g.name, getString(R.string.album_empty), group = g.id) { Groups.find(g.id)?.items?.toSet()?.let { ids -> Library.all.filter { it.id in ids } } ?: emptyList() }

    /** A new album of the person's own: a name, then the photos for it, which can also come later. */
    private fun newGroup() = prompt(getString(R.string.new_album), "") { n ->
        if (Groups.clean(n).isEmpty()) return@prompt
        val g = Groups.create(n)
        openPart(groupPart(g))
        fillGroup(g.id)
    }

    /** Chooses photos and videos for an album; they stay where they are. */
    private fun fillGroup(id: Long) = pickOwn("*/*", true) { l ->
        val ids = l.mapNotNull { Library.find(this, it)?.id }
        if (ids.isEmpty()) return@pickOwn
        Groups.add(id, ids)
        Groups.find(id)?.let { say(getString(R.string.added_to, it.name)) }
    }

    private fun openPart(p: Part) { grid.stopQuietly(); part = p; searching = false; bars(); fill(); grid.list.scrollToPosition(0) }

    private fun albums(): View {
        val l = Library.all.filter(::fits)
        val none = getString(R.string.no_photos)
        val body = column().apply { setPadding(dp(10), dp(4), dp(10), dp(20)) }
        val columns = (resources.configuration.screenWidthDp / 170).coerceIn(2, 6)
        fun rows(cards: List<View>) = cards.chunked(columns).forEach { r ->
            body.addView(line().apply { gravity = Gravity.TOP; r.forEach { addView(it, row(0, WRAP_CONTENT, 1f)) }; repeat(columns - r.size) { addView(View(context), row(0, 1, 1f)) } })
        }
        fun card(name: String, items: List<Media>, icon: Int = 0, p: Part?) = column().apply {
            setPadding(dp(6), dp(6), dp(6), dp(10))
            touch(radius = 14)
            addView(object : FrameLayout(context) { override fun onMeasure(w: Int, h: Int) = super.onMeasure(w, View.MeasureSpec.makeMeasureSpec(View.MeasureSpec.getSize(w) * 3 / 4, View.MeasureSpec.EXACTLY)) }.apply {
                clipToOutline = true
                background = shape(getColor(R.color.raised), dp(12).toFloat())
                val m = items.firstOrNull()
                if (m != null) addView(ImageView(context).apply { scaleType = ImageView.ScaleType.CENTER_CROP; Thumbs.into(this, m, 400) }, box())
                if (icon != 0) addView(ImageView(context).apply { setImageResource(icon); setColorFilter(if (m == null) getColor(R.color.faint) else -1); background = if (m == null) null else shape(0x66000000, 99f); setPadding(dp(6), dp(6), dp(6), dp(6)) },
                    box(dp(36), dp(36), if (m == null) Gravity.CENTER else Gravity.BOTTOM or Gravity.START).apply { if (m != null) setMargins(dp(8), 0, 0, dp(8)) })
            })
            addView(text(name, 15f, true).apply { maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END; setPadding(dp(4), dp(8), dp(4), 0) })
            addView(text(if (p == null) " " else "${items.size}", 13f, color = getColor(R.color.faint)).apply { setPadding(dp(4), 0, dp(4), 0) })
            contentDescription = if (p == null) name else "$name, ${items.size}"
            setOnClickListener { if (p == null) newGroup() else openPart(p) }
        }
        fun quick(name: Int, icon: Int, f: (Media) -> Boolean) = getString(name).let { n -> card(n, l.filter(f), icon, Part(n, none) { Library.all.filter(f) }) }
        val fast = ArrayList<View>()
        fast.add(quick(R.string.favorites, R.drawable.ic_heart_on) { it.favorite })
        if (l.any { it.video }) fast.add(quick(R.string.videos, R.drawable.ic_film) { it.video })
        if (!picks) fast.add(getString(R.string.trash).let { card(it, Library.trash, R.drawable.ic_trash, trash()) })
        rows(fast)
        // The person's own albums, which only group pictures.
        val own = ArrayList<View>()
        if (!picks) own.add(card(getString(R.string.new_album), emptyList(), R.drawable.ic_add, null))
        val byId = l.associateBy { it.id }
        for (g in Groups.all) {
            val items = g.items.mapNotNull { byId[it] }.sortedByDescending { it.taken }
            if (picks && items.isEmpty()) continue
            own.add(card(g.name, items, R.drawable.ic_album, groupPart(g)))
        }
        if (own.isNotEmpty()) { body.addView(text(getString(R.string.my_albums), 16f, true).apply { setPadding(dp(8), dp(16), dp(8), dp(6)) }); rows(own) }
        body.addView(text(getString(R.string.on_device), 16f, true).apply { setPadding(dp(8), dp(16), dp(8), dp(6)) })
        rows(Library.albums.mapNotNull { al -> al.items.filter(::fits).takeIf { it.isNotEmpty() }?.let { card(al.name, it, 0, Part(al.name, none) { Library.all.filter { m -> m.bucket == al.id } }) } })
        val y = (content.getChildAt(0) as? ScrollView)?.takeIf { it.tag == "albums" }?.scrollY ?: 0
        return ScrollView(this).apply { tag = "albums"; addView(body); if (y > 0) post { scrollTo(0, y) } }
    }

    private fun create(): View {
        fun card(icon: Int, name: Int, detail: Int, f: () -> Unit) = line(
            ImageView(this).apply { setImageResource(icon); setColorFilter(getColor(R.color.accent)); background = shape(getColor(R.color.accent_soft), dp(14).toFloat()); setPadding(dp(12), dp(12), dp(12), dp(12)); layoutParams = row(dp(48), dp(48)).apply { marginEnd = dp(16) } },
            column(text(getString(name), 16f, true), text(getString(detail), 13f, color = getColor(R.color.faint))).apply { layoutParams = row(0, WRAP_CONTENT, 1f) },
        ).apply {
            setPadding(dp(14), dp(14), dp(14), dp(14))
            touch(getColor(R.color.raised), 16)
            setOnClickListener { f() }
            layoutParams = row().apply { setMargins(dp(14), dp(6), dp(14), dp(6)) }
        }
        return ScrollView(this).apply {
            tag = "create"
            addView(column(
                card(R.drawable.ic_edit, R.string.photo_editor, R.string.photo_editor_text) { pickOwn("image/*", false) { startActivity(Intent(context, EditorActivity::class.java).setDataAndType(it[0], "image/*")) } },
                card(R.drawable.ic_film, R.string.video_editor, R.string.video_editor_text) { pickOwn("*/*", true) { startActivity(Intent(context, VideoActivity::class.java).putParcelableArrayListExtra("uris", ArrayList(it))) } },
                card(R.drawable.ic_collage, R.string.collage, R.string.collage_text) { pickOwn("image/*", true) { if (it.size in 2..9) startActivity(Intent(context, CollageActivity::class.java).putParcelableArrayListExtra("uris", ArrayList(it))) else say(R.string.collage_count) } },
                card(R.drawable.ic_copy, R.string.duplicates, R.string.duplicates_text) { duplicates() },
            ).apply { setPadding(0, dp(6), 0, dp(20)) })
        }
    }

    private fun pickOwn(type: String, several: Boolean, then: (List<Uri>) -> Unit) = pick(this, type, several, then)

    private fun duplicates() {
        val busy = Busy(this, getString(R.string.comparing))
        later({ Library.copies(this) { _, _ -> } }) { r ->
            busy.dismiss()
            val ids = r.getOrDefault(emptyList()).map { it.id }
            if (ids.isEmpty()) return@later say(R.string.no_duplicates)
            val size = r.getOrThrow().sumOf { it.size }
            openPart(Part(getString(R.string.duplicates), getString(R.string.no_duplicates)) { val s = ids.toSet(); Library.all.filter { it.id in s } })
            say(getString(R.string.duplicates_found, ids.size, sizeText(this, size)))
        }
    }

    // Search

    private fun searchBar(): LinearLayout {
        val chips = line().apply { setPadding(dp(14), 0, dp(14), dp(8)) }
        val names = listOf(R.string.all, R.string.photos, R.string.videos, R.string.favorites, R.string.screenshots, R.string.moving, R.string.large)
        fun fillChips() {
            chips.removeAllViews()
            names.forEachIndexed { i, n -> chips.addView(chip(getString(n), i == kind) { kind = i; fillChips(); fill() }) }
        }
        val field = EditText(this).apply {
            id = View.generateViewId()
            hint = getString(R.string.search_hint)
            typeface = Fonts.regular
            textSize = 16f
            setTextColor(getColor(R.color.ink)); setHintTextColor(getColor(R.color.faint))
            background = null
            inputType = InputType.TYPE_CLASS_TEXT
            imeOptions = EditorInfo.IME_ACTION_SEARCH or EditorInfo.IME_FLAG_NO_EXTRACT_UI
            setOnEditorActionListener { _, _, _ -> hideKeys(); true }
            addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(s: CharSequence, a: Int, b: Int, c: Int) = Unit
                override fun onTextChanged(s: CharSequence, a: Int, b: Int, c: Int) = Unit
                override fun afterTextChanged(s: Editable) { query = s.toString(); if (searching) fill() }
            })
            tag = "field"
        }
        return column(
            line(icon(R.drawable.ic_back, R.string.back) { @Suppress("DEPRECATION") onBackPressed() }, field.apply { layoutParams = row(0, dp(56), 1f) }, icon(R.drawable.ic_close, R.string.clear) { field.setText("") }),
            strip().apply { removeAllViews(); addView(chips) },
        ).apply { layoutParams = row(0, WRAP_CONTENT, 1f); tag = Runnable { fillChips() } }
    }

    private fun startSearch() {
        searching = true; query = ""; kind = 0; part = null
        (search.tag as Runnable).run()
        val f = search.findViewWithTag<EditText>("field")
        f.setText("")
        bars(); fill()
        f.requestFocus()
        f.postDelayed({ getSystemService(InputMethodManager::class.java).showSoftInput(f, 0) }, 100)
    }

    private fun hideKeys() { getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(content.windowToken, 0) }

    /** Every word has to be in the name, the album or the date, in the person's language or as 2026-12-28. */
    private fun found(): List<Media> {
        val words = query.lowercase().split(' ').filter { it.isNotBlank() }
        val date = SimpleDateFormat("EEEE d LLLL MMM yyyy yyyy-MM-dd", resources.configuration.locales[0])
        val dates = HashMap<Long, String>()
        val byKind = Library.all.filter(::fits).filter {
            when (kind) { 1 -> !it.video; 2 -> it.video; 3 -> it.favorite; 4 -> it.screenshot; 5 -> it.moving; 6 -> it.size > 20L shl 20; else -> true }
        }
        val hits = if (words.isEmpty()) byKind else byKind.filter { m ->
            val day = dates.getOrPut(m.taken / 3_600_000) { date.format(Date(m.taken)).lowercase() }
            words.all { it in m.name.lowercase() || it in m.album.lowercase() || it in day }
        }
        return if (words.isEmpty() && kind == 0) emptyList() else if (kind == 6) hits.sortedByDescending { it.size } else hits
    }

    // Opening and giving

    private fun open(l: List<Media>, i: Int) {
        if (picks) return give(listOf(l[i]))
        if (searching) hideKeys()
        ViewerActivity.shown = l
        ask(Intent(this, ViewerActivity::class.java).putExtra("at", i).putExtra("bin", part?.bin == true)) { _, d -> d?.getLongExtra("id", 0)?.let { id -> grid.reveal(grid.items.indexOfFirst { it.id == id }) } }
    }

    private fun give(l: List<Media>) {
        if (l.isEmpty()) return
        val i = Intent().addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        i.setDataAndType(l[0].uri, l[0].mime)
        if (many) i.clipData = ClipData.newRawUri(null, l[0].uri).apply { l.drop(1).forEach { addItem(ClipData.Item(it.uri)) } }
        setResult(RESULT_OK, i)
        finish()
    }

    companion object {
        /** Picks pictures with this same gallery. */
        fun pick(a: Screen, type: String, several: Boolean, then: (List<Uri>) -> Unit) {
            val i = Intent(a, MainActivity::class.java).setAction(Intent.ACTION_GET_CONTENT).setType(type).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, several)
            a.ask(i) { r, d ->
                if (r != RESULT_OK || d == null) return@ask
                val c = d.clipData
                val l = if (c != null) (0 until c.itemCount).map { c.getItemAt(it).uri } else listOfNotNull(d.data)
                if (l.isNotEmpty()) then(l)
            }
        }
    }
}
