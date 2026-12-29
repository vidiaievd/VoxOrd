package com.voxord.audio

import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.os.SystemClock
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest
import java.util.concurrent.Executors
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max

/**
 * A stretch of a sound cut into a file of its own — platform plan 91, 1.8-108.
 *
 * The verdict of a pronunciation session plays one sound of a word (100–300 ms) and the word out
 * of a whole take. Played by position — seek, then stop when the player says the stretch is over
 * — this does not work on Android: a short file goes into the audio buffer at once and
 * `getCurrentPosition` answers 0 for the first ~600 ms, so the stop never comes in time and the
 * whole file sounds. Here the stretch is decoded and written as a WAV of its own, which the
 * player then plays from start to end.
 *
 *   - **Source**: a local path (a take — AAC in MPEG-4) or an http(s) link (a word reference —
 *     WAV). `MediaExtractor` reads both; PCM (`audio/raw`) is copied, anything else is decoded by
 *     `MediaCodec` to 16-bit PCM.
 *   - **Cut**: sample-accurate on the decoded frames' presentation times, `[fromMs, toMs)`; an MP3
 *     is walked from its start, as its own seek is not exact (`walkTo`).
 *   - **Cache**: `cacheDir/audio-slices/<sha1(source|from|to)>.wav`; the same request is answered
 *     from the file. The folder is emptied when the module starts — slices live for one app run.
 *
 * Work runs on one background thread; the promise rejects `SLICE_FAILED` on any fault, and the JS
 * side then falls back to playing by position.
 */
class AudioSliceModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  companion object {
    private const val TIMEOUT_US = 10_000L
    /** A cut that takes longer than this is given up (a stalled download, a stuck codec). */
    private const val DEADLINE_MS = 15_000L
    /** Decoding an MP3 starts this much early: a frame may borrow bits from the ones before it. */
    private const val MP3_LEAD_US = 300_000L
  }

  private val executor = Executors.newSingleThreadExecutor()
  private val dir = File(reactContext.cacheDir, "audio-slices").apply {
    deleteRecursively()
    mkdirs()
  }

  override fun getName() = "AudioSlice"

  @ReactMethod
  fun slice(source: String, fromMs: Double, toMs: Double, promise: Promise) {
    executor.execute {
      try {
        val fromUs = max(0L, (fromMs * 1000).toLong())
        val toUs = (toMs * 1000).toLong()
        require(toUs > fromUs) { "empty stretch" }
        val out = File(dir, "${sha1("$source|$fromUs|$toUs")}.wav")
        if (!out.exists() || out.length() <= 44) cut(source, fromUs, toUs, out)
        promise.resolve(out.absolutePath)
      } catch (e: Exception) {
        promise.reject("SLICE_FAILED", e.message ?: "cut failed", e)
      }
    }
  }

  /** The PCM of `[fromUs, toUs)` with its layout. */
  private class Pcm(var sampleRate: Int, var channels: Int) {
    val bytes = ByteArrayOutputStream()

    /** Keep the frames of one buffer that fall inside the stretch. */
    fun add(data: ByteArray, ptsUs: Long, fromUs: Long, toUs: Long) {
      val frameBytes = 2 * channels
      val frames = data.size / frameBytes
      if (frames == 0) return
      val perUs = sampleRate / 1_000_000.0
      val first = ceil((fromUs - ptsUs) * perUs).toLong().coerceIn(0L, frames.toLong()).toInt()
      val last = floor((toUs - ptsUs) * perUs).toLong().coerceIn(0L, frames.toLong()).toInt()
      if (last > first) bytes.write(data, first * frameBytes, (last - first) * frameBytes)
    }
  }

  private fun cut(source: String, fromUs: Long, toUs: Long, out: File) {
    val extractor = MediaExtractor()
    try {
      if (source.startsWith("http://") || source.startsWith("https://")) {
        extractor.setDataSource(source, emptyMap<String, String>())
      } else {
        extractor.setDataSource(source.removePrefix("file://"))
      }
      val track = (0 until extractor.trackCount).firstOrNull {
        extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
      } ?: throw IllegalStateException("no audio track")
      extractor.selectTrack(track)
      val format = extractor.getTrackFormat(track)
      val mime = format.getString(MediaFormat.KEY_MIME)!!
      val pcm = Pcm(
        format.getInteger(MediaFormat.KEY_SAMPLE_RATE),
        format.getInteger(MediaFormat.KEY_CHANNEL_COUNT),
      )
      val deadline = SystemClock.elapsedRealtime() + DEADLINE_MS
      if (mime == MediaFormat.MIMETYPE_AUDIO_MPEG) {
        walkTo(extractor, fromUs - MP3_LEAD_US, deadline)
      } else {
        extractor.seekTo(fromUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
      }
      if (mime == MediaFormat.MIMETYPE_AUDIO_RAW) {
        val encoding = if (format.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
          format.getInteger(MediaFormat.KEY_PCM_ENCODING)
        } else {
          android.media.AudioFormat.ENCODING_PCM_16BIT
        }
        require(encoding == android.media.AudioFormat.ENCODING_PCM_16BIT) { "PCM encoding $encoding" }
        copyRaw(extractor, pcm, fromUs, toUs, deadline)
      } else {
        decode(extractor, format, mime, pcm, fromUs, toUs, deadline)
      }
      writeWav(out, pcm)
    } finally {
      extractor.release()
    }
  }

  /**
   * Step frame by frame, undecoded, up to `untilUs`. A seek inside an MP3 goes by its 100-entry
   * table of contents and then reports the time asked for, not the one reached: up to 0.3 s off in
   * a 90 s dialogue, which cuts into the line (platform plan 107). Counted from the start of the
   * file the frames' times are exact.
   */
  private fun walkTo(extractor: MediaExtractor, untilUs: Long, deadline: Long) {
    while (extractor.sampleTime in 0 until untilUs) {
      if (SystemClock.elapsedRealtime() >= deadline) throw IllegalStateException("timed out")
      extractor.advance()
    }
  }

  private fun copyRaw(extractor: MediaExtractor, pcm: Pcm, fromUs: Long, toUs: Long, deadline: Long) {
    val buffer = ByteBuffer.allocate(256 * 1024)
    while (SystemClock.elapsedRealtime() < deadline) {
      val pts = extractor.sampleTime
      if (pts < 0 || pts >= toUs) return
      buffer.clear()
      val size = extractor.readSampleData(buffer, 0)
      if (size <= 0) return
      val data = ByteArray(size)
      buffer.get(data, 0, size)
      pcm.add(data, pts, fromUs, toUs)
      extractor.advance()
    }
    throw IllegalStateException("timed out")
  }

  private fun decode(
    extractor: MediaExtractor,
    format: MediaFormat,
    mime: String,
    pcm: Pcm,
    fromUs: Long,
    toUs: Long,
    deadline: Long,
  ) {
    val codec = MediaCodec.createDecoderByType(mime)
    try {
      codec.configure(format, null, null, 0)
      codec.start()
      val info = MediaCodec.BufferInfo()
      var inputDone = false
      while (SystemClock.elapsedRealtime() < deadline) {
        if (!inputDone) {
          val index = codec.dequeueInputBuffer(TIMEOUT_US)
          if (index >= 0) {
            val input = codec.getInputBuffer(index)!!
            val pts = extractor.sampleTime
            val size = if (pts < 0 || pts >= toUs) -1 else extractor.readSampleData(input, 0)
            if (size < 0) {
              codec.queueInputBuffer(index, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              inputDone = true
            } else {
              codec.queueInputBuffer(index, 0, size, pts, 0)
              extractor.advance()
            }
          }
        }
        val index = codec.dequeueOutputBuffer(info, TIMEOUT_US)
        if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          val f = codec.outputFormat
          pcm.sampleRate = f.getInteger(MediaFormat.KEY_SAMPLE_RATE)
          pcm.channels = f.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
        } else if (index >= 0) {
          if (info.size > 0) {
            val output = codec.getOutputBuffer(index)!!
            output.position(info.offset)
            output.limit(info.offset + info.size)
            val data = ByteArray(info.size)
            output.get(data)
            pcm.add(data, info.presentationTimeUs, fromUs, toUs)
          }
          codec.releaseOutputBuffer(index, false)
          if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return
        }
      }
      throw IllegalStateException("timed out")
    } finally {
      try {
        codec.stop()
      } catch (_: IllegalStateException) {
        // Never started: nothing to stop.
      }
      codec.release()
    }
  }

  private fun writeWav(out: File, pcm: Pcm) {
    val data = pcm.bytes.toByteArray()
    require(data.isNotEmpty()) { "nothing in the stretch" }
    val byteRate = pcm.sampleRate * pcm.channels * 2
    val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN).apply {
      put("RIFF".toByteArray())
      putInt(36 + data.size)
      put("WAVE".toByteArray())
      put("fmt ".toByteArray())
      putInt(16)
      putShort(1)
      putShort(pcm.channels.toShort())
      putInt(pcm.sampleRate)
      putInt(byteRate)
      putShort((pcm.channels * 2).toShort())
      putShort(16)
      put("data".toByteArray())
      putInt(data.size)
    }
    val tmp = File(out.parentFile, "${out.name}.part")
    FileOutputStream(tmp).use {
      it.write(header.array())
      it.write(data)
    }
    if (!tmp.renameTo(out)) throw IllegalStateException("cannot store the slice")
  }

  private fun sha1(text: String): String =
    MessageDigest.getInstance("SHA-1").digest(text.toByteArray()).joinToString("") { "%02x".format(it) }
}
