package com.ingun.photos

import android.content.Intent

/** What can be done with pictures, wherever they are shown. */
object Actions {
    fun share(a: Screen, l: List<Media>) {
        if (l.isNotEmpty()) Partners.share(a, l.map { it.uri }, l.map { it.mime })
    }

    fun edit(a: Screen, m: Media) = a.startActivity(
        Intent(a, if (m.video) VideoActivity::class.java else EditorActivity::class.java).setDataAndType(m.uri, m.mime),
    )

    /** Puts pictures into an album of the person's own, which only groups them: nothing is copied or moved. */
    fun group(a: Screen, l: List<Media>, done: () -> Unit) {
        if (l.isEmpty()) return
        val ids = l.map { it.id }
        val s = Sheet(a, a.getString(R.string.album_add))
        s.item(R.drawable.ic_add, a.getString(R.string.new_album)) {
            a.prompt(a.getString(R.string.new_album), "") { n ->
                if (Groups.clean(n).isEmpty()) return@prompt
                val g = Groups.create(n, ids)
                a.say(a.getString(R.string.added_to, g.name)); done()
            }
        }
        for (g in Groups.all) {
            val inside = ids.count { it in g.items }
            s.item(R.drawable.ic_album, g.name, if (inside == ids.size) "✓" else null) { Groups.add(g.id, ids); a.say(a.getString(R.string.added_to, g.name)); done() }
        }
        s.show()
    }

    /** Asks for a folder; a new one is made by its first picture. */
    fun album(a: Screen, title: Int, films: Boolean, pick: (String) -> Unit) {
        val s = Sheet(a, a.getString(title))
        s.item(R.drawable.ic_add, a.getString(R.string.new_folder)) {
            a.prompt(a.getString(R.string.new_folder), "") { n ->
                val clean = n.trim().replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), "_").trimStart('.')
                if (clean.isNotEmpty()) pick((if (films) "DCIM/" else "Pictures/") + clean)
            }
        }
        val root = android.os.Environment.getExternalStorageDirectory().path + "/"
        for (al in Library.albums) {
            // Android lets apps put pictures only below these two folders.
            val f = al.folder.removePrefix(root)
            if (f == al.folder || !(f.startsWith("DCIM/") || f.startsWith("Pictures/") && !films)) continue
            s.item(R.drawable.ic_album, al.name, "$f · ${al.items.size}") { pick(f) }
        }
        s.show()
    }

    fun move(a: Screen, l: List<Media>, done: () -> Unit) = album(a, R.string.move_to, l.any { it.video }) { f -> Library.move(a, l, f, done) }
    fun copy(a: Screen, l: List<Media>, done: () -> Unit) = album(a, R.string.copy_to, l.any { it.video }) { f -> Library.copy(a, l, f, done) }

    fun more(a: Screen, l: List<Media>, done: () -> Unit) {
        val s = Sheet(a)
        val photos = l.filter { !it.video }
        s.item(R.drawable.ic_album, a.getString(R.string.album_add)) { group(a, l, done) }
        s.item(R.drawable.ic_move, a.getString(R.string.move_to)) { move(a, l, done) }
        s.item(R.drawable.ic_copy, a.getString(R.string.copy_to)) { copy(a, l, done) }
        val on = !l.all { it.favorite }
        s.item(if (on) R.drawable.ic_heart else R.drawable.ic_heart_on, a.getString(if (on) R.string.favorite_add else R.string.favorite_remove)) { Library.favorite(a, l, on, done) }
        if (photos.size == l.size && l.size in 2..9) s.item(R.drawable.ic_collage, a.getString(R.string.collage)) { a.startActivity(Intent(a, CollageActivity::class.java).putParcelableArrayListExtra("uris", ArrayList(l.map { it.uri }))); done() }
        if (l.size <= 100) s.item(R.drawable.ic_film, a.getString(R.string.make_film)) { a.startActivity(Intent(a, VideoActivity::class.java).putParcelableArrayListExtra("uris", ArrayList(l.sortedBy { it.taken }.map { it.uri }))); done() }
        s.item(R.drawable.ic_cloudshare, a.getString(R.string.cs_send)) { Nearby.send(a, l) }
        s.item(R.drawable.ic_compress, a.getString(R.string.send_compress)) { Partners.compress(a, l) }
        if (l.size == 1) s.item(R.drawable.ic_shield, a.getString(R.string.send_antivirus)) { Partners.check(a, l[0]) }
        s.show()
    }

    /** The system asks before each deletion unless the person allows the app to manage media. */
    fun canManage(a: Screen) = android.os.Build.VERSION.SDK_INT >= 31 && android.provider.MediaStore.canManageMedia(a)
}
