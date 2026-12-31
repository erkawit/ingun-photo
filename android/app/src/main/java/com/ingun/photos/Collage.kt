package com.ingun.photos

/** Where the photos of a collage go, as parts of the sheet. */
object Layouts {
    /** Rows of photos, [rows] giving how many in each. */
    fun grid(vararg rows: Int): List<Box> = rows.flatMapIndexed { y, n -> (0 until n).map { x -> Box(x / n.toFloat(), y / rows.size.toFloat(), (x + 1) / n.toFloat(), (y + 1) / rows.size.toFloat()) } }

    /** The same turned on its side: rows become columns. */
    fun sideways(l: List<Box>) = l.map { Box(it.t, it.l, it.b, it.r) }

    /** Upside down: the first row goes to the bottom. */
    fun upended(l: List<Box>) = l.map { Box(it.l, 1 - it.b, it.r, 1 - it.t) }

    /** One large photo on top, taking [part] of the height, and the others in a row below. */
    fun big(n: Int, part: Float) = listOf(Box(0f, 0f, 1f, part)) + (0 until n - 1).map { Box(it / (n - 1f), part, (it + 1) / (n - 1f), 1f) }

    /** Two large photos side by side on top, and the others in a row below. */
    fun twoBig(n: Int, part: Float) = listOf(Box(0f, 0f, .5f, part), Box(.5f, 0f, 1f, part)) + (0 until n - 2).map { Box(it / (n - 2f), part, (it + 1) / (n - 2f), 1f) }

    /** One large photo in the middle and the others around it, as many above as below. */
    fun middle(n: Int): List<Box> {
        val up = (n - 1) / 2
        val down = n - 1 - up
        val top = if (up == 0) 0f else .25f
        val bottom = if (down == 0) 1f else .75f
        return listOf(Box(0f, top, 1f, bottom)) + (0 until up).map { Box(it / up.toFloat(), 0f, (it + 1) / up.toFloat(), top) } + (0 until down).map { Box(it / down.toFloat(), bottom, (it + 1) / down.toFloat(), 1f) }
    }

    /** A layout, and the same with rows as columns. */
    private fun both(l: List<Box>) = listOf(l, sideways(l))
    /** Every way round: as it is, on its side, upside down, and both. */
    private fun around(l: List<Box>) = listOf(l, sideways(l), upended(l), sideways(upended(l)))

    /** For each number of photos, its layouts; the first one is shown first. */
    val all: Map<Int, List<List<Box>>> = mapOf(
        1 to listOf(grid(1)),
        2 to both(grid(2)) + around(big(2, .66f)) + both(big(2, .75f)),
        3 to around(big(3, .6f)) + both(grid(3)) + both(grid(1, 2).reversed()) + both(middle(3)),
        4 to listOf(grid(2, 2)) + around(big(4, .66f)) + both(grid(4)) + both(grid(1, 2, 1)) + both(middle(4)) + around(twoBig(4, .66f)),
        5 to both(grid(2, 3)) + around(big(5, .7f)) + both(grid(1, 2, 2)) + both(middle(5)) + around(twoBig(5, .6f)) + both(grid(3, 2)),
        6 to both(grid(3, 3)) + both(grid(1, 2, 3)) + around(big(6, .75f)) + both(middle(6)) + around(twoBig(6, .6f)),
        7 to both(grid(2, 3, 2)) + both(grid(1, 3, 3)) + both(middle(7)) + around(twoBig(7, .55f)) + both(grid(3, 1, 3)),
        8 to both(grid(3, 2, 3)) + both(grid(4, 4)) + both(grid(2, 3, 3)) + both(middle(8)) + around(twoBig(8, .5f)),
        9 to listOf(grid(3, 3, 3)) + both(grid(2, 3, 4)) + both(grid(1, 4, 4)) + both(middle(9)) + both(grid(4, 1, 4)),
    )
}

/** What fills the space around and between the photos. */
data class Backdrop(val color: Int = -1, val gradient: Int = -1, val blurred: Boolean = false) {
    companion object {
        /** From one corner to the other. */
        val GRADIENTS = listOf(
            0xFFFFD1DC.toInt() to 0xFFB5E3FF.toInt(), 0xFFFFE29F.toInt() to 0xFFFF719A.toInt(), 0xFFA1C4FD.toInt() to 0xFFC2E9FB.toInt(),
            0xFFD4FC79.toInt() to 0xFF96E6A1.toInt(), 0xFF2B5876.toInt() to 0xFF4E4376.toInt(), 0xFFFDFCFB.toInt() to 0xFFE2D1C3.toInt(),
            0xFF0F2027.toInt() to 0xFF2C5364.toInt(), 0xFFF6D365.toInt() to 0xFFFDA085.toInt(),
        )
    }
}
