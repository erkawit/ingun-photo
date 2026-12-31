package com.ingun.photos

/**
 * An album of the person's own making. It only lists pictures by their number in Android's list, so a picture
 * stays where it is, as it is, and other apps see it as before. One picture can be in many albums.
 */
data class Group(val id: Long, val name: String, val items: List<Long> = emptyList()) {
    fun with(ids: Collection<Long>) = copy(items = items + ids.filter { it !in items }.distinct())
    fun without(ids: Collection<Long>) = ids.toSet().let { gone -> copy(items = items.filter { it !in gone }) }
}

/** The albums of the person's own making, newest first, and how they are kept as text. */
object Groups {
    /** One album a line: its number, its name and its pictures, apart by tabs. */
    fun write(l: List<Group>) = l.joinToString("\n") { g -> "${g.id}\t${clean(g.name)}\t${g.items.joinToString(",")}" }

    fun read(s: String): List<Group> = s.lineSequence().mapNotNull { line ->
        val p = line.split('\t')
        val id = p.getOrNull(0)?.toLongOrNull() ?: return@mapNotNull null
        Group(id, p.getOrElse(1) { "" }, p.getOrElse(2) { "" }.split(',').mapNotNull { it.toLongOrNull() }.distinct())
    }.toList()

    /** A name on one line, without the characters that keep albums apart. */
    fun clean(name: String) = name.replace(Regex("[\\t\\r\\n\\p{Cntrl}]"), " ").trim().take(80)

    private var cache: List<Group>? = null
    val listeners = LinkedHashSet<() -> Unit>()

    var all: List<Group>
        get() = cache ?: read(Prefs.groups).also { cache = it }
        private set(v) { cache = v; Prefs.groups = write(v); listeners.toList().forEach { it() } }

    fun find(id: Long) = all.find { it.id == id }

    /** Reads the albums again from the settings, which tests replace. */
    fun reload() { cache = null }

    fun create(name: String, ids: Collection<Long> = emptyList()): Group {
        val g = Group(maxOf(System.currentTimeMillis(), (all.maxOfOrNull { it.id } ?: 0) + 1), clean(name)).with(ids)
        all = listOf(g) + all
        return g
    }

    fun add(id: Long, ids: Collection<Long>) { all = all.map { if (it.id == id) it.with(ids) else it } }
    fun remove(id: Long, ids: Collection<Long>) { all = all.map { if (it.id == id) it.without(ids) else it } }
    fun rename(id: Long, name: String) { all = all.map { if (it.id == id) it.copy(name = clean(name)) else it } }
    fun delete(id: Long) { all = all.filter { it.id != id } }
}
