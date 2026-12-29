package com.ingun.photos

import kotlin.math.max
import kotlin.math.min

/** Times are in microseconds throughout, as in the video library. */
const val SECOND = 1_000_000L

enum class Join { NONE, FADE, WHITE, ZOOM, SLIDE, SPIN }

/** A piece of a film: part of a video, or a photo that stays for a while. */
data class Clip(
    val id: Int,
    val uri: String,
    val photo: Boolean,
    /** How long the whole video is. A photo can stay as long as it likes. */
    val whole: Long,
    val from: Long = 0,
    val to: Long = whole,
    val w: Int = 0,
    val h: Int = 0,
    val sound: Boolean = !photo,
    val speed: Float = 1f,
    val volume: Float = 1f,
    val quarters: Int = 0,
    val flip: Boolean = false,
    /** Fills the frame and loses its edges, instead of showing all of it. */
    val fill: Boolean = false,
    /** How far it is enlarged, and which part shows. */
    val zoom: Float = 1f,
    val panX: Float = 0f,
    val panY: Float = 0f,
    val look: Look = Look(),
    /** How it changes over to the next one. */
    val join: Join = Join.NONE,
) {
    val length get() = ((to - from) / speed.toDouble()).toLong()
}

/** Music or a voice, laid under the film from [start]. */
data class Sound(
    val id: Int,
    val uri: String,
    val name: String,
    val whole: Long,
    val start: Long,
    val from: Long = 0,
    val to: Long = whole,
    val volume: Float = 1f,
    val fadeIn: Boolean = false,
    val fadeOut: Boolean = false,
) {
    val length get() = to - from
    val end get() = start + length
}

enum class Entry { NONE, FADE, RISE, POP, SPIN }

/** Words or a sticker that show from [start] to [end]. */
data class Title(val id: Int, val text: Words, val start: Long, val end: Long, val entry: Entry = Entry.FADE)

/** Width to height; null follows the first clip. */
enum class Shape(val ratio: Float?) { FIRST(null), WIDE(16 / 9f), TALL(9 / 16f), SQUARE(1f), PORTRAIT(4 / 5f), CLASSIC(4 / 3f), CINEMA(21 / 9f) }

/** A whole film. Every change makes a new one, which is what undo goes back to. */
data class Film(
    val clips: List<Clip> = emptyList(),
    val sounds: List<Sound> = emptyList(),
    val titles: List<Title> = emptyList(),
    val shape: Shape = Shape.FIRST,
    val muted: Boolean = false,
) {
    val length get() = clips.sumOf { it.length }
    fun startOf(i: Int) = clips.take(i).sumOf { it.length }

    fun clipAt(time: Long): Int {
        var t = time
        for ((i, c) in clips.withIndex()) { if (t < c.length) return i; t -= c.length }
        return clips.lastIndex
    }

    val nextId get() = max(max(clips.maxOfOrNull { it.id } ?: 0, sounds.maxOfOrNull { it.id } ?: 0), titles.maxOfOrNull { it.id } ?: 0) + 1

    /** Cuts the clip at [time] in two; the same film if that is too close to its ends. */
    fun split(time: Long): Film {
        val i = clipAt(time)
        val c = clips.getOrNull(i) ?: return this
        val into = time - startOf(i)
        if (into < SHORTEST || c.length - into < SHORTEST) return this
        val at = c.from + (into * c.speed.toDouble()).toLong()
        return copy(clips = clips.take(i) + listOf(c.copy(to = at, join = Join.NONE), c.copy(id = nextId, from = at)) + clips.drop(i + 1))
    }

    fun change(id: Int, f: (Clip) -> Clip) = copy(clips = clips.map { if (it.id == id) f(it) else it })
    fun sound(id: Int, f: (Sound) -> Sound) = copy(sounds = sounds.map { if (it.id == id) f(it) else it })
    fun title(id: Int, f: (Title) -> Title) = copy(titles = titles.map { if (it.id == id) f(it) else it })
    fun without(id: Int) = Film(clips.filter { it.id != id }, sounds.filter { it.id != id }, titles.filter { it.id != id }, shape, muted)

    fun twice(id: Int): Film {
        val i = clips.indexOfFirst { it.id == id }
        return if (i < 0) this else copy(clips = clips.take(i + 1) + clips[i].copy(id = nextId) + clips.drop(i + 1))
    }

    fun moved(from: Int, to: Int): Film {
        if (from !in clips.indices || to !in clips.indices || from == to) return this
        return copy(clips = clips.toMutableList().apply { add(to, removeAt(from)) })
    }

    /** Moves the start or the end of a clip by [by] on the timeline, as far as there is film. */
    fun trim(id: Int, start: Boolean, by: Long) = change(id) { c ->
        val d = (by * c.speed.toDouble()).toLong()
        val least = (SHORTEST * c.speed.toDouble()).toLong()
        when {
            c.photo -> c.copy(from = 0, to = (c.to + if (start) -d else d).coerceIn(SHORTEST, 60 * SECOND))
            start -> c.copy(from = (c.from + d).coerceIn(0, max(0, c.to - least)))
            else -> c.copy(to = (c.to + d).coerceIn(min(c.whole, c.from + least), c.whole))
        }
    }

    /** The width and height of the finished film whose short side is [short]; both even, as encoders want. */
    fun size(short: Int): Pair<Int, Int> {
        val c = clips.firstOrNull()
        val own = if (c == null || c.w <= 0 || c.h <= 0) 16 / 9f else if (c.quarters % 2 == 0) c.w.toFloat() / c.h else c.h.toFloat() / c.w
        // 854 × 480 means 16:9 as well.
        val near = (shape.ratio ?: own).coerceIn(.4f, 2.5f)
        val r = listOf(16 / 9f, 9 / 16f).find { kotlin.math.abs(near / it - 1) < .005f } ?: near
        fun even(x: Float) = Math.round(x / 2) * 2
        return if (r >= 1) even(short * r) to even(short.toFloat()) else even(short.toFloat()) to even(short / r)
    }

    /** The changeovers: when each happens, how long each half takes, and which kind it is. */
    val joins: List<Triple<Long, Long, Join>>
        get() {
            val out = ArrayList<Triple<Long, Long, Join>>()
            var t = 0L
            for (i in 0 until clips.size - 1) {
                t += clips[i].length
                if (clips[i].join != Join.NONE) out.add(Triple(t, min(HALF, min(clips[i].length, clips[i + 1].length) / 2), clips[i].join))
            }
            return out
        }

    companion object {
        const val SHORTEST = SECOND / 10
        const val HALF = 350_000L
    }
}

/** Where in a changeover [time] is: -1 to 0 on the way to the cut, 0 to 1 after it; null outside. */
fun List<Triple<Long, Long, Join>>.at(time: Long): Pair<Float, Join>? {
    for ((cut, half, kind) in this) if (half > 0 && time > cut - half && time < cut + half) return (time - cut).toFloat() / half to kind
    return null
}

/** How a title looks at one moment: how solid, how large, how far down as a part of the height, and how far turned. */
class Pose(val alpha: Float, val scale: Float, val down: Float, val turn: Float)

/** Null while the title is not there. */
fun Title.pose(time: Long): Pose? {
    if (time < start || time >= end) return null
    val span = min(400_000L, (end - start) / 2).toFloat()
    val a = if (entry == Entry.NONE) 1f else min(1f, (time - start) / span)
    val b = if (entry == Entry.NONE) 1f else min(1f, (end - time) / span)
    val rest = (1 - a) * (1 - a) * (1 - a)
    return when (entry) {
        Entry.NONE -> Pose(1f, 1f, 0f, 0f)
        Entry.FADE -> Pose(min(a, b), 1f, 0f, 0f)
        Entry.RISE -> Pose(min(a, b), 1f, .12f * rest, 0f)
        Entry.POP -> Pose(min(1f, a * 2) * b, max(.05f, 1 - rest) * (1 + .15f * a * (1 - a) * 4), 0f, 0f)
        Entry.SPIN -> Pose(min(a, b), max(.05f, 1 - rest), 0f, -180 * rest)
    }
}
