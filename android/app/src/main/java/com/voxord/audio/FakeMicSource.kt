package com.voxord.audio

import android.content.Context
import android.os.SystemClock
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs

/**
 * A file in place of the microphone — plan 91-pronunciation, phase 9, step 1 (M6).
 *
 * The phone-side twin of Chromium's fake microphone: a developer's build can be driven by a
 * script that pushes recordings instead of speaking into the phone. Speaker-to-microphone
 * playback from a PC is not a test source: AGC, echo, a Bluetooth route that eats the first
 * second and a hum that breaks the pitch tracker all land in the recording.
 *
 * **Off in every store build.** The module asks `BuildConfig.FAKE_MIC`, which is `false` unless
 * the APK was built with `-PfakeMic=true`; in the default build this class is never reached.
 *
 * Files live in `<external files dir>/fake-mic/`, where `adb push` can write without root
 * (`/sdcard/Android/data/com.voxord/files/fake-mic/`):
 *
 *   - `take-*.wav` — one file per take, in name order; the next `start` takes the first one
 *     and moves it to `used/`. Mono or stereo (the first channel is read), 16-bit PCM.
 *   - `ambient.wav` — optional, played in a loop while only the level check (the "ear") runs.
 *
 * With no queued take the module falls back to the real microphone, so a test run that has
 * pushed nothing still works by hand.
 *
 * The source is played on the monotonic clock, as a microphone would be: [maxAmplitude] is the
 * loudest sample since the last call — what `MediaRecorder.getMaxAmplitude` answers — and
 * [writeWav] writes the first `seconds` of the take (zero-padded when the student kept
 * recording past its end), so the take's length is what the runner measured.
 */
class FakeMicSource private constructor(
  private val pcm: ShortArray,
  private val rate: Int,
  private val loop: Boolean,
) {
  private val startedAt = SystemClock.elapsedRealtime()
  private var cursor = 0L

  /** Loudest sample since the previous call, 0..32767 — silence once a take has run out. */
  fun maxAmplitude(): Int {
    if (pcm.isEmpty()) return 0
    val now = ((SystemClock.elapsedRealtime() - startedAt) * rate / 1000L)
    var peak = 0
    var i = cursor
    while (i < now) {
      val index = if (loop) (i % pcm.size).toInt() else i.toInt()
      if (index >= pcm.size) break
      peak = maxOf(peak, abs(pcm[index].toInt()))
      i++
    }
    cursor = now
    return minOf(peak, 32767)
  }

  /** Writes the first [seconds] of the take as a 16-bit mono WAV into [target]. */
  fun writeWav(target: File, seconds: Double) {
    val samples = (seconds * rate).toInt().coerceAtLeast(0)
    val data = ByteBuffer.allocate(samples * 2).order(ByteOrder.LITTLE_ENDIAN)
    for (i in 0 until samples) data.putShort(if (i < pcm.size) pcm[i] else 0)
    val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
    header.put("RIFF".toByteArray()).putInt(36 + samples * 2).put("WAVE".toByteArray())
    header.put("fmt ".toByteArray()).putInt(16).putShort(1).putShort(1)
    header.putInt(rate).putInt(rate * 2).putShort(2).putShort(16)
    header.put("data".toByteArray()).putInt(samples * 2)
    target.outputStream().use {
      it.write(header.array())
      it.write(data.array())
    }
  }

  companion object {
    private fun dir(context: Context): File? =
      context.getExternalFilesDir(null)?.let { File(it, "fake-mic").apply { mkdirs() } }

    /** The next queued take, moved out of the queue; null when none is waiting. */
    fun nextTake(context: Context): FakeMicSource? {
      val folder = dir(context) ?: return null
      val next = folder.listFiles { f -> f.isFile && f.name.startsWith("take-") && f.name.endsWith(".wav") }
        ?.minByOrNull { it.name } ?: return null
      val parsed = read(next, loop = false)
      val used = File(folder, "used").apply { mkdirs() }
      if (!next.renameTo(File(used, next.name))) next.delete()
      return parsed
    }

    /** The room the level check hears, when `ambient.wav` was pushed. */
    fun ambient(context: Context): FakeMicSource? {
      val file = dir(context)?.let { File(it, "ambient.wav") } ?: return null
      return if (file.isFile) read(file, loop = true) else null
    }

    /** Parses a RIFF/WAVE file of 16-bit PCM; null for anything else. */
    private fun read(file: File, loop: Boolean): FakeMicSource? {
      val bytes = try { file.readBytes() } catch (_: Exception) { return null }
      if (bytes.size < 12) return null
      val buf = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
      if (String(bytes, 0, 4) != "RIFF" || String(bytes, 8, 4) != "WAVE") return null
      var channels = 0
      var rate = 0
      var pos = 12
      while (pos + 8 <= bytes.size) {
        val id = String(bytes, pos, 4)
        val size = buf.getInt(pos + 4)
        val body = pos + 8
        if (id == "fmt " && body + 16 <= bytes.size) {
          val format = buf.getShort(body).toInt()
          channels = buf.getShort(body + 2).toInt()
          rate = buf.getInt(body + 4)
          val bits = buf.getShort(body + 14).toInt()
          if (format != 1 || bits != 16 || channels < 1 || rate <= 0) return null
        } else if (id == "data" && channels > 0) {
          val end = minOf(bytes.size, body + maxOf(size, 0))
          val frames = (end - body) / (2 * channels)
          val pcm = ShortArray(frames) { buf.getShort(body + it * 2 * channels) }
          return FakeMicSource(pcm, rate, loop)
        }
        pos = body + size + (size and 1)
      }
      return null
    }
  }
}
