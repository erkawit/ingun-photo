package com.ingun.photos

import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.io.RandomAccessFile
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException
import java.net.URLDecoder
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.Principal
import java.security.PrivateKey
import java.security.SecureRandom
import java.security.Signature
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.security.spec.ECGenParameterSpec
import java.security.spec.PKCS8EncodedKeySpec
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocket
import javax.net.ssl.X509ExtendedKeyManager
import javax.net.ssl.X509TrustManager

/**
 * CloudShare: sends photos and videos straight to devices nearby and takes in what they send. It speaks the same
 * language as CloudShare in IngUn Explorer and in IngUn Photos on computers, so all of them send to each other.
 *
 * Devices on the same network find each other with a small message every two seconds. One offers files, the other
 * accepts, and the files travel over an encrypted link to the certificate that the receiver announced. Both screens
 * show the same four digits. The sender commits to its half of the digits before it sees the other half, so someone
 * in between cannot try until they match. Nobody types a password: the receiver decides each time.
 *
 * This file uses nothing of Android, so that it can be tried against the other apps on any computer.
 */
class CloudShare(private val host: Host) {
    interface Host {
        /** What others see this device as. */
        val name: String
        /** Where the key of this device is kept. */
        val identityFile: File
        /** A folder of the app's own, where files arrive before they find their place. */
        val inbox: File
        /** Something that the screen shows has changed. Any thread. */
        fun changed()
        /** Everything has arrived, or the sender stopped. The files are still in the inbox; the host moves them. */
        fun arrived(from: String, files: List<File>, complete: Boolean)
        /** How a sending ended: sent, declined, unreachable, failed or cancelled. */
        fun sent(result: String, to: String, count: Int)
    }

    class Device(val fingerprint: String, val name: String, val system: String, val port: Int, val addresses: List<String>) {
        @Volatile var seen = System.currentTimeMillis()
    }

    /** Somebody wants to send files here. */
    class Offer internal constructor(val id: String, internal val nonce: String, internal val commit: String) {
        @Volatile internal var heard = System.currentTimeMillis()
        var from = ""; internal set
        var first = ""; internal set
        var count = 0L; internal set
        var bytes = 0L; internal set
        var code = ""; internal set
        internal var ticket = ""
        @Volatile internal var yes: Boolean? = null
    }

    class Sending(val to: String, val count: Int, val total: Long) {
        @Volatile var code = ""
        @Volatile var sending = false
        val done = AtomicLong()
        internal val cancel = AtomicBoolean()
    }

    /** A file to send: its name there, its size and how to read it. */
    class Source(val name: String, val size: Long, val open: () -> InputStream)

    private class Session(val dir: File, val key: String, val limit: Long, val from: String) {
        @Volatile var last = System.currentTimeMillis()
        val received = AtomicLong()
        val nonces: MutableSet<String> = ConcurrentHashMap.newKeySet()
    }

    @Volatile var running = false; private set
    @Volatile var offer: Offer? = null; private set
    @Volatile var sending: Sending? = null; private set
    val devices = ConcurrentHashMap<String, Device>()
    private val greeted = ConcurrentHashMap<String, Offer>()
    private val greetings = ArrayList<Long>()
    private val sessions = ConcurrentHashMap<String, Session>()
    private val told = ConcurrentHashMap<InetAddress, Long>()
    private val fails = ConcurrentHashMap<InetAddress, LongArray>()
    private var identity: Identity? = null
    private var server: ServerSocket? = null
    private var ear: DatagramSocket? = null
    @Volatile private var generation = 0
    val port get() = server?.localPort ?: 0
    val fingerprint get() = identity?.fingerprint ?: ""

    /** The sessions now receiving: who from and how much came. */
    val incoming get() = sessions.values.map { it.from to it.received.get() }

    // ---- starting and stopping

    @Synchronized fun start() {
        if (running) return
        val id = Identity.load(host.identityFile)
        identity = id
        val ctx = SSLContext.getInstance("TLS")
        ctx.init(arrayOf(id.keys()), null, null)
        val s = ctx.serverSocketFactory.createServerSocket(0)
        server = s
        running = true
        val g = ++generation
        host.changed()
        Thread({ serve(s, g) }, "cloudshare-door").apply { isDaemon = true }.start()
        Thread({ listen(g) }, "cloudshare-ear").apply { isDaemon = true }.start()
        Thread({
            while (live(g)) {
                try { tick() } catch (_: Exception) {}
                Thread.sleep(2000)
            }
        }, "cloudshare-tick").apply { isDaemon = true }.start()
    }

    @Synchronized fun stop() {
        if (!running) return
        running = false
        generation++
        sending?.cancel?.set(true)
        offer = null
        greeted.clear()
        devices.clear()
        try { server?.close() } catch (_: IOException) {}
        try { ear?.close() } catch (_: Exception) {}
        server = null
        ear = null
        for (k in sessions.keys.toList()) finish(k, false)
        host.changed()
    }

    private fun live(g: Int) = running && generation == g

    private fun me(): JSONObject = JSONObject().put("app", "ingun").put("v", 1).put("id", fingerprint).put("name", host.name).put("os", "android")
        .put("port", port).put("ips", JSONArray(addresses().take(6).map { it.first.hostAddress })).put("host", 0)

    // ---- being found, and finding others

    private fun tick() {
        announce(null)
        val now = System.currentTimeMillis()
        var change = devices.values.removeIf { now - it.seen > 14_000 }
        offer?.let { if (now - it.heard > if (it.yes == true) PATIENCE else 12_000) { offer = null; change = true } }
        for ((k, s) in sessions.entries.toList()) if (now - s.last > QUIET) finish(k, false)
        if (change) host.changed()
    }

    /** A device can sit on several networks at once, and a message to all leaves through only one of them. */
    private fun announce(to: InetAddress?) {
        if (!running) return
        val msg = me().toString().toByteArray()
        for ((a, broadcast) in addresses()) {
            try {
                DatagramSocket(InetSocketAddress(a, 0)).use { u ->
                    u.broadcast = true
                    val targets = if (to != null) listOf(to) else listOfNotNull(
                        InetAddress.getByName("255.255.255.255"),
                        InetAddress.getByAddress(a.address.copyOf().also { it[3] = 255.toByte() }),
                        broadcast).distinct()
                    for (t in targets) u.send(DatagramPacket(msg, msg.size, t, BEACON_PORT))
                }
            } catch (_: Exception) {}
        }
    }

    private fun listen(g: Int) {
        val u = try {
            DatagramSocket(null).apply { reuseAddress = true; broadcast = true; soTimeout = 1000; bind(InetSocketAddress(BEACON_PORT)) }
        } catch (_: Exception) { return } // Another app holds the port. Others still answer when this one announces itself.
        ear = u
        val buf = ByteArray(4096)
        while (live(g)) {
            val p = DatagramPacket(buf, buf.size)
            try { u.receive(p) } catch (_: SocketTimeoutException) { continue } catch (_: IOException) { break }
            heard(String(p.data, 0, p.length), p.address)
        }
        u.close()
    }

    /** Something came in on the beacon port. */
    fun heard(text: String, from: InetAddress) {
        val j = try { JSONObject(text) } catch (_: Exception) { return }
        if (j.optString("app") == "ingun" && j.optInt("ask") == 1) {
            if (mayTell(from)) announce(from)
            return
        }
        val d = parse(j, from.hostAddress) ?: return
        // Messages to all come back to whoever sent them.
        if (d.fingerprint == fingerprint) return
        val old = devices.put(d.fingerprint, d)
        if (old == null || old.name != d.name) host.changed()
        // Messages to all may get through in one direction only.
        if (old == null && mayTell(from)) announce(from)
    }

    /** The answer is larger than the question, so a forged sender must not turn it into a flood. */
    private fun mayTell(a: InetAddress): Boolean {
        if (a !is Inet4Address || !(a.isSiteLocalAddress || a.isLinkLocalAddress)) return false
        val now = System.currentTimeMillis()
        told.values.removeIf { now - it >= 1000 }
        if (told.size >= 64 || told.putIfAbsent(a, now) != null) return false
        return true
    }

    // ---- the door: messages and files from others

    private fun serve(s: ServerSocket, g: Int) {
        while (live(g)) {
            val c = try { s.accept() } catch (_: IOException) { break }
            Thread({ try { door(c) } catch (_: Exception) {} finally { try { c.close() } catch (_: IOException) {} } }, "cloudshare-visit").apply { isDaemon = true }.start()
        }
    }

    private fun door(c: Socket) {
        c.soTimeout = 60_000
        c.tcpNoDelay = true
        val input = BufferedInputStream(c.getInputStream(), 256 shl 10)
        val out = c.getOutputStream()
        while (true) {
            val head = Http.readRequest(input) ?: return
            val body = Http.Body(input, head.body())
            val (status, answer) = when {
                head.header("x-ingun-session")?.let { sessions.containsKey(it) } == true ->
                    files(head, head.header("x-ingun-session")!!, body, c.inetAddress)
                head.method == "POST" && head.path == "/nearby" -> message(body)
                else -> 404 to ByteArray(0)
            }
            body.drain()
            Http.respond(out, status, answer)
        }
    }

    private fun message(body: InputStream): Pair<Int, ByteArray> {
        val raw = Http.readAll(body, 8193)
        if (raw.size > 8192) return 400 to ByteArray(0)
        val m = try { JSONObject(String(raw)) } catch (_: Exception) { return 400 to ByteArray(0) }
        val a = try { answer(m) } catch (_: Exception) { null } ?: return 400 to ByteArray(0)
        return 200 to a.toString().toByteArray()
    }

    /** Few enough a minute that a device in between cannot try until the check code happens to match. */
    @Synchronized private fun mayGreet(): Boolean {
        val now = System.currentTimeMillis()
        greetings.removeAll { now - it > 60_000 }
        greeted.values.removeIf { now - it.heard > 12_000 }
        if (greetings.size >= 30 || greeted.size >= 8) return false
        greetings.add(now)
        return true
    }

    /** Answers one message. Everything comes over the encrypted link. */
    fun answer(m: JSONObject): JSONObject? {
        if (!running) return JSONObject()
        val o = offer?.takeIf { it.id == m.optString("id") }
        o?.heard = System.currentTimeMillis()
        return when (m.optString("do")) {
            "info" -> me()
            "hello" -> {
                val commit = m.optString("commit").ifEmpty { return null }
                if (offer != null || !mayGreet()) return JSONObject()
                val n = Offer(random(9), random(12), commit)
                greeted[n.id] = n
                JSONObject().put("id", n.id).put("nonce", n.nonce)
            }
            "offer" -> {
                val g = greeted.remove(m.optString("id")) ?: return JSONObject()
                val nonce = m.getString("nonce")
                val ticket = m.getString("ticket")
                if (offer != null || sha256("$nonce$ticket") != g.commit) return JSONObject()
                g.heard = System.currentTimeMillis()
                g.from = clean(m.getString("name"), 40)
                g.first = clean(m.getString("first"), 60)
                g.count = maxOf(1L, m.getLong("count"))
                g.bytes = maxOf(0L, m.getLong("bytes"))
                g.ticket = ticket
                g.code = checkCode(fingerprint, nonce, g.nonce, ticket)
                offer = g
                host.changed()
                JSONObject().put("ok", true)
            }
            "status" -> {
                o ?: return JSONObject()
                if (o.yes == false) { offer = null; host.changed() }
                when (o.yes) {
                    null -> JSONObject().put("state", "waiting")
                    true -> JSONObject().put("state", "yes").put("failed", false)
                    false -> JSONObject().put("state", "no")
                }
            }
            "withdraw" -> {
                o ?: return JSONObject()
                offer = null
                host.changed()
                JSONObject().put("ok", true)
            }
            "claim" -> {
                if (o == null || o.yes != true || sha256(m.optString("ticket")) != o.ticket) return JSONObject()
                offer = null
                val a = openSession(o)
                host.changed()
                a
            }
            "finish" -> {
                val key = m.optString("session")
                if (sessions[key]?.key?.let { it == m.optString("key") } == true) finish(key, m.optBoolean("complete"))
                JSONObject().put("ok", true)
            }
            else -> JSONObject()
        }
    }

    /** The person's answer to [offer]. */
    fun answer(o: Offer, yes: Boolean) {
        if (o.yes == null) o.yes = yes
        o.heard = System.currentTimeMillis()
        if (!yes && offer === o) offer = null
        host.changed()
    }

    private fun openSession(o: Offer): JSONObject {
        val dir = File(host.inbox, ".ingun-" + random(6))
        if (!dir.mkdirs()) throw IOException("no room")
        val session = random(24)
        val key = random(24).uppercase()
        // Files may grow a little between the offer and the sending, and a broken transfer starts over.
        sessions[session] = Session(dir, key, o.bytes * 3 + (64L shl 20), o.from)
        return JSONObject().put("session", session).put("key", key)
    }

    /** Whether a file request is signed with the key of its session. Freshness comes from the nonce. */
    private fun signed(h: Http.Head, s: Session): Boolean {
        val parts = (h.header("x-ingun-auth") ?: "").split(':')
        if (parts.size != 3) return false
        val want = hmac(s.key, "${h.method}\n${h.target}\n${parts[0]}\n${parts[1]}")
        return MessageDigest.isEqual(want.toByteArray(), parts[2].toByteArray()) && s.nonces.add(parts[0])
    }

    private fun files(h: Http.Head, key: String, body: InputStream, peer: InetAddress): Pair<Int, ByteArray> {
        val s = sessions[key] ?: return 404 to ByteArray(0)
        val now = System.currentTimeMillis()
        val f = fails[peer]
        if (f != null && f[0] >= 10 && now - f[1] < 60_000) return 403 to ByteArray(0)
        s.last = now
        if (!signed(h, s)) {
            fails[peer] = if (f == null || now - f[1] >= 60_000) longArrayOf(1, now) else longArrayOf(f[0] + 1, f[1])
            return 403 to ByteArray(0)
        }
        fails.remove(peer)
        val path = resolve(s.dir, h.query("path") ?: "/") ?: return 400 to ByteArray(0)
        if (h.method != "GET" && path == s.dir && h.path != "/mkdir") return 405 to ByteArray(0)
        return try {
            when ("${h.method} ${h.path}") {
                "GET /stat" -> 200 to (entry(path)?.toString() ?: "null").toByteArray()
                "GET /list" -> 200 to JSONArray((path.listFiles() ?: throw java.io.FileNotFoundException()).mapNotNull { entry(it) }).toString().toByteArray()
                "PUT /file" -> {
                    receive(path, h.query("start")?.toLongOrNull() ?: 0, (h.body() as? Http.Framing.Length)?.n, body, s)
                    200 to ByteArray(0)
                }
                "POST /mkdir" -> { path.mkdirs(); 200 to ByteArray(0) }
                "POST /rename" -> {
                    val to = resolve(s.dir, h.query("to") ?: "/")?.takeIf { it != s.dir } ?: return 400 to ByteArray(0)
                    if (to.exists() && h.query("replace") != "1") return 409 to "Already exists".toByteArray()
                    if (!path.renameTo(to)) throw IOException("could not rename")
                    200 to ByteArray(0)
                }
                "POST /delete" -> { path.deleteRecursively(); 200 to ByteArray(0) }
                else -> 404 to ByteArray(0)
            }
        } catch (_: java.io.FileNotFoundException) {
            404 to "Not found".toByteArray()
        } catch (e: IOException) {
            500 to (e.message ?: "error").toByteArray()
        }
    }

    private fun entry(f: File): JSONArray? = if (!f.exists()) null else JSONArray().put(f.name).put(if (f.isDirectory) 1 else 0).put(f.length()).put(f.lastModified()).put(0)

    /** Writes what arrives, counting it against what the sender announced. */
    private fun receive(path: File, start: Long, length: Long?, body: InputStream, s: Session) {
        RandomAccessFile(path, "rw").use { f ->
            f.setLength(start)
            f.seek(start)
            val buf = ByteArray(256 shl 10)
            var told = 0L
            while (true) {
                val n = body.read(buf)
                if (n < 0) break
                f.write(buf, 0, n)
                s.last = System.currentTimeMillis()
                if (s.received.addAndGet(n.toLong()) > s.limit) throw IOException("More data than announced")
                if (s.last - told > 250) { told = s.last; host.changed() }
            }
            if (length != null && f.length() != start + length) throw IOException("Incomplete upload")
        }
    }

    /** Ends a transfer, keeping what arrived whole. The host takes the files from there. */
    private fun finish(key: String, complete: Boolean) {
        val s = sessions.remove(key) ?: return
        s.dir.walkBottomUp().filter { it.isFile && it.name.endsWith(PART) }.forEach { it.delete() }
        val got = s.dir.listFiles()?.toList() ?: emptyList()
        host.changed()
        try { host.arrived(s.from, got, complete) } finally { s.dir.deleteRecursively() }
    }

    // ---- sending

    /** Offers the files to [d] and sends them. Returns at once; [Host.sent] tells how it ended. */
    fun send(d: Device, files: List<Source>) {
        if (!running || sending != null || files.isEmpty()) return
        val x = Sending(d.name, files.size, files.sumOf { it.size })
        sending = x
        host.changed()
        Thread({
            val (result, went) = try {
                "sent" to offerAndSend(d, files, x)
            } catch (_: Declined) {
                (if (x.cancel.get()) "cancelled" else "declined") to 0
            } catch (_: Unreachable) {
                "unreachable" to 0
            } catch (_: Exception) {
                (if (x.cancel.get()) "cancelled" else "failed") to 0
            }
            sending = null
            host.changed()
            host.sent(result, d.name, went)
        }, "cloudshare-send").apply { isDaemon = true }.start()
    }

    fun cancel() { sending?.cancel?.set(true) }

    class Declined : Exception()
    class Unreachable : Exception()

    /** The first of the device's addresses that answers. */
    private fun reach(d: Device): String? {
        val won = java.util.concurrent.ArrayBlockingQueue<String>(d.addresses.size + 1)
        val left = java.util.concurrent.CountDownLatch(d.addresses.size)
        for (a in d.addresses) Thread {
            try { Tls.connect(a, d.port, d.fingerprint, 3000).close(); won.offer(a) } catch (_: Exception) {} finally { left.countDown() }
        }.apply { isDaemon = true }.start()
        Thread { left.await(); won.offer("") }.apply { isDaemon = true }.start()
        return won.poll(6, java.util.concurrent.TimeUnit.SECONDS)?.ifEmpty { null }
    }

    private fun post(address: String, d: Device, m: JSONObject): JSONObject {
        Tls.connect(address, d.port, d.fingerprint, 10_000).use { s ->
            val body = m.toString().toByteArray()
            val r = Http.request(s, "POST", address, d.port, "/nearby", listOf("Content-Type" to "application/json"), body.size.toLong(), body.inputStream())
            if (r.first != 200) throw IOException("HTTP ${r.first}")
            return JSONObject(String(r.second))
        }
    }

    internal fun offerAndSend(d: Device, files: List<Source>, x: Sending): Int {
        val address = reach(d) ?: throw Unreachable()
        val names = uniqueNames(files.map { it.name })
        val nonce = random(12)
        val ticket = random(24)
        val ticketHash = sha256(ticket)
        val hello = post(address, d, JSONObject().put("do", "hello").put("commit", sha256("$nonce$ticketHash")))
        val oid = hello.optString("id").ifEmpty { throw IOException("The other device is busy") }
        val other = hello.optString("nonce").ifEmpty { throw IOException("The other device is busy") }
        x.code = checkCode(d.fingerprint, nonce, other, ticketHash)
        host.changed()
        val session: String
        val key: String
        try {
            post(address, d, JSONObject().put("do", "offer").put("id", oid).put("nonce", nonce).put("ticket", ticketHash).put("name", clean(host.name, 40))
                .put("os", "android").put("count", files.size).put("first", clean(names[0], 60)).put("bytes", x.total))
            val until = System.currentTimeMillis() + PATIENCE
            while (true) {
                Thread.sleep(500)
                if (x.cancel.get() || System.currentTimeMillis() > until) throw Declined()
                when (post(address, d, JSONObject().put("do", "status").put("id", oid)).optString("state")) {
                    "yes" -> break
                    "waiting" -> {}
                    else -> throw Declined()
                }
            }
            val j = post(address, d, JSONObject().put("do", "claim").put("id", oid).put("ticket", ticket))
            session = j.optString("session").ifEmpty { throw Unreachable() }
            key = j.optString("key").ifEmpty { throw Unreachable() }
        } catch (e: Exception) {
            try { post(address, d, JSONObject().put("do", "withdraw").put("id", oid)) } catch (_: Exception) {}
            throw e
        }
        x.sending = true
        host.changed()
        var went = 0
        var ok = false
        try {
            for ((f, name) in files.zip(names)) {
                if (x.cancel.get()) throw Declined()
                upload(address, d, session, key, f, name, x)
                went++
            }
            ok = true
        } finally {
            try { post(address, d, JSONObject().put("do", "finish").put("session", session).put("key", key).put("complete", ok)) } catch (_: Exception) {}
        }
        return went
    }

    private fun signedRequest(address: String, d: Device, session: String, key: String, method: String, target: String, length: Long, body: InputStream) {
        Tls.connect(address, d.port, d.fingerprint, 10_000).use { s ->
            val nonce = random(18)
            val time = System.currentTimeMillis()
            val auth = "$nonce:$time:" + hmac(key, "$method\n$target\n$nonce\n$time")
            val r = Http.request(s, method, address, d.port, target, listOf("x-ingun-session" to session, "x-ingun-auth" to auth), length, body)
            if (r.first != 200) throw IOException("HTTP ${r.first}: ${String(r.second)}")
        }
    }

    /** Written under a temporary name first, so that an interrupted transfer never leaves a broken file. */
    private fun upload(address: String, d: Device, session: String, key: String, f: Source, name: String, x: Sending) {
        val part = "/$name$PART"
        f.open().use { raw ->
            val counted = object : InputStream() {
                override fun read(): Int = throw UnsupportedOperationException()
                override fun read(b: ByteArray, off: Int, len: Int): Int {
                    if (x.cancel.get()) throw Declined()
                    val n = raw.read(b, off, len)
                    if (n > 0) { x.done.addAndGet(n.toLong()); changedNow() }
                    return n
                }
            }
            signedRequest(address, d, session, key, "PUT", "/file?path=${Http.encode(part)}&start=0", f.size, counted)
        }
        signedRequest(address, d, session, key, "POST", "/rename?path=${Http.encode(part)}&to=${Http.encode("/$name")}", 0, ByteArray(0).inputStream())
    }

    private var toldAt = 0L
    private fun changedNow() {
        val now = System.currentTimeMillis()
        if (now - toldAt > 250) { toldAt = now; host.changed() }
    }

    companion object {
        const val BEACON_PORT = 42044
        const val PART = ".ingunpart"
        /** How long a sender waits for the person on the other side. */
        const val PATIENCE = 60_000L
        /** A transfer that stays silent this long ends. */
        const val QUIET = 120_000L

        private val rng = SecureRandom()

        fun random(bytes: Int): String = hex(ByteArray(bytes).also { rng.nextBytes(it) })
        fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }
        fun sha256(s: String) = sha256(s.toByteArray())
        fun sha256(b: ByteArray): String = hex(MessageDigest.getInstance("SHA-256").digest(b))
        fun hmac(key: String, message: String): String =
            hex(Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(key.toByteArray(), "HmacSHA256")) }.doFinal(message.toByteArray()))

        /** The four digits both screens show. */
        fun checkCode(fingerprint: String, nonce: String, other: String, ticketHash: String): String {
            val h = MessageDigest.getInstance("SHA-256").digest(listOf(fingerprint, nonce, other, ticketHash).joinToString("\n").toByteArray())
            val n = ((h[0].toLong() and 255) shl 24) or ((h[1].toLong() and 255) shl 16) or ((h[2].toLong() and 255) shl 8) or (h[3].toLong() and 255)
            return "%04d".format(n % 10000)
        }

        /** Text from another device, without control and direction characters. */
        fun clean(s: String, most: Int): String {
            val c = s.filterNot { it.isISOControl() || it in '\u202a'..'\u202e' || it in '\u2066'..'\u2069' }
            val cut = c.codePoints().limit(most.toLong()).toArray().let { String(it, 0, it.size) }.trim()
            return cut.ifEmpty { "?" }
        }

        /** Reads an announcement, as IngUn Explorer writes it. */
        fun parse(j: JSONObject, from: String?): Device? {
            if (j.optString("app") != "ingun" || j.optInt("v") != 1) return null
            val id = j.optString("id")
            if (!Regex("^[0-9a-f]{64}$").matches(id)) return null
            val port = j.optInt("port")
            if (port !in 1..65535 || !j.has("name")) return null
            val ips = j.optJSONArray("ips")?.let { a -> (0 until minOf(a.length(), 8)).map { a.optString(it) } }.orEmpty().filter { Regex("^[0-9.]+$|^[0-9a-fA-F:]+$").matches(it) }
            return Device(id, clean(j.optString("name"), 60), j.optString("os"), port, (listOfNotNull(from) + ips).distinct().take(8))
        }

        /** Maps a path of the other device into the folder of the session; null when it would lead out of it. */
        fun resolve(root: File, remote: String): File? {
            var f = root
            for (part in remote.split('/').filter { it.isNotEmpty() }) {
                if (part == "." || part == ".." || part.any { it == '\\' || it == ':' || it.isISOControl() }) return null
                f = File(f, part)
            }
            return f
        }

        /** Names as they arrive: two files of the same name must not take each other's place. */
        fun uniqueNames(names: List<String>): List<String> {
            val taken = HashSet<String>()
            return names.map { name ->
                val dot = name.lastIndexOf('.').takeIf { it > 0 } ?: name.length
                var n = name
                var i = 2
                while (!taken.add(n.lowercase())) n = name.substring(0, dot) + " (${i++})" + name.substring(dot)
                n
            }
        }

        /** Addresses others can use to reach this device, with where to send a message to all on that network. */
        fun addresses(): List<Pair<InetAddress, InetAddress?>> = try {
            NetworkInterface.getNetworkInterfaces().toList().filter { it.isUp && !it.isLoopback }
                .flatMap { i -> i.interfaceAddresses.filter { it.address is Inet4Address }.map { it.address to it.broadcast } }
        } catch (_: Exception) { emptyList() }
    }

    /** This device's CloudShare identity, made the same way as in IngUn Explorer. */
    class Identity(val cert: X509Certificate, val key: PrivateKey) {
        val fingerprint: String = sha256(cert.encoded)

        fun keys() = object : X509ExtendedKeyManager() {
            override fun getClientAliases(t: String?, i: Array<out Principal>?) = null
            override fun chooseClientAlias(t: Array<out String>?, i: Array<out Principal>?, s: Socket?) = null
            override fun getServerAliases(t: String?, i: Array<out Principal>?) = arrayOf("me")
            override fun chooseServerAlias(t: String?, i: Array<out Principal>?, s: Socket?) = "me"
            override fun chooseEngineServerAlias(t: String?, i: Array<out Principal>?, e: javax.net.ssl.SSLEngine?) = "me"
            override fun getCertificateChain(a: String?) = arrayOf(cert)
            override fun getPrivateKey(a: String?) = key
        }

        companion object {
            fun load(f: File): Identity {
                try {
                    val j = JSONObject(f.readText())
                    return Identity(certificate(unhex(j.getString("cert"))), KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(unhex(j.getString("key")))))
                } catch (_: Exception) {} // First use, or a damaged file.
                val made = create()
                f.parentFile?.mkdirs()
                val part = File(f.path + ".part")
                part.writeText(JSONObject().put("cert", hex(made.cert.encoded)).put("key", hex(made.key.encoded)).toString())
                part.renameTo(f)
                return made
            }

            private fun certificate(der: ByteArray) = CertificateFactory.getInstance("X.509").generateCertificate(der.inputStream()) as X509Certificate
            private fun unhex(s: String) = ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }

            fun create(): Identity {
                val pair = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1"), rng) }.generateKeyPair()
                val signedWith = seq(oid(0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x04, 0x03, 0x02)) // ECDSA with SHA-256
                val name = seq(tlv(0x31, seq(oid(0x55, 0x04, 0x03), tlv(0x0C, "IngUn CloudShare".toByteArray()))))
                val serial = ByteArray(16).also { rng.nextBytes(it) }
                serial[0] = (1 + (serial[0].toInt() and 255) % 126).toByte()
                val body = seq(
                    tlv(0xA0, tlv(0x02, byteArrayOf(2))), // version 3
                    tlv(0x02, serial),
                    signedWith,
                    name,
                    seq(tlv(0x17, "200101000000Z".toByteArray()), tlv(0x18, "99991231235959Z".toByteArray())),
                    name,
                    pair.public.encoded, // already the key with its curve, as a certificate holds it
                )
                val sig = Signature.getInstance("SHA256withECDSA").apply { initSign(pair.private, rng); update(body) }.sign()
                val der = seq(body, signedWith, tlv(0x03, byteArrayOf(0) + sig))
                return Identity(certificate(der), pair.private)
            }

            private fun tlv(tag: Int, v: ByteArray): ByteArray {
                val n = v.size
                val len = when {
                    n < 128 -> byteArrayOf(n.toByte())
                    n < 256 -> byteArrayOf(0x81.toByte(), n.toByte())
                    else -> byteArrayOf(0x82.toByte(), (n shr 8).toByte(), n.toByte())
                }
                return byteArrayOf(tag.toByte()) + len + v
            }

            private fun seq(vararg parts: ByteArray) = tlv(0x30, parts.fold(ByteArray(0)) { a, b -> a + b })
            private fun oid(vararg v: Int) = tlv(0x06, ByteArray(v.size) { v[it].toByte() })
        }
    }

    /** The encrypted link: each side trusts exactly the certificate whose hash it was told. */
    object Tls {
        fun connect(host: String, port: Int, fingerprint: String, timeout: Int): SSLSocket {
            val trust = object : X509TrustManager {
                override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) = throw java.security.cert.CertificateException()
                override fun checkServerTrusted(chain: Array<out X509Certificate>, authType: String?) {
                    if (chain.isEmpty() || sha256(chain[0].encoded) != fingerprint) throw java.security.cert.CertificateException("This is not the expected device")
                }
                override fun getAcceptedIssuers() = arrayOf<X509Certificate>()
            }
            val ctx = SSLContext.getInstance("TLS").apply { init(null, arrayOf(trust), null) }
            val raw = Socket()
            try {
                raw.connect(InetSocketAddress(InetAddress.getByName(host), port), timeout)
                raw.soTimeout = 20_000
                raw.tcpNoDelay = true
                val s = ctx.socketFactory.createSocket(raw, host, port, true) as SSLSocket
                s.startHandshake()
                return s
            } catch (e: Exception) {
                raw.close()
                throw e
            }
        }
    }

    /** Just enough HTTP/1.1 for CloudShare, over the encrypted link. */
    object Http {
        sealed interface Framing {
            data class Length(val n: Long) : Framing
            data object Chunked : Framing
            data object UntilClosed : Framing
        }

        class Head(val method: String, val target: String, val headers: List<Pair<String, String>>) {
            fun header(name: String) = headers.firstOrNull { it.first.equals(name, true) }?.second
            val path get() = target.substringBefore('?')
            fun query(key: String): String? = target.substringAfter('?', "").split('&').map { it.substringBefore('=') to it.substringAfter('=', "") }
                .firstOrNull { decode(it.first) == key }?.let { decode(it.second) }
            fun body(): Framing = when {
                header("transfer-encoding")?.contains("chunked", true) == true -> Framing.Chunked
                else -> Framing.Length(header("content-length")?.toLongOrNull() ?: 0)
            }
        }

        fun line(i: InputStream): String? {
            val b = ByteArrayOutputStream()
            while (true) {
                val c = i.read()
                if (c < 0) return if (b.size() == 0) null else throw IOException("cut short")
                if (c == '\n'.code) break
                b.write(c)
                if (b.size() > 16 shl 10) throw IOException("line too long")
            }
            return b.toString("UTF-8").trimEnd('\r')
        }

        private fun headers(i: InputStream): List<Pair<String, String>> {
            val list = ArrayList<Pair<String, String>>()
            while (true) {
                val l = line(i) ?: throw IOException("cut short")
                if (l.isEmpty()) return list
                if (list.size > 100) throw IOException("too many headers")
                val c = l.indexOf(':')
                if (c > 0) list.add(l.substring(0, c).trim() to l.substring(c + 1).trim())
            }
        }

        fun readRequest(i: InputStream): Head? {
            val first = line(i) ?: return null
            val w = first.split(' ')
            if (w.size < 2 || !w[1].startsWith("/")) throw IOException("not a request")
            return Head(w[0], w[1], headers(i))
        }

        /** One body, read in pieces. */
        class Body(private val i: InputStream, private val kind: Framing) : InputStream() {
            private var left = (kind as? Framing.Length)?.n ?: 0
            private var done = kind is Framing.Length && kind.n == 0L
            override fun read(): Int { val b = ByteArray(1); return if (read(b, 0, 1) < 0) -1 else b[0].toInt() and 255 }
            override fun read(b: ByteArray, off: Int, len: Int): Int {
                if (done) return -1
                if (len == 0) return 0
                when (kind) {
                    is Framing.Length -> {
                        val n = i.read(b, off, minOf(len.toLong(), left).toInt())
                        if (n < 0) throw IOException("cut short")
                        left -= n
                        done = left == 0L
                        return n
                    }
                    Framing.UntilClosed -> return i.read(b, off, len).also { if (it < 0) done = true }
                    Framing.Chunked -> {
                        if (left == 0L) {
                            val size = (line(i) ?: throw IOException("cut short")).substringBefore(';').trim().toLong(16)
                            if (size == 0L) {
                                while ((line(i) ?: throw IOException("cut short")).isNotEmpty()) {}
                                done = true
                                return -1
                            }
                            left = size
                        }
                        val n = i.read(b, off, minOf(len.toLong(), left).toInt())
                        if (n < 0) throw IOException("cut short")
                        left -= n
                        if (left == 0L) line(i)
                        return n
                    }
                }
            }
            fun drain() { val b = ByteArray(64 shl 10); while (read(b, 0, b.size) >= 0) {} }
        }

        fun readAll(i: InputStream, most: Int): ByteArray {
            val out = ByteArrayOutputStream()
            val b = ByteArray(8192)
            while (out.size() < most) {
                val n = i.read(b, 0, minOf(b.size, most - out.size()))
                if (n < 0) break
                out.write(b, 0, n)
            }
            return out.toByteArray()
        }

        fun respond(o: OutputStream, status: Int, body: ByteArray) {
            val reason = mapOf(200 to "OK", 400 to "Bad Request", 403 to "Forbidden", 404 to "Not Found", 405 to "Method Not Allowed", 409 to "Conflict")[status] ?: "Error"
            o.write("HTTP/1.1 $status $reason\r\nContent-Type: application/json\r\nContent-Length: ${body.size}\r\n\r\n".toByteArray())
            o.write(body)
            o.flush()
        }

        /** One request on a fresh connection. */
        fun request(s: Socket, method: String, host: String, port: Int, target: String, extra: List<Pair<String, String>>, length: Long, body: InputStream): Pair<Int, ByteArray> {
            val o = s.getOutputStream().buffered(256 shl 10)
            val head = StringBuilder("$method $target HTTP/1.1\r\nHost: $host:$port\r\nContent-Length: $length\r\nConnection: close\r\n")
            for ((k, v) in extra) head.append("$k: $v\r\n")
            o.write(head.append("\r\n").toString().toByteArray())
            val b = ByteArray(256 shl 10)
            var sent = 0L
            while (sent < length) {
                val n = body.read(b, 0, minOf(b.size.toLong(), length - sent).toInt())
                if (n < 0) throw IOException("the file got shorter")
                o.write(b, 0, n)
                sent += n
            }
            o.flush()
            val i = BufferedInputStream(s.getInputStream())
            val status = (line(i) ?: throw IOException("no answer")).split(' ').getOrNull(1)?.toIntOrNull() ?: throw IOException("not an answer")
            val h = Head("", "", headers(i))
            val kind = if (h.header("transfer-encoding") != null || h.header("content-length") != null) h.body() else Framing.UntilClosed
            return status to readAll(Body(i, kind), 1 shl 20)
        }

        /** Encodes a value for a query the way Dart does, so that both ends sign the same text. */
        fun encode(s: String): String = buildString {
            for (b in s.toByteArray()) {
                val c = b.toInt() and 255
                when {
                    c in 'A'.code..'Z'.code || c in 'a'.code..'z'.code || c in '0'.code..'9'.code || c == '-'.code || c == '.'.code || c == '_'.code || c == '~'.code -> append(c.toChar())
                    c == ' '.code -> append('+')
                    else -> append("%%%02X".format(c))
                }
            }
        }

        fun decode(s: String): String = try { URLDecoder.decode(s, "UTF-8") } catch (_: Exception) { s }
    }
}
