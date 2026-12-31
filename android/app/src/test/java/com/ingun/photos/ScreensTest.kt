package com.ingun.photos

import android.app.Activity
import android.app.Application
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Intent
import android.database.Cursor
import android.database.MatrixCursor
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowDialog
import java.io.File

/** Opens the screens without a phone, uses them, and saves pictures of them in shots/screens. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "th-w400dp-h860dp-xhdpi")
class ScreensTest {
    /** Stands in for Android's list of pictures. */
    class Phone : ContentProvider() {
        class Item(val id: Long, val file: File, val album: String, val taken: Long, val video: Boolean = false)
        override fun onCreate() = true
        override fun getType(u: Uri) = items.find { "${it.id}" == u.lastPathSegment }?.let { if (it.video) "video/mp4" else "image/webp" }
        override fun insert(u: Uri, v: ContentValues?): Uri {
            val f = File.createTempFile("new", ".jpg")
            items.add(Item(900L + items.size, f, "IngUn Photos", 1_798_000_000_000))
            added.add(v!!.getAsString("_display_name") to f)
            return Uri.withAppendedPath(u, "${items.last().id}")
        }
        override fun update(u: Uri, v: ContentValues?, w: String?, a: Array<String>?) = 1
        override fun delete(u: Uri, w: String?, a: Array<String>?) = 1
        override fun openFile(u: Uri, mode: String) = ParcelFileDescriptor.open(items.first { "${it.id}" == u.lastPathSegment }.file, ParcelFileDescriptor.parseMode(mode))
        override fun query(u: Uri, cols: Array<String>?, w: String?, a: Array<String>?, s: String?): Cursor {
            val c = cols ?: arrayOf("_id")
            return MatrixCursor(c).apply {
                for (i in items) if (u.lastPathSegment == "file" || u.lastPathSegment == "${i.id}") addRow(c.map {
                    when (it) {
                        "_id" -> i.id; "media_type" -> if (i.video) 3 else 1; "_display_name" -> i.file.name; "_data" -> "/storage/emulated/0/Pictures/${i.album}/${i.file.name}"
                        "bucket_id" -> i.album.hashCode(); "bucket_display_name" -> i.album; "datetaken" -> i.taken; "date_modified" -> i.taken / 1000; "_size" -> i.file.length()
                        "width" -> 800; "height" -> 600; "duration" -> if (i.video) 6000 else 0; "mime_type" -> if (i.video) "video/mp4" else "image/webp"; else -> 0
                    }
                })
            }
        }
    }

    companion object {
        val items = ArrayList<Phone.Item>()
        val added = ArrayList<Pair<String, File>>()
        const val DAY = 86_400_000L
    }

    private val app get() = RuntimeEnvironment.getApplication()
    private val shots = File(System.getProperty("shots")!!)

    @Before
    fun phone() {
        items.clear(); added.clear()
        // Robolectric's native code has to meet buffers on this thread first, or it stops when another thread uses one.
        Bitmap.createBitmap(2, 2, Bitmap.Config.RGB_565).copyPixelsToBuffer(java.nio.ShortBuffer.allocate(4))
        val food = setOf("burger", "market", "produce")
        File("../../website/img/photos").listFiles()!!.sorted().forEachIndexed { i, f ->
            items.add(Phone.Item(i + 1L, f, if (f.nameWithoutExtension in food) "Food" else "Travel", System.currentTimeMillis() - i / 6 * DAY))
        }
        Robolectric.buildContentProvider(Phone::class.java).create("media")
        shadowOf(app as Application).grantPermissions(*Library.reads)
        Groups.reload()
        Library.load(app)
        settle()
    }

    private fun settle(ms: Long = 900) { repeat((ms / 100).toInt()) { Thread.sleep(100); shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(100)) } }

    private fun all(v: View): List<View> = listOf(v) + if (v is ViewGroup) (0 until v.childCount).flatMap { all(v.getChildAt(it)) } else emptyList()
    private fun roots(a: Activity) = listOfNotNull(ShadowDialog.getLatestDialog()?.takeIf { it.isShowing }?.window?.decorView, a.window.decorView)

    private fun Activity.find(s: String): View? = roots(this).firstNotNullOfOrNull { r -> all(r).filter { it.isShown }.let { l -> l.find { (it as? TextView)?.text?.toString() == s || it.contentDescription?.toString() == s } ?: l.find { it.contentDescription?.contains(s) == true || (it as? TextView)?.text?.contains(s) == true } } }

    private fun Activity.tap(id: Int) = tap(getString(id))
    private fun Activity.tap(s: String) {
        var v: View? = find(s)
        assertNotNull("Not on the screen: $s. There is: " + roots(this).flatMap(::all).mapNotNull { (it as? TextView)?.text ?: it.contentDescription }, v)
        while (v != null && !v.hasOnClickListeners()) v = v.parent as? View
        v!!.performClick()
        settle()
    }

    private fun Activity.shot(name: String) {
        settle()
        val d = window.decorView
        val b = Bitmap.createBitmap(d.width, d.height, Bitmap.Config.ARGB_8888)
        val c = Canvas(b)
        d.draw(c)
        ShadowDialog.getLatestDialog()?.takeIf { it.isShowing }?.window?.let { w ->
            c.drawColor(0x66000000)
            val v = w.decorView
            c.translate(((d.width - v.width) / 2).toFloat(), if (w.attributes.gravity and 0x70 == 0x50) (d.height - v.height).toFloat() else (d.height - v.height) / 2f)
            v.draw(c)
        }
        shots.mkdirs()
        File(shots, "$name.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private inline fun <reified T : Activity> open(i: Intent = Intent()) = Robolectric.buildActivity(T::class.java, i).setup().get().also { settle(1500) }
    private fun picture(id: Int, action: String) = Intent(action).setDataAndType(Uri.parse("content://media/external/images/media/$id"), "image/webp")

    private fun gallery(tag: String) {
        val a = open<MainActivity>()
        a.shot("photos-$tag")
        a.tap(R.string.albums); a.shot("albums-$tag")
        a.tap("Travel"); a.shot("album-$tag")
        a.tap(R.string.back)
        a.tap(R.string.create); a.shot("create-$tag")
        a.tap(R.string.more); a.shot("menu-$tag")
        a.tap(R.string.trash); a.shot("trash-$tag")
        val s = open<SettingsActivity>()
        s.shot("settings-$tag")
    }

    @Test fun galleryLight() = gallery("light")
    @Test @Config(qualifiers = "+night") fun galleryDark() = gallery("dark")
    @Test @Config(sdk = [28]) fun galleryAndroid9() = gallery("android9")

    private fun viewer(tag: String) {
        val a = open<ViewerActivity>(picture(12, Intent.ACTION_VIEW))
        a.shot("viewer-$tag")
        a.tap(R.string.details); a.shot("details-$tag")
    }

    @Test fun viewerLight() = viewer("light")
    @Test @Config(qualifiers = "+night") fun viewerDark() = viewer("dark")

    private fun editor(tag: String) {
        val a = open<EditorActivity>(picture(13, Intent.ACTION_EDIT))
        a.shot("editor-$tag")
        for ((n, id) in listOf("crop" to R.string.crop, "adjust" to R.string.adjust, "filters" to R.string.filters, "draw" to R.string.draw, "text" to R.string.text, "stickers" to R.string.stickers, "mosaic" to R.string.hide, "heal" to R.string.heal, "border" to R.string.border)) {
            a.tap(id); a.shot("editor-$n-$tag")
        }
    }

    @Test fun editorLight() = editor("light")
    @Test @Config(qualifiers = "+night") fun editorDark() = editor("dark")

    @Test fun editsAreSaved() {
        val a = open<EditorActivity>(picture(13, Intent.ACTION_SEND))
        a.tap(R.string.crop); a.tap("1:1")
        a.tap(R.string.filters); a.tap(R.string.filter_mono); a.shot("editor-mono")
        a.tap(R.string.save); a.shot("editor-save")
        a.tap(R.string.save_copy); settle(3000); a.shot("editor-saved")
        assertEquals(1, added.size)
        val b = android.graphics.BitmapFactory.decodeFile(added[0].second.path)
        assertEquals("Cut to a square", b.width, b.height)
        val p = b.getPixel(b.width / 2, b.height / 2)
        assertTrue("Without colours", Math.abs((p shr 16 and 255) - (p and 255)) < 8)
        b.compress(Bitmap.CompressFormat.PNG, 100, File(shots, "saved.png").outputStream())
    }

    @Test fun collage() {
        val l = ArrayList((9..12).map { Uri.parse("content://media/external/images/media/$it") })
        val a = open<CollageActivity>(Intent().putParcelableArrayListExtra("uris", l))
        a.shot("collage-light")
        for ((n, id) in listOf("shape" to R.string.shape, "border" to R.string.border, "background" to R.string.background)) {
            a.tap(id); a.shot("collage-$n")
        }
        a.tap(R.string.blurred); a.shot("collage-blurred")
        a.tap(R.string.filters); a.shot("collage-filters")
    }

    @Test fun ownAlbumsOnlyGroupPhotos() {
        val before = items.size
        val g = Groups.create("Trip", listOf(3L, 5L, 8L))
        val a = open<MainActivity>()
        a.tap(R.string.albums); a.shot("albums-own")
        assertNotNull(a.find(a.getString(R.string.my_albums)))
        a.tap("Trip, 3"); a.shot("album-own")
        assertEquals("Nothing is copied", 0, added.size)
        Groups.remove(g.id, listOf(5L)); settle()
        assertEquals(listOf(3L, 8L), Groups.find(g.id)!!.items)
        Groups.delete(g.id)
        assertEquals("No photo was deleted", before, items.size)
    }

    @Test fun deletingAlwaysAsksFirst() {
        val a = open<ViewerActivity>(picture(12, Intent.ACTION_VIEW))
        a.tap(R.string.delete)
        assertNotNull("The app asks before anything goes to the trash", a.find(a.resources.getQuantityString(R.plurals.trash_title, 1, 1)))
        a.shot("delete-asks")
    }
}
