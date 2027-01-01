package com.ingun.photos

import org.junit.Assert.*
import org.junit.Test
import kotlin.math.abs
import kotlin.random.Random

class CoreTest {
    @Test fun aSmall16By9ClipMakesAFull1080pFilm() = assertEquals(1920 to 1080, Film(clips = listOf(Clip(id = 1, uri = "", photo = false, w = 854, h = 480, whole = SECOND, to = SECOND))).size(1080))

    private fun rgb(r: Int, g: Int, b: Int) = 255 shl 24 or (r shl 16) or (g shl 8) or b
    private fun Int.r() = this shr 16 and 255
    private fun Int.g() = this shr 8 and 255
    private fun Int.b() = this and 255
    private fun paint(look: Look, px: IntArray, w: Int, h: Int, around: Around? = null) =
        IntArray(px.size).also { Painter(look, w, h, around).paint(px, 0, h, 0, h, it) }
    private fun one(look: Look, p: Int) = paint(look, intArrayOf(p), 1, 1)[0]

    @Test fun plainLookChangesNothing() {
        val px = IntArray(500) { Random(it).nextInt() or (255 shl 24) }
        assertArrayEquals(px, paint(Look(), px, 25, 20))
        // Not through the cube of colours either.
        val lut = Lut(Look())
        val out = FloatArray(3)
        for (p in px) { lut.read(p.r(), p.g(), p.b(), out); assertEquals(p.r().toFloat(), out[0], .01f); assertEquals(p.g().toFloat(), out[1], .01f); assertEquals(p.b().toFloat(), out[2], .01f) }
    }

    @Test fun slidersGoTheRightWay() {
        val p = rgb(140, 120, 100)
        fun l(x: Int) = x.r() * .299 + x.g() * .587 + x.b() * .114
        fun t(tone: Tone) = one(Look(tone), p)
        assertTrue(l(t(Tone(exposure = .5f))) > l(p) + 10)
        assertTrue(l(t(Tone(exposure = -.5f))) < l(p) - 10)
        assertTrue(l(t(Tone(brightness = .5f))) > l(p) + 10)
        assertTrue(t(Tone(warmth = 1f)).let { it.r() > p.r() && it.b() < p.b() })
        assertTrue(t(Tone(tint = 1f)).g() < p.g())
        assertTrue(t(Tone(saturation = -1f)).let { abs(it.r() - it.b()) <= 1 })
        assertTrue(t(Tone(saturation = .5f)).let { it.r() - it.b() > p.r() - p.b() })
        val dark = rgb(40, 40, 40); val light = rgb(215, 215, 215)
        assertTrue(one(Look(Tone(shadows = 1f)), dark).r() > 50)
        assertTrue(abs(one(Look(Tone(shadows = 1f)), light).r() - 215) < 6)
        assertTrue(one(Look(Tone(highlights = -1f)), light).r() < 200)
        assertTrue(one(Look(Tone(contrast = 1f)), dark).r() < 40 && one(Look(Tone(contrast = 1f)), light).r() > 215)
    }

    @Test fun brightnessNeverTurnsAround() {
        // A grey ramp has to stay a ramp under every slider and every filter.
        val looks = FILTERS.keys.map { Look(filter = it) } + listOf(-1f, 1f).flatMap { v ->
            listOf(Tone(exposure = v), Tone(brightness = v), Tone(contrast = v), Tone(highlights = v), Tone(shadows = v), Tone(whites = v), Tone(blacks = v), Tone(fade = abs(v)))
        }.map { Look(it) }
        for (look in looks) {
            val out = paint(look, IntArray(256) { rgb(it, it, it) }, 256, 1).map { it.r() * .299 + it.g() * .587 + it.b() * .114 }
            for (i in 1..255) assertTrue("$look at $i: ${out[i - 1]} ${out[i]}", out[i] >= out[i - 1] - 1.5)
        }
    }

    @Test fun oneBandOfColourLeavesTheOthers() {
        val look = Look(Tone(bands = List(8) { if (it == 5) Triple(0f, -1f, 0f) else Tone.NONE }))
        assertTrue(one(look, rgb(30, 70, 220)).let { it.b() - it.r() } < 60)
        val red = one(look, rgb(220, 40, 40))
        assertTrue(abs(red.r() - 220) < 4 && abs(red.g() - 40) < 4)
        val grey = one(look, rgb(128, 128, 128))
        assertTrue(abs(grey.r() - 128) <= 1)
    }

    @Test fun curveIsSmoothAndExact() {
        val straight = curveTable(Tone.STRAIGHT)
        for (i in 0..255) assertEquals(i / 255f, straight[i], .001f)
        val c = curveTable(listOf(0f, .1f, .6f, .9f, 1f))
        for (i in 1..255) assertTrue(c[i] >= c[i - 1])
        assertEquals(.6f, c[128], .01f)
    }

    @Test fun stripsMakeTheSamePicture() {
        val w = 60; val h = 50
        val rnd = Random(4)
        val px = IntArray(w * h) { rgb(rnd.nextInt(256), rnd.nextInt(256), rnd.nextInt(256)) }
        val look = Look(Tone(sharpness = .7f, clarity = .5f, vignette = .6f, grain = .4f, contrast = .2f), "film", .8f)
        val around = Around(IntArray(15 * 12) { px[it] }, 15, 12)
        val whole = paint(look, px, w, h, around)
        val painter = Painter(look, w, h, around)
        val parts = IntArray(w * h)
        for (top in 0 until h step 13) {
            val rows = minOf(13, h - top)
            val from = maxOf(0, top - 1); val to = minOf(h, top + rows + 1)
            val src = px.copyOfRange(from * w, to * w)
            val out = IntArray(rows * w)
            painter.paint(src, top - from, to - from, top, rows, out)
            out.copyInto(parts, top * w)
        }
        assertArrayEquals(whole, parts)
    }

    @Test fun autoHelpsADarkPicture() {
        val t = autoTone(IntArray(1000) { rgb(it % 80, it % 80, it % 80) })
        assertTrue(t.exposure > .1f && t.contrast > .1f)
        assertEquals(Tone(), autoTone(IntArray(0)))
    }

    @Test fun turningAndCropping() {
        val g = Geometry(quarters = 1)
        assertEquals(300 to 400, g.size(400, 300))
        val (x, y) = g.matrix(400, 300).map(0f, 0f)
        assertEquals(300f, x, .01f); assertEquals(0f, y, .01f)
        val c = Geometry(box = Box(.5f, .5f, 1f, 1f))
        assertEquals(200 to 150, c.size(400, 300))
        assertEquals(0f, c.matrix(400, 300).map(200f, 150f).first, .01f)
        // What was cropped stays cropped after four quarter turns, and after two flips.
        val b = Geometry(box = Box(.1f, .2f, .6f, .9f))
        val round = b.turned().turned().turned().turned()
        assertEquals(b.box.l, round.box.l, .0001f); assertEquals(b.box.b, round.box.b, .0001f); assertEquals(0, round.quarters)
        // The same point of the picture is at the turned place.
        val p = b.matrix(400, 300).map(100f, 100f); val q = b.turned().matrix(400, 300).map(100f, 100f)
        val (_, h) = b.size(400, 300)
        assertEquals(h - p.second, q.first, .1f); assertEquals(p.first, q.second, .1f)
        for (g0 in listOf(b, b.turned())) {
            val s = g0.size(400, 300)
            val m = g0.matrix(400, 300).map(120f, 110f); val f = g0.flipped().matrix(400, 300).map(120f, 110f)
            assertEquals(s.first - m.first, f.first, .1f); assertEquals(m.second, f.second, .1f)
        }
    }

    @Test fun straighteningLeavesNoEmptyCorners() {
        for (a in listOf(-45f, -10f, 3f, 30f)) for (lean in listOf(-1f, 0f, .7f)) for (q in 0..3) {
            val g = Geometry(quarters = q, angle = a, leanX = lean, leanY = lean / 2)
            val (w, h) = g.size(640, 480)
            val back = g.matrix(640, 480).inverse()
            for ((x, y) in listOf(0 to 0, w to 0, 0 to h, w to h)) {
                val (sx, sy) = back.map(x.toFloat(), y.toFloat())
                assertTrue("$g $sx $sy", sx > -1 && sy > -1 && sx < 641 && sy < 481)
            }
        }
        assertEquals(1f, Geometry.boxOf(1f, 400, 300).let { it.w * 400 / (it.h * 300) }, .001f)
    }

    @Test fun healingHidesASpot() {
        val w = 120; val h = 100
        fun clean(x: Int, y: Int) = rgb(100 + x / 2, 150 - y / 2, 90)
        val px = IntArray(w * h) { clean(it % w, it / w) }
        for (y in 45..55) for (x in 55..65) px[y * w + x] = rgb(10, 10, 10)
        heal(px, w, h, 60, 50, 10)
        for (y in 45..55) for (x in 55..65) {
            val p = px[y * w + x]; val c = clean(x, y)
            assertTrue("$x $y ${p.r()} ${c.r()}", abs(p.r() - c.r()) < 12 && abs(p.g() - c.g()) < 12 && abs(p.b() - c.b()) < 12)
        }
        heal(px, w, h, 0, 0, 30); heal(px, w, h, 119, 99, 200)
    }

    private val film = Film(listOf(Clip(1, "a", false, 10 * SECOND, w = 1920, h = 1080), Clip(2, "b", true, 3 * SECOND), Clip(3, "c", false, 8 * SECOND, speed = 2f)))

    @Test fun filmTimes() {
        assertEquals(17 * SECOND, film.length)
        assertEquals(1, film.clipAt(11 * SECOND)); assertEquals(2, film.clipAt(99 * SECOND))
        val s = film.split(15 * SECOND)
        assertEquals(4, s.clips.size); assertEquals(film.length, s.length)
        assertEquals(4 * SECOND, s.clips[2].to); assertEquals(4 * SECOND, s.clips[3].from)
        assertEquals(4, s.clips.map { it.id }.toSet().size)
        assertSame(film, film.split(10 * SECOND + 10))
        assertEquals(1920 to 1080, film.size(1080)); assertEquals(720 to 1280, film.copy(shape = Shape.TALL).size(720))
        assertEquals(listOf(2, 3, 1), film.moved(0, 2).clips.map { it.id })
        assertEquals(listOf(1, 2, 4, 3), film.twice(2).clips.map { it.id })
    }

    @Test fun trimmingStaysInsideTheVideo() {
        assertEquals(10 * SECOND, film.trim(1, false, 5 * SECOND).clips[0].to)
        assertEquals(2 * SECOND, film.trim(1, true, 2 * SECOND).clips[0].from)
        assertEquals(0, film.trim(1, true, -SECOND).clips[0].from)
        assertEquals(4 * SECOND, film.trim(3, false, -2 * SECOND).clips[2].to)
        assertTrue(film.trim(3, true, 99 * SECOND).clips[2].length >= Film.SHORTEST)
        assertEquals(5 * SECOND, film.trim(2, false, 2 * SECOND).clips[1].length)
    }

    @Test fun changeovers() {
        val f = film.change(1) { it.copy(join = Join.FADE) }
        assertEquals(1, f.joins.size)
        assertNull(f.joins.at(5 * SECOND))
        assertEquals(0f, f.joins.at(10 * SECOND)!!.first, .001f)
        assertTrue(f.joins.at(10 * SECOND - 100_000)!!.first < 0)
    }

    @Test fun updates() {
        assertTrue(Version.parse("v1.10.0")!! > Version.parse("1.9.9")!!)
        assertNull(Version.parse("latest"))
        val log = "# IngUn Photos 1.2.0\n\n- c\n\n# IngUn Photos 1.1.0\n\n- b\n\n# IngUn Photos 1.0.0\n\n- a\n"
        assertEquals("- c", notesBetween(log, Version(1, 1, 0), Version(1, 2, 0)))
        assertTrue(notesBetween(log, Version(1, 0, 0), Version(1, 2, 0)).let { "- b" in it && "- c" in it && "- a" !in it })
        val sum = "a".repeat(64)
        assertEquals(sum, sumOf("$sum  IngUn-Photos.apk\n", "IngUn-Photos.apk"))
        assertNull(sumOf("$sum  Other.apk\n", "IngUn-Photos.apk"))
    }

    @Test fun quickCutsKeepTheLine() {
        // Cut before 3 seconds into the first clip: it now starts 3 seconds later.
        assertEquals(3 * SECOND, film.cutBefore(3 * SECOND).clips[0].from)
        assertEquals(10 * SECOND, film.cutBefore(3 * SECOND).clips[0].to)
        // Cut after 12 seconds: the photo, 2 seconds in, is now 2 seconds long.
        assertEquals(2 * SECOND, film.cutAfter(12 * SECOND).clips[1].length)
        // On a clip at twice the speed, 1 second on the timeline is 2 seconds of the video.
        assertEquals(2 * SECOND, film.cutBefore(14 * SECOND).clips[2].from)
        assertEquals(6 * SECOND, film.cutAfter(16 * SECOND).clips[2].to)
        // Too near an end, nothing changes.
        assertSame(film, film.cutBefore(10 * SECOND + 10))
        assertSame(film, film.cutAfter(SECOND / 20))
    }

    @Test fun onlyAVideoThatWasOnlyCutIsCopiedAsItIs() {
        val one = Film(listOf(Clip(1, "a", false, 10 * SECOND, w = 1920, h = 1080)))
        assertTrue(one.quick)
        assertTrue(one.cutBefore(2 * SECOND).cutAfter(5 * SECOND).quick)
        assertTrue(one.copy(muted = true).quick)
        assertTrue(one.change(1) { it.copy(quarters = 1) }.quick)
        assertFalse(film.quick)
        assertFalse(one.change(1) { it.copy(speed = 2f) }.quick)
        assertFalse(one.change(1) { it.copy(look = Look(filter = "mono")) }.quick)
        assertFalse(one.change(1) { it.copy(zoom = 1.5f) }.quick)
        assertFalse(one.copy(titles = listOf(Title(9, Words("Hi"), 0, SECOND))).quick)
        assertFalse(one.copy(shape = Shape.SQUARE).quick)
        assertTrue(one.copy(shape = Shape.WIDE).quick)
        assertFalse(Film(listOf(Clip(1, "a", true, 3 * SECOND))).quick)
    }

    @Test fun everyTitleMotionComesInAndGoesOut() {
        for (e in Entry.values()) {
            val t = Title(1, Words("Hello"), SECOND, 4 * SECOND, e)
            assertNull(t.pose(SECOND - 1)); assertNull(t.pose(4 * SECOND))
            val mid = t.pose(2 * SECOND + SECOND / 2)!!
            assertEquals("$e", 1f, mid.alpha, .01f)
            assertEquals("$e", 1f, mid.part, .01f)
            assertEquals("$e", 0f, mid.side, .01f)
        }
        val typing = Title(1, Words("Hello"), 0, 4 * SECOND, Entry.TYPE)
        assertTrue(typing.pose(SECOND / 4)!!.part < .5f)
        assertEquals(1f, typing.pose(2 * SECOND)!!.part, .001f)
        assertTrue(Title(1, Words("Hi"), 0, 4 * SECOND, Entry.SLIDE).pose(50_000)!!.side < 0)
    }

    @Test fun titlesComeInAndGoOutTheirOwnWays() {
        // Without a way out or times of their own, titles move as they always did.
        val old = Title(1, Words("Hi"), 0, 4 * SECOND, Entry.RISE)
        assertEquals(0f, old.pose(3_900_000)!!.down, .001f)
        assertTrue(old.pose(3_900_000)!!.alpha < .5f)
        // Going out as it came in, a rising title rises on as it goes.
        assertTrue(old.copy(exit = Entry.RISE).pose(3_900_000)!!.down < 0)
        // In by dropping for a second, out by sliding for half a second.
        val t = Title(1, Words("Hi"), 0, 4 * SECOND, Entry.DROP, exit = Entry.SLIDE, inTime = SECOND, outTime = SECOND / 2)
        assertTrue(t.pose(SECOND / 2)!!.down < 0)
        assertEquals(0f, t.pose(SECOND / 2)!!.side, .001f)
        assertEquals(1f, t.pose(2 * SECOND)!!.alpha, .001f)
        assertEquals(0f, t.pose(3_400_000)!!.side, .001f)
        assertTrue(t.pose(3_800_000)!!.side > 0)
        assertEquals(0f, t.pose(3_800_000)!!.down, .001f)
        // The way out is its own: no motion in, a fade out.
        val fade = Title(1, Words("Hi"), 0, 4 * SECOND, Entry.NONE, exit = Entry.FADE)
        assertEquals(1f, fade.pose(0)!!.alpha, .001f)
        assertTrue(fade.pose(3_900_000)!!.alpha < .5f)
        // Typed words come letter by letter in their own time, and stay at the end.
        val typed = Title(1, Words("Hello"), 0, 4 * SECOND, Entry.TYPE, inTime = 2 * SECOND)
        assertEquals(.5f, typed.pose(SECOND)!!.part, .01f)
        assertEquals(1f, typed.pose(3_999_000)!!.part, .01f)
        for (e in Entry.values()) for (x in Entry.values()) for (at in 0 until 4 * SECOND step 50_000) {
            val p = Title(1, Words("Hi"), 0, 4 * SECOND, e, exit = x, inTime = 700_000, outTime = 300_000).pose(at)!!
            assertTrue("$e $x $at", p.alpha in 0f..1f && p.scale > 0 && p.part in 0f..1f)
        }
    }

    @Test fun aCopiedTitleGoesToARowOfItsOwn() {
        val f = Film(titles = listOf(Title(1, Words("A"), 0, 3 * SECOND), Title(2, Words("B"), 5 * SECOND, 6 * SECOND, lane = 2)))
        val two = f.titleTwice(1)
        val copy = two.titles.last()
        assertEquals(3, copy.id); assertEquals(1, copy.lane); assertEquals(0L, copy.start); assertEquals(3 * SECOND, copy.end)
        // A title over both rows gets a row below the lower one.
        val wide = Film(titles = listOf(Title(1, Words("A"), 0, 6 * SECOND), Title(2, Words("B"), SECOND, 2 * SECOND, lane = 1))).titleTwice(1)
        assertEquals(2, wide.titles.last().lane)
        // Lower rows are drawn last, over the rows above them.
        assertEquals(listOf(1, 3, 2), two.layered.map { it.id })
    }

    @Test fun aTitleGoesDownARowEvenWhenItIsAlone() {
        val one = Film(titles = listOf(Title(1, Words("A"), SECOND, 2 * SECOND)))
        val down = one.titleTo(1, SECOND, 1)
        assertEquals(1, down.titles[0].lane)
        assertEquals(1, down.titleTo(1, SECOND, 5).titles[0].lane)
        assertEquals(0, down.titleTo(1, SECOND, 0).titles[0].lane)
        assertEquals(0, one.titleTo(1, SECOND, -2).titles[0].lane)
        // Two titles make at most three rows, one of them empty; time stays inside the film.
        val two = Film(titles = listOf(Title(1, Words("A"), 0, SECOND), Title(2, Words("B"), 0, SECOND, lane = 1)))
        assertEquals(2, two.titleTo(2, 0, 9).titles[1].lane)
        assertEquals(0L, two.titleTo(1, -5 * SECOND, 0).titles[0].start)
        assertEquals(SECOND, two.titleTo(1, -5 * SECOND, 0).titles[0].end)
    }

    @Test fun stylesChangeOnlyTheLook() {
        val w = Words("สวัสดี", x = .2f, y = .7f, size = .2f, turn = 15f)
        for (st in Words.STYLES) {
            val s = w.styled(st)
            assertEquals(w.text, s.text); assertEquals(w.x, s.x, 0f); assertEquals(w.y, s.y, 0f); assertEquals(w.size, s.size, 0f); assertEquals(w.turn, s.turn, 0f)
            assertEquals(st.color, s.color); assertEquals(st.font, s.font)
        }
        assertEquals(Words.STYLES.size, Words.STYLES.toSet().size)
    }

    @Test fun ownAlbumsAreKeptAsText() {
        val l = listOf(Group(2, "Trip to Chiang Mai", listOf(5, 3, 9)), Group(1, "", emptyList()), Group(7, "เที่ยว\tทะเล\nปี 2026", listOf(1)))
        val back = Groups.read(Groups.write(l))
        assertEquals(3, back.size)
        assertEquals(l[0], back[0]); assertEquals(l[1], back[1])
        assertEquals("เที่ยว ทะเล ปี 2026", back[2].name)
        assertEquals(listOf(1L), back[2].items)
        assertEquals(emptyList<Group>(), Groups.read(""))
        assertEquals(listOf(5L, 3L, 9L, 4L), l[0].with(listOf(3, 4, 4)).items)
        assertEquals(listOf(5L), l[0].without(listOf(3, 9, 12)).items)
    }

    @Test fun collageLayoutsFillTheSheetWithoutOverlapping() {
        for ((n, layouts) in Layouts.all) {
            assertTrue(layouts.isNotEmpty())
            layouts.forEachIndexed { k, boxes ->
                assertEquals("$n/$k", n, boxes.size)
                for (b in boxes) assertTrue("$n/$k $b", b.l >= -1e-4f && b.t >= -1e-4f && b.r <= 1.0001f && b.b <= 1.0001f && b.w > .05f && b.h > .05f)
                assertEquals("$n/$k", 1f, boxes.sumOf { (it.w * it.h).toDouble() }.toFloat(), .002f)
                for (i in boxes.indices) for (j in i + 1 until boxes.size) {
                    val a = boxes[i]; val c = boxes[j]
                    val over = maxOf(0f, minOf(a.r, c.r) - maxOf(a.l, c.l)) * maxOf(0f, minOf(a.b, c.b) - maxOf(a.t, c.t))
                    assertTrue("$n/$k $a $c", over < 1e-4f)
                }
            }
            assertEquals("No layout twice for $n", layouts.size, layouts.map { l -> l.map { listOf(Math.round(it.l * 100), Math.round(it.t * 100), Math.round(it.r * 100), Math.round(it.b * 100)) }.toSet() }.toSet().size)
        }
    }
}
