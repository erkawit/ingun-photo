package com.ingun.photos

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.annotation.OptIn
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.ExperimentalApi
import androidx.media3.common.util.UnstableApi
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import java.io.File

/** Writes a finished film. It goes on while the person uses other apps. */
@OptIn(UnstableApi::class, ExperimentalApi::class)
class Export : Service() {
    /** [quick] copies a video that was only cut, as [Film.quick] says, and needs no size, bitrate or kind. */
    class Job(val film: Film, val short: Int, val bitrate: Int, val smaller: Boolean, val name: String, val quick: Boolean = false)

    private var transformer: Transformer? = null
    private var file: File? = null

    override fun onBind(i: Intent?): IBinder? = null

    override fun onStartCommand(i: Intent?, flags: Int, id: Int): Int {
        if (i?.action == "stop") { stop(); return START_NOT_STICKY }
        val job = next
        val n = note(0)
        try {
            if (Build.VERSION.SDK_INT >= 35) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING)
            else if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC) else startForeground(1, n)
        } catch (e: Exception) { Log.w("Export", e) }
        if (job == null || transformer != null) { if (transformer == null) stopSelf(); return START_NOT_STICKY }
        next = null
        begin(job)
        return START_NOT_STICKY
    }

    private fun begin(job: Job) {
        val (w, h) = job.film.size(job.short)
        val out = File(cacheDir, "film-${System.nanoTime()}.mp4")
        file = out
        val listener = object : Transformer.Listener {
            override fun onCompleted(c: Composition, r: ExportResult) = keep(out, job.name)
            override fun onError(c: Composition, r: ExportResult, e: ExportException) { Log.e("Export", e.errorCodeName, e); out.delete(); end(State.Failed(e.errorCodeName)) }
        }
        val t = if (job.quick) {
            // Nothing is asked of the encoder, so the frames are copied as they are, in the kind of video they already are;
            // only the frames between a cut and the next key frame are encoded again, and only if the cut falls between key frames.
            Transformer.Builder(this)
                .setEncoderFactory(DefaultEncoderFactory.Builder(this).setEnableFallback(true).build())
                .experimentalSetTrimOptimizationEnabled(true)
                .addListener(listener).build()
        } else {
            val encoders = DefaultEncoderFactory.Builder(this).setEnableFallback(true).setRequestedVideoEncoderSettings(VideoEncoderSettings.Builder().setBitrate(job.bitrate).build()).build()
            Transformer.Builder(this)
                .setVideoMimeType(if (job.smaller) MimeTypes.VIDEO_H265 else MimeTypes.VIDEO_H264)
                .setAudioMimeType(MimeTypes.AUDIO_AAC)
                .setEncoderFactory(encoders)
                .addListener(listener).build()
        }
        transformer = t
        work.execute {
            // Pictures in titles are read before the first frame needs them.
            job.film.titles.forEach { Draw.prepare(this, it.text.picture) }
            main.post {
                if (transformer !== t) return@post
                runCatching { t.start(if (job.quick) Movie.plain(job.film) else Movie.build(job.film, w, h, true), out.path) }.onFailure { Log.e("Export", "start", it); end(State.Failed("${it.message}")) }
                main.post(tick)
            }
        }
    }

    private val tick = object : Runnable {
        private var last = -1
        override fun run() {
            val t = transformer ?: return
            val p = ProgressHolder()
            if (t.getProgress(p) == Transformer.PROGRESS_STATE_AVAILABLE && p.progress != last) {
                last = p.progress
                state = State.Working(last)
                getSystemService(NotificationManager::class.java).notify(1, note(last))
            }
            main.postDelayed(this, 300)
        }
    }

    private fun keep(out: File, name: String) = work.execute {
        val r = runCatching { Library.add(this, name, "video/mp4", Library.OWN_FILMS) { o -> out.inputStream().use { it.copyTo(o) } } }
        out.delete()
        main.post { r.onSuccess { Library.load(App.it); end(State.Done(it)) }.onFailure { Log.e("Export", "keep", it); end(State.Failed("${it.message}")) } }
    }

    private fun stop() { transformer?.cancel(); file?.delete(); end(State.Idle) }

    private fun end(s: State) {
        transformer = null
        main.removeCallbacks(tick)
        state = s
        stopForeground(STOP_FOREGROUND_REMOVE)
        if (s is State.Done && listener == null) {
            val open = PendingIntent.getActivity(this, 2, Intent(this, ViewerActivity::class.java).setDataAndType(s.uri, "video/mp4"), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            getSystemService(NotificationManager::class.java).notify(2, Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_film).setContentTitle(getString(R.string.film_saved)).setContentIntent(open).setAutoCancel(true).build())
        }
        stopSelf()
    }

    /** Android allows this kind of work for some hours a day and then asks for an end. */
    override fun onTimeout(id: Int, type: Int) { transformer?.cancel(); file?.delete(); end(State.Failed("timeout")) }

    private fun note(p: Int): Notification {
        val c = Prefs.wrap(this)
        val stop = PendingIntent.getService(this, 1, Intent(this, Export::class.java).setAction("stop"), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_film).setContentTitle(c.getString(R.string.exporting)).setProgress(100, p, p == 0)
            .setOnlyAlertOnce(true).setOngoing(true).addAction(Notification.Action.Builder(null, c.getString(R.string.cancel), stop).build()).build()
    }

    sealed interface State {
        object Idle : State
        class Working(val progress: Int) : State
        class Done(val uri: Uri) : State
        class Failed(val why: String) : State
    }

    companion object {
        private const val CHANNEL = "export"
        private var next: Job? = null
        var listener: ((State) -> Unit)? = null
        var state: State = State.Idle
            private set(s) { field = s; listener?.invoke(s) }

        fun channel(c: Context) = c.getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(CHANNEL, Prefs.wrap(c).getString(R.string.exporting), NotificationManager.IMPORTANCE_LOW))

        fun start(c: Context, job: Job) { next = job; state = State.Working(0); c.startForegroundService(Intent(c, Export::class.java)) }
        fun cancel(c: Context) { c.startService(Intent(c, Export::class.java).setAction("stop")) }

        /** Bits a second that look good at this size. */
        fun bitrate(w: Int, h: Int, quality: Int) = (w.toLong() * h * 30 * listOf(.07, .12, .2)[quality]).toLong().coerceIn(800_000, 60_000_000).toInt()
    }
}
