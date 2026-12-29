package com.ingun.photos

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.sin

/** A 3 by 3 matrix in the order that android.graphics.Matrix.setValues takes. */
class Mat(val v: FloatArray) {
    /** First [this], then [next]. */
    fun then(next: Mat): Mat {
        val a = next.v
        return Mat(FloatArray(9) { i -> val r = i / 3 * 3; val c = i % 3; a[r] * v[c] + a[r + 1] * v[c + 3] + a[r + 2] * v[c + 6] })
    }

    fun map(x: Float, y: Float): Pair<Float, Float> {
        val w = v[6] * x + v[7] * y + v[8]
        return (v[0] * x + v[1] * y + v[2]) / w to (v[3] * x + v[4] * y + v[5]) / w
    }

    fun inverse(): Mat {
        val (a, b, c) = v
        val d = v[3]; val e = v[4]; val f = v[5]; val g = v[6]; val h = v[7]; val i = v[8]
        val det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
        return Mat(floatArrayOf(e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d).map { it / det }.toFloatArray())
    }

    companion object {
        fun move(x: Float, y: Float) = Mat(floatArrayOf(1f, 0f, x, 0f, 1f, y, 0f, 0f, 1f))
        fun scale(x: Float, y: Float = x) = Mat(floatArrayOf(x, 0f, 0f, 0f, y, 0f, 0f, 0f, 1f))
        fun turn(degrees: Float): Mat {
            val r = degrees * PI.toFloat() / 180
            return Mat(floatArrayOf(cos(r), -sin(r), 0f, sin(r), cos(r), 0f, 0f, 0f, 1f))
        }
    }
}

/** A rectangle inside a picture, from 0 to 1. */
data class Box(val l: Float = 0f, val t: Float = 0f, val r: Float = 1f, val b: Float = 1f) {
    val w get() = r - l
    val h get() = b - t
}

/**
 * How a picture is turned, straightened and cropped. [box] is measured in the turned picture, which is always
 * enlarged just enough to leave no empty corners.
 */
data class Geometry(
    val quarters: Int = 0,
    val flipH: Boolean = false,
    val flipV: Boolean = false,
    val angle: Float = 0f,
    /** Leaning sideways and backwards, -1 to 1, to put converging lines right. */
    val leanX: Float = 0f,
    val leanY: Float = 0f,
    val box: Box = Box(),
) {
    val isPlain get() = this == Geometry()

    /** The turned picture's size, before cropping. */
    fun frame(w: Int, h: Int) = if (quarters % 2 == 0) w to h else h to w

    fun size(w: Int, h: Int): Pair<Int, Int> {
        val (fw, fh) = frame(w, h)
        return max(1, Math.round(fw * box.w)) to max(1, Math.round(fh * box.h))
    }

    /** From the pixels of the picture to those of the turned one, before cropping. */
    fun whole(w: Int, h: Int): Mat {
        val (fw, fh) = frame(w, h)
        val long = max(fw, fh).toFloat()
        fun with(zoom: Float) = Mat.move(-w / 2f, -h / 2f)
            .then(Mat.scale(if (flipH) -1f else 1f, if (flipV) -1f else 1f))
            .then(Mat.turn(90f * quarters + angle))
            .then(Mat(floatArrayOf(1f, 0f, 0f, 0f, 1f, 0f, leanX * .6f / long, leanY * .6f / long, 1f)))
            .then(Mat.scale(zoom))
            .then(Mat.move(fw / 2f, fh / 2f))
        if (angle == 0f && leanX == 0f && leanY == 0f) return with(1f)
        fun covers(m: Mat): Boolean {
            val back = m.inverse()
            return listOf(0f to 0f, fw.toFloat() to 0f, 0f to fh.toFloat(), fw.toFloat() to fh.toFloat()).all { (x, y) ->
                val (sx, sy) = back.map(x, y)
                sx >= -.01f && sy >= -.01f && sx <= w + .01f && sy <= h + .01f
            }
        }
        var low = 1f
        var high = 8f
        repeat(18) { val mid = (low + high) / 2; if (covers(with(mid))) high = mid else low = mid }
        return with(high)
    }

    /** From the pixels of the picture to those of the result. */
    fun matrix(w: Int, h: Int): Mat {
        val (fw, fh) = frame(w, h)
        return whole(w, h).then(Mat.move(-box.l * fw, -box.t * fh))
    }

    /** A quarter turn to the right, with what was cropped staying cropped. */
    fun turned(): Geometry = copy(quarters = (quarters + 1) % 4, angle = angle, box = Box(1 - box.b, box.l, 1 - box.t, box.r), leanX = -leanY, leanY = leanX)

    fun flipped(): Geometry = if (quarters % 2 == 0) copy(flipH = !flipH, angle = -angle, leanX = -leanX, box = box.copy(l = 1 - box.r, r = 1 - box.l))
        else copy(flipV = !flipV, angle = -angle, leanX = -leanX, box = box.copy(l = 1 - box.r, r = 1 - box.l))

    companion object {
        /** The largest box of [ratio] (width to height, in pixels) around the middle of a [w] by [h] picture. */
        fun boxOf(ratio: Float, w: Int, h: Int): Box {
            val whole = w.toFloat() / h
            return if (ratio >= whole) (whole / ratio).let { Box(0f, .5f - it / 2, 1f, .5f + it / 2) } else (ratio / whole).let { Box(.5f - it / 2, 0f, .5f + it / 2, 1f) }
        }
    }
}

/**
 * Takes a blemish out of a picture: covers the circle with the place nearby that fits its rim best, then shades it
 * so that no seam is left. [px] is a [w] by [h] picture.
 */
fun heal(px: IntArray, w: Int, h: Int, cx: Int, cy: Int, radius: Int) {
    val r = max(2, radius)
    val n = 40
    val rim = (0 until n).map { val a = 2 * PI * it / n; Math.round(cos(a) * (r + 1)).toInt() to Math.round(sin(a) * (r + 1)).toInt() }
    fun inside(x: Int, y: Int) = x in 0 until w && y in 0 until h
    val rimIn = rim.filter { inside(cx + it.first, cy + it.second) }
    if (rimIn.isEmpty()) return
    fun ch(p: Int, k: Int) = p shr (16 - 8 * k) and 255
    var best = 0 to 0
    var least = Double.MAX_VALUE
    for (far in listOf(2.3, 3.1, 4.2)) for (i in 0 until 24) {
        val a = 2 * PI * i / 24
        val dx = (cos(a) * r * far).toInt(); val dy = (sin(a) * r * far).toInt()
        if (cx + dx - r - 1 < 0 || cy + dy - r - 1 < 0 || cx + dx + r + 1 >= w || cy + dy + r + 1 >= h) continue
        var cost = 0.0
        for ((x, y) in rimIn) {
            val p = px[(cy + y) * w + cx + x]; val q = px[(cy + dy + y) * w + cx + dx + x]
            for (k in 0..2) { val d = (ch(p, k) - ch(q, k)).toDouble(); cost += d * d }
        }
        cost *= 1 + far * .05
        if (cost < least) { least = cost; best = dx to dy }
    }
    val (dx, dy) = best
    // With no room beside it, the rim alone fills the circle.
    val patch = least < Double.MAX_VALUE
    val diff = Array(rimIn.size) { i ->
        val (x, y) = rimIn[i]
        val p = px[(cy + y) * w + cx + x]
        val q = if (patch) px[(cy + dy + y) * w + cx + dx + x] else 0
        FloatArray(3) { (ch(p, it) - if (patch) ch(q, it) else 0).toFloat() }
    }
    val done = ArrayList<Pair<Int, Int>>()
    for (y in -r..r) for (x in -r..r) {
        val far = hypot(x.toFloat(), y.toFloat())
        if (far > r || !inside(cx + x, cy + y)) continue
        var sum = 0f
        val add = FloatArray(3)
        for ((i, e) in rimIn.withIndex()) {
            val ex = (e.first - x).toFloat(); val ey = (e.second - y).toFloat()
            val weight = 1 / (ex * ex + ey * ey + .01f)
            sum += weight
            for (k in 0..2) add[k] += weight * diff[i][k]
        }
        val at = (cy + y) * w + cx + x
        val q = if (patch) px[at + dy * w + dx] else 0
        val old = px[at]
        // Soft towards the rim, so that the edge of the circle does not show.
        val keep = ((far / r - .85f) / .15f).coerceIn(0f, 1f) * .5f
        var out = old and (255 shl 24)
        for (k in 0..2) {
            val v = ((if (patch) ch(q, k) else 0) + add[k] / sum) * (1 - keep) + ch(old, k) * keep
            out = out or (Math.round(v).coerceIn(0, 255) shl (16 - 8 * k))
        }
        done.add(at to out)
    }
    for ((at, p) in done) px[at] = p
}

/** Whether two numbers are the same as far as anyone can see. */
fun near(a: Float, b: Float, by: Float = .001f) = abs(a - b) < by
