package com.ingun.photos

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import java.nio.file.Files

/** CloudShare between two phones in one test: the offer, the same four digits, the answer and the files. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CloudShareTest {
    private class Side(name: String, val yes: Boolean) : CloudShare.Host {
        val work: File = Files.createTempDirectory("cs-$name").toFile()
        lateinit var share: CloudShare
        val arrived = mutableListOf<File>()
        var complete = false
        var result = ""
        var code = ""
        override val name = name
        override val identityFile = File(work, "id.json")
        override val inbox = File(work, "inbox")
        override fun changed() {
            share.offer?.let { o -> if (o.code.isNotEmpty() && code.isEmpty()) { code = o.code; share.answer(o, yes) } }
        }
        override fun arrived(from: String, files: List<File>, complete: Boolean) {
            val kept = File(work, "kept").apply { mkdirs() }
            files.forEach { arrived += it.copyTo(File(kept, it.name)) }
            this.complete = complete
        }
        override fun sent(result: String, to: String, count: Int) { this.result = "$result $count" }
    }

    private fun pair(yes: Boolean): Pair<Side, Side> {
        val a = Side("a", true).apply { share = CloudShare(this); share.start() }
        val b = Side("b", yes).apply { share = CloudShare(this); share.start() }
        return a to b
    }

    private fun waitFor(what: () -> Boolean) {
        val until = System.currentTimeMillis() + 30_000
        while (!what() && System.currentTimeMillis() < until) Thread.sleep(50)
    }

    @Test fun filesArriveAfterTheOfferIsAccepted() {
        val (a, b) = pair(true)
        val photo = File(a.work, "ภาพ วันเกิด.jpg").apply { writeBytes(ByteArray(900_000) { it.toByte() }) }
        val film = File(a.work, "clip.mp4").apply { writeText("film") }
        val there = CloudShare.Device(b.share.fingerprint, "b", "android", b.share.port, listOf("127.0.0.1"))
        a.share.send(there, listOf(photo, photo, film).map { f -> CloudShare.Source(f.name, f.length()) { f.inputStream() } })
        waitFor { a.result.isNotEmpty() && b.complete }
        assertEquals("sent 3", a.result)
        assertEquals(listOf("clip.mp4", "ภาพ วันเกิด (2).jpg", "ภาพ วันเกิด.jpg"), b.arrived.map { it.name }.sorted())
        assertTrue(b.arrived.first { it.name == "ภาพ วันเกิด.jpg" }.readBytes().contentEquals(photo.readBytes()))
        assertEquals(4, b.code.length)
        a.share.stop(); b.share.stop()
    }

    @Test fun nothingArrivesWhenTheOfferIsDeclined() {
        val (a, b) = pair(false)
        val photo = File(a.work, "a.jpg").apply { writeText("photo") }
        a.share.send(CloudShare.Device(b.share.fingerprint, "b", "android", b.share.port, listOf("127.0.0.1")), listOf(CloudShare.Source(photo.name, photo.length()) { photo.inputStream() }))
        waitFor { a.result.isNotEmpty() }
        assertEquals("declined 0", a.result)
        assertTrue(b.arrived.isEmpty())
        a.share.stop(); b.share.stop()
    }

    @Test fun aDeviceWithAnotherCertificateIsRefused() {
        val (a, b) = pair(true)
        val photo = File(a.work, "a.jpg").apply { writeText("photo") }
        a.share.send(CloudShare.Device("0".repeat(64), "b", "android", b.share.port, listOf("127.0.0.1")), listOf(CloudShare.Source(photo.name, photo.length()) { photo.inputStream() }))
        waitFor { a.result.isNotEmpty() }
        assertEquals("unreachable 0", a.result)
        assertEquals("", b.code)
        a.share.stop(); b.share.stop()
    }

    @Test fun pathsStayInsideTheSession() {
        val root = File("/tmp/session")
        assertEquals(File(root, "a/b.jpg"), CloudShare.resolve(root, "/a/b.jpg"))
        for (bad in listOf("/../x", "/a/../../x", "/./x", "/a\\..\\x", "/c:x")) assertNull(bad, CloudShare.resolve(root, bad))
    }

    @Test fun queriesAreWrittenAsDartWritesThem() {
        assertEquals("%2F%E0%B8%A0+1%2B%25.jpg", CloudShare.Http.encode("/ภ 1+%.jpg"))
        assertEquals("/ภ 1+%.jpg", CloudShare.Http.decode(CloudShare.Http.encode("/ภ 1+%.jpg")))
    }
}
