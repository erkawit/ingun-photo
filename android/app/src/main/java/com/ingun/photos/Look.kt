package com.ingun.photos

import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

/**
 * Everything that changes the colours of a picture or a clip. Values run from -1 to 1, or from 0 to 1
 * where only one direction makes sense. Knows nothing of Android, so that it can be tested anywhere.
 */
data class Tone(
    val exposure: Float = 0f,
    val brightness: Float = 0f,
    val contrast: Float = 0f,
    val highlights: Float = 0f,
    val shadows: Float = 0f,
    val whites: Float = 0f,
    val blacks: Float = 0f,
    val saturation: Float = 0f,
    val vibrance: Float = 0f,
    val warmth: Float = 0f,
    val tint: Float = 0f,
    val fade: Float = 0f,
    val clarity: Float = 0f,
    val sharpness: Float = 0f,
    val vignette: Float = 0f,
    val grain: Float = 0f,
    /** Heights of the curve at 0, 1/4, 1/2, 3/4 and 1, for all colours, red, green and blue. */
    val curves: List<List<Float>> = FLAT,
    /** Hue, saturation and lightness of each of [BANDS]. */
    val bands: List<Triple<Float, Float, Float>> = NO_BANDS,
    /** Colours laid over the dark and the light parts, as red, green and blue from -1 to 1. */
    val dark: Triple<Float, Float, Float> = NONE,
    val light: Triple<Float, Float, Float> = NONE,
) {
    companion object {
        val NONE = Triple(0f, 0f, 0f)
        val STRAIGHT = listOf(0f, .25f, .5f, .75f, 1f)
        val FLAT = List(4) { STRAIGHT }

        /** Red, orange, yellow, green, cyan, blue, purple, magenta: the middle of each, in degrees. */
        val BANDS = listOf(0f, 30f, 60f, 120f, 180f, 230f, 275f, 320f)
        val NO_BANDS = List(BANDS.size) { NONE }
    }
}

/** A tone with a ready-made filter below it. */
data class Look(val tone: Tone = Tone(), val filter: String = "", val strength: Float = 1f) {
    val changesColor get() = filter.isNotEmpty() && strength > 0 || tone.copy(clarity = 0f, sharpness = 0f, vignette = 0f, grain = 0f) != Tone()
    val changesDetail get() = tone.clarity != 0f || tone.sharpness != 0f || tone.vignette != 0f || tone.grain != 0f
    val isPlain get() = !changesColor && !changesDetail
}

/** The ready-made filters, in the order shown. Their names are in the string resources, as filter_<id>. */
val FILTERS: Map<String, Tone> = linkedMapOf(
    "vivid" to Tone(contrast = .25f, saturation = .25f, vibrance = .3f),
    "bright" to Tone(exposure = .22f, shadows = .3f, vibrance = .2f, contrast = .05f),
    "warm" to Tone(warmth = .4f, vibrance = .15f, contrast = .08f),
    "cool" to Tone(warmth = -.38f, contrast = .1f, vibrance = .1f),
    "portrait" to Tone(brightness = .14f, highlights = -.25f, warmth = .1f, contrast = -.06f, vibrance = .12f),
    "food" to Tone(warmth = .22f, saturation = .22f, contrast = .14f, exposure = .1f),
    "nature" to Tone(contrast = .16f, vibrance = .4f, bands = List(8) { if (it == 3) Triple(.06f, .25f, -.04f) else if (it == 5) Triple(0f, .2f, -.06f) else Tone.NONE }),
    "sunset" to Tone(warmth = .35f, tint = .18f, saturation = .15f, dark = Triple(.06f, -.02f, .1f), light = Triple(.12f, .03f, -.08f)),
    "film" to Tone(fade = .35f, contrast = .12f, saturation = -.12f, dark = Triple(-.02f, .03f, .06f), light = Triple(.05f, .03f, -.05f)),
    "retro" to Tone(fade = .5f, warmth = .3f, saturation = -.25f, light = Triple(.08f, .04f, -.1f)),
    "cinema" to Tone(contrast = .2f, saturation = -.05f, dark = Triple(-.08f, .02f, .1f), light = Triple(.12f, .04f, -.08f)),
    "pastel" to Tone(brightness = .25f, contrast = -.25f, saturation = -.15f, fade = .3f, light = Triple(.04f, .01f, .04f)),
    "matte" to Tone(fade = .65f, contrast = -.05f, saturation = -.15f),
    "drama" to Tone(contrast = .5f, saturation = -.25f, shadows = .25f, highlights = -.3f),
    "night" to Tone(shadows = .5f, exposure = .25f, warmth = -.15f, highlights = -.2f, vibrance = .15f),
    "mono" to Tone(saturation = -1f, contrast = .1f),
    "noir" to Tone(saturation = -1f, contrast = .6f, blacks = -.4f),
    "silver" to Tone(saturation = -1f, brightness = .12f, fade = .25f),
    "sepia" to Tone(saturation = -1f, dark = Triple(.08f, .02f, -.06f), light = Triple(.12f, .05f, -.14f), fade = .15f),
)

/** A smooth curve through five heights, as 256 steps. It never overshoots (Fritsch-Carlson). */
fun curveTable(y: List<Float>): FloatArray {
    val n = y.size - 1
    val slope = FloatArray(n) { (y[it + 1] - y[it]) * n }
    val m = FloatArray(n + 1) {
        when {
            it == 0 -> slope[0]
            it == n -> slope[n - 1]
            slope[it - 1] * slope[it] <= 0 -> 0f
            else -> 2 * slope[it - 1] * slope[it] / (slope[it - 1] + slope[it])
        }
    }
    return FloatArray(256) {
        val x = it / 255f * n
        val i = min(n - 1, x.toInt())
        val t = x - i
        val h = 1f / n
        val a = 2 * t * t * t - 3 * t * t + 1
        (a * y[i] + (t * t * t - 2 * t * t + t) * h * m[i] + (1 - a) * y[i + 1] + (t * t * t - t * t) * h * m[i + 1]).coerceIn(0f, 1f)
    }
}

private fun luma(r: Float, g: Float, b: Float) = .299f * r + .587f * g + .114f * b
private fun mix(a: Float, b: Float, t: Float) = a + (b - a) * t
private fun clip(x: Float) = if (x < 0) 0f else if (x > 1) 1f else x

/** Turns one colour into another; [c] holds red, green and blue from 0 to 1. */
private class ToneMap(val t: Tone) {
    private val gain = 2f.pow(t.exposure * 2f / 2.2f)
    private val gamma = 2f.pow(-t.brightness)
    private val curves = if (t.curves == Tone.FLAT) null else t.curves.map(::curveTable)
    private val bands = t.bands != Tone.NO_BANDS

    private fun curve(table: FloatArray, x: Float): Float {
        val p = clip(x) * 255
        val i = min(254, p.toInt())
        return mix(table[i], table[i + 1], p - i)
    }

    fun apply(c: FloatArray) {
        for (i in 0..2) {
            // Brighter without cutting off the lightest parts.
            c[i] = if (gain > 1) c[i] * gain / (1 + c[i] * (gain - 1)) else c[i] * gain
        }
        c[0] *= 1 + .2f * t.warmth + .06f * t.tint
        c[1] *= 1 + .03f * t.warmth - .12f * t.tint
        c[2] *= 1 - .22f * t.warmth + .06f * t.tint
        var l = clip(luma(c[0], c[1], c[2]))
        val d = 1.5f * t.shadows * l * (1 - l).pow(3) + 1.5f * t.highlights * l.pow(3) * (1 - l) +
            .2f * t.whites * l.pow(4) + .2f * t.blacks * (1 - l).pow(6)
        for (i in 0..2) {
            var x = clip(c[i] + d * (.4f + .6f * c[i] / max(l, .05f)))
            if (gamma != 1f) x = x.pow(gamma)
            x = if (t.contrast < 0) .5f + (x - .5f) * (1 + .7f * t.contrast) else mix(x, x * x * (3 - 2 * x), t.contrast * 1.2f)
            c[i] = clip(x)
        }
        curves?.let { for (i in 0..2) c[i] = curve(it[i + 1], curve(it[0], c[i])) }
        if (bands) hues(c)
        l = luma(c[0], c[1], c[2])
        val high = max(c[0], max(c[1], c[2]))
        val sat = high - min(c[0], min(c[1], c[2]))
        val s = (1 + t.saturation) * (1 + t.vibrance * (1 - sat) * (1 - sat))
        val dark = (1 - l) * (1 - l)
        val light = l * l
        for (i in 0..2) {
            var x = l + (c[i] - l) * s
            x += part(t.dark, i) * dark * 1.2f + part(t.light, i) * light * 1.2f
            c[i] = clip(x * (1 - .22f * t.fade) + .12f * t.fade)
        }
    }

    private fun part(p: Triple<Float, Float, Float>, i: Int) = if (i == 0) p.first else if (i == 1) p.second else p.third

    private fun hues(c: FloatArray) {
        val high = max(c[0], max(c[1], c[2]))
        val low = min(c[0], min(c[1], c[2]))
        val d = high - low
        if (d < .004f) return
        var h = when (high) {
            c[0] -> ((c[1] - c[2]) / d + 6) % 6
            c[1] -> (c[2] - c[0]) / d + 2
            else -> (c[0] - c[1]) / d + 4
        } * 60
        val at = Tone.BANDS
        var i = at.indexOfLast { it <= h }
        if (i < 0) i = at.lastIndex
        val j = (i + 1) % at.size
        val from = at[i]
        val to = if (j == 0) 360f else at[j]
        val w = (h - from) / (to - from)
        val a = t.bands[i]
        val b = t.bands[j]
        // Greys have no colour to change, so they join in softly.
        val much = min(1f, d * 4)
        h = (h + 30 * much * mix(a.first, b.first, w) + 360) % 360
        val sat = d * (1 + much * mix(a.second, b.second, w))
        val mid = (high + low) / 2
        val m = clip(mid + .3f * much * mix(a.third, b.third, w))
        val room = min(sat, 2 * min(m, 1 - m))
        val x = room * (1 - abs((h / 60) % 2 - 1))
        val base = m - room / 2
        val (r, g, bl) = when ((h / 60).toInt()) {
            0 -> Triple(room, x, 0f)
            1 -> Triple(x, room, 0f)
            2 -> Triple(0f, room, x)
            3 -> Triple(0f, x, room)
            4 -> Triple(x, 0f, room)
            else -> Triple(room, 0f, x)
        }
        c[0] = clip(base + r); c[1] = clip(base + g); c[2] = clip(base + bl)
    }
}

/** The colours of a look in a cube of [N] steps a side: blue moves fastest, red slowest. Pictures and clips use the same one. */
class Lut(look: Look) {
    val argb = IntArray(N * N * N)
    private val f = FloatArray(N * N * N * 3)

    init {
        val filter = FILTERS[look.filter]?.takeIf { look.strength > 0 }?.let(::ToneMap)
        val tone = ToneMap(look.tone)
        val c = FloatArray(3)
        var i = 0
        for (r in 0 until N) for (g in 0 until N) for (b in 0 until N) {
            c[0] = r / (N - 1f); c[1] = g / (N - 1f); c[2] = b / (N - 1f)
            if (filter != null) {
                val (x, y, z) = c
                filter.apply(c)
                c[0] = mix(x, c[0], look.strength); c[1] = mix(y, c[1], look.strength); c[2] = mix(z, c[2], look.strength)
            }
            if (look.tone != Tone()) tone.apply(c)
            for (k in 0..2) f[i * 3 + k] = c[k] * 255
            argb[i++] = pack(255, c[0] * 255, c[1] * 255, c[2] * 255)
        }
    }

    /** Reads the cube between its steps, through one of the six pyramids it is made of. */
    fun read(r: Int, g: Int, b: Int, out: FloatArray) {
        val ri = CELL[r]; val gi = CELL[g]; val bi = CELL[b]
        val x = PART[r]; val y = PART[g]; val z = PART[b]
        val o = (ri * N * N + gi * N + bi) * 3
        val e = o + (N * N + N + 1) * 3
        val p: Int; val q: Int
        val hi: Float; val mid: Float; val lo: Float
        if (x >= y) {
            if (y >= z) { p = R; q = R + G; hi = x; mid = y; lo = z }
            else if (x >= z) { p = R; q = R + B; hi = x; mid = z; lo = y }
            else { p = B; q = R + B; hi = z; mid = x; lo = y }
        } else {
            if (x >= z) { p = G; q = R + G; hi = y; mid = x; lo = z }
            else if (y >= z) { p = G; q = G + B; hi = y; mid = z; lo = x }
            else { p = B; q = G + B; hi = z; mid = y; lo = x }
        }
        for (k in 0..2) out[k] = f[o + k] * (1 - hi) + f[o + p + k] * (hi - mid) + f[o + q + k] * (mid - lo) + f[e + k] * lo
    }

    companion object {
        const val N = 33
        private const val R = N * N * 3
        private const val G = N * 3
        private const val B = 3
        private val CELL = IntArray(256) { min(N - 2, it * (N - 1) / 255) }
        private val PART = FloatArray(256) { it * (N - 1) / 255f - CELL[it] }
    }
}

private fun byte(x: Float) = if (x < 0) 0 else if (x > 255) 255 else (x + .5f).toInt()
private fun pack(a: Int, r: Float, g: Float, b: Float) = a shl 24 or (byte(r) shl 16) or (byte(g) shl 8) or byte(b)

/** How light the picture is around each place, from a small copy of it. Clarity compares with this. */
class Around(small: IntArray, val w: Int, val h: Int) {
    private val v = FloatArray(w * h) { small[it].let { p -> luma((p shr 16 and 255).toFloat(), (p shr 8 and 255).toFloat(), (p and 255).toFloat()) } }

    init {
        val radius = max(1, max(w, h) / 24)
        repeat(2) { blur(w, h, 1, w, radius); blur(h, w, w, 1, radius) }
    }

    private fun blur(n: Int, lines: Int, step: Int, next: Int, radius: Int) {
        val line = FloatArray(n)
        for (k in 0 until lines) {
            for (i in 0 until n) line[i] = v[k * next + i * step]
            var sum = 0f
            for (i in -radius..radius) sum += line[i.coerceIn(0, n - 1)]
            for (i in 0 until n) {
                v[k * next + i * step] = sum / (2 * radius + 1)
                sum += line[min(n - 1, i + radius + 1)] - line[max(0, i - radius)]
            }
        }
    }

    /** [x] and [y] run from 0 to 1 across the picture. */
    fun at(x: Float, y: Float): Float {
        val px = (x * w - .5f).coerceIn(0f, w - 1f)
        val py = (y * h - .5f).coerceIn(0f, h - 1f)
        val i = px.toInt(); val j = py.toInt()
        val i2 = min(w - 1, i + 1); val j2 = min(h - 1, j + 1)
        return mix(mix(v[j * w + i], v[j * w + i2], px - i), mix(v[j2 * w + i], v[j2 * w + i2], px - i), py - j)
    }
}

/** Applies a look to rows of pixels, so that a big picture never has to be in memory twice. */
class Painter(private val look: Look, private val width: Int, private val height: Int, private val around: Around?) {
    private val lut = if (look.changesColor) Lut(look) else null

    /**
     * Reads rows from [src], where row [top] of the picture starts at row [skip], and writes [rows] of them to [out].
     * The rows just outside help to sharpen the ones at the edge; where there are none, the edge itself is used.
     */
    fun paint(src: IntArray, skip: Int, srcRows: Int, top: Int, rows: Int, out: IntArray) {
        val t = look.tone
        val c = FloatArray(3)
        val sharp = t.sharpness * 1.6f
        val clarity = t.clarity * .9f
        for (y in 0 until rows) {
            val row = (y + skip) * width
            val up = max(0, y + skip - 1) * width
            val down = min(srcRows - 1, y + skip + 1) * width
            val v = (top + y + .5f) / height
            for (x in 0 until width) {
                val p = src[row + x]
                val a = p ushr 24
                if (a == 0) { out[y * width + x] = p; continue }
                var r = p shr 16 and 255
                var g = p shr 8 and 255
                var b = p and 255
                if (sharp != 0f) {
                    val n1 = src[row + max(0, x - 1)]; val n2 = src[row + min(width - 1, x + 1)]
                    val n3 = src[up + x]; val n4 = src[down + x]
                    // One amount for all three colours, or edges would turn colourful.
                    val d = sharp * (light(p) - (light(n1) + light(n2) + light(n3) + light(n4)) / 4)
                    r = byte(r + d); g = byte(g + d); b = byte(b + d)
                }
                if (clarity != 0f && around != null) {
                    val l = luma(r.toFloat(), g.toFloat(), b.toFloat())
                    val far = around.at((x + .5f) / width, v)
                    val m = l / 127.5f - 1
                    val d = clarity * (l - far) * (1 - m * m * .8f)
                    r = byte(r + d); g = byte(g + d); b = byte(b + d)
                }
                if (lut != null) lut.read(r, g, b, c) else { c[0] = r.toFloat(); c[1] = g.toFloat(); c[2] = b.toFloat() }
                if (t.vignette != 0f) {
                    val dx = (x + .5f) / width * 2 - 1
                    val dy = v * 2 - 1
                    val d = (dx * dx + dy * dy) / 2
                    val k = d * d * (3 - 2 * d)
                    if (t.vignette > 0) { val m = 1 - .85f * t.vignette * k; c[0] *= m; c[1] *= m; c[2] *= m }
                    else for (i in 0..2) c[i] += (255 - c[i]) * -t.vignette * .85f * k
                }
                if (t.grain != 0f) {
                    // The same places at every size, about a thousand across.
                    val gx = ((x + .5f) / max(width, height) * 1400).toInt()
                    val gy = ((top + y + .5f) / max(width, height) * 1400).toInt()
                    val d = noise(gx, gy) * t.grain * 38
                    c[0] += d; c[1] += d; c[2] += d
                }
                out[y * width + x] = pack(a, c[0], c[1], c[2])
            }
        }
    }

    private fun light(p: Int) = .299f * (p shr 16 and 255) + .587f * (p shr 8 and 255) + .114f * (p and 255)

    private fun noise(x: Int, y: Int): Float {
        var n = x * 374761393 + y * 668265263
        n = (n xor (n ushr 13)) * 1274126177
        return ((n xor (n ushr 16)) and 0xffff) / 65535f - .5f
    }
}

/** What one tap on "auto" suggests, from how light and colourful the pixels are. */
fun autoTone(px: IntArray): Tone {
    if (px.isEmpty()) return Tone()
    val seen = IntArray(256)
    var sr = 0L; var sg = 0L; var sb = 0L; var sat = 0L
    for (p in px) {
        val r = p shr 16 and 255; val g = p shr 8 and 255; val b = p and 255
        seen[luma(r.toFloat(), g.toFloat(), b.toFloat()).toInt()]++
        sr += r; sg += g; sb += b
        sat += max(r, max(g, b)) - min(r, min(g, b))
    }
    fun level(part: Float): Float {
        var n = (px.size * part).toInt()
        for (i in 0..255) { n -= seen[i]; if (n < 0) return i / 255f }
        return 1f
    }
    val low = level(.01f); val mid = level(.5f); val high = level(.99f)
    val spread = high - low
    val red = sr.toFloat() / px.size; val blue = sb.toFloat() / px.size
    val cast = (red - blue) / max(30f, (red + blue) / 2)
    return Tone(
        exposure = ((.46f - mid) * .9f).coerceIn(-.3f, .45f),
        contrast = ((.85f - spread) * .7f).coerceIn(0f, .4f),
        shadows = ((.35f - level(.2f)) * .8f).coerceIn(0f, .35f),
        highlights = -((level(.9f) - .85f) * 1.5f).coerceIn(0f, .3f),
        blacks = -(low * 1.5f).coerceIn(0f, .4f),
        vibrance = (.32f - sat.toFloat() / px.size / 255f).coerceIn(.05f, .3f),
        // A third of the way back to neutral; sunsets should stay sunsets.
        warmth = (-cast * .35f).coerceIn(-.2f, .2f),
    )
}
