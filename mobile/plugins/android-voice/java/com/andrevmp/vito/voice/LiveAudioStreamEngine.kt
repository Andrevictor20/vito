package com.andrevmp.vito.voice

import android.media.*
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import android.util.Base64
import android.util.Log
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.sqrt

/**
 * Motor de streaming duplex PCM (16kHz captura / 24kHz reprodução) para Gemini 4 Live.
 * Mantém fila dedicada de AudioTrack para corte instantâneo em barge-in.
 */
class LiveAudioStreamEngine(
    private val onChunk: (base64Pcm: String, rmsNormalized: Double) -> Unit,
    private val onLocalSpeechDetected: () -> Unit,
) {
    private val isRunning = AtomicBoolean(false)
    private var audioRecord: AudioRecord? = null
    private var echoCanceler: AcousticEchoCanceler? = null
    private var noiseSuppressor: NoiseSuppressor? = null
    private var recordThread: Thread? = null

    private var audioTrack: AudioTrack? = null
    private var trackSampleRate = 24000
    private var playbackThread: Thread? = null
    private val playbackQueue = LinkedBlockingQueue<ByteArray>(256)
    private val trackLock = Any()

    companion object {
        private const val TAG = "LiveAudioStreamEngine"
        private const val INPUT_SAMPLE_RATE = 16000
        private const val CHUNK_BYTES = 1280 // 40ms @ 16kHz 16-bit mono
    }

    fun start() {
        if (isRunning.get()) return
        val minBuf = AudioRecord.getMinBufferSize(
            INPUT_SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        ).coerceAtLeast(INPUT_SAMPLE_RATE * 2)

        val candidateSources = listOf(
            MediaRecorder.AudioSource.VOICE_COMMUNICATION,
            MediaRecorder.AudioSource.VOICE_RECOGNITION,
            MediaRecorder.AudioSource.MIC,
        )
        var recorder: AudioRecord? = null
        for (source in candidateSources) {
            val candidate = try {
                AudioRecord(
                    source,
                    INPUT_SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    minBuf
                )
            } catch (_: Exception) {
                null
            }
            if (candidate != null && candidate.state == AudioRecord.STATE_INITIALIZED) {
                recorder = candidate
                break
            }
            try { candidate?.release() } catch (_: Exception) {}
        }
        if (recorder == null) {
            throw IllegalStateException("AudioRecord não pôde ser inicializado (verifique permissão RECORD_AUDIO ou microfone)")
        }
        val sessionId = recorder.audioSessionId
        if (AcousticEchoCanceler.isAvailable() && sessionId != 0) {
            echoCanceler = AcousticEchoCanceler.create(sessionId)?.apply { enabled = true }
        }
        if (NoiseSuppressor.isAvailable() && sessionId != 0) {
            noiseSuppressor = NoiseSuppressor.create(sessionId)?.apply { enabled = true }
        }

        audioRecord = recorder
        recorder.startRecording()
        isRunning.set(true)

        startPlaybackThread()
        recordThread = Thread({
            val buf = ByteArray(CHUNK_BYTES)
            var consecutiveSpeech = 0
            while (isRunning.get() && recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
                val read = recorder.read(buf, 0, buf.size)
                if (read <= 0) continue

                val rms = calculateRMS(buf, read)
                val normalized = (rms / 2800.0).coerceIn(0.0, 1.0)
                if (rms >= 420.0) {
                    consecutiveSpeech++
                    if (consecutiveSpeech == 2) {
                        onLocalSpeechDetected()
                    }
                } else {
                    consecutiveSpeech = 0
                }

                val b64 = Base64.encodeToString(buf, 0, read, Base64.NO_WRAP)
                onChunk(b64, normalized)
            }
        }, "VitoLiveCapture").apply { start() }
    }

    private fun startPlaybackThread() {
        playbackThread = Thread({
            while (isRunning.get()) {
                try {
                    val pcm = playbackQueue.poll(60, TimeUnit.MILLISECONDS) ?: continue
                    val track = synchronized(trackLock) { audioTrack } ?: continue
                    if (track.playState != AudioTrack.PLAYSTATE_PLAYING) {
                        track.play()
                    }
                    track.write(pcm, 0, pcm.size)
                } catch (_: InterruptedException) {
                    Thread.currentThread().interrupt()
                    break
                } catch (e: Exception) {
                    Log.w(TAG, "Erro no playback stream: ${e.message}")
                }
            }
        }, "VitoLivePlayback").apply { start() }
    }

    fun feedAudioChunk(base64Pcm: String, sampleRate: Int) {
        if (!isRunning.get()) return
        val bytes = try {
            Base64.decode(base64Pcm, Base64.DEFAULT)
        } catch (_: Exception) {
            return
        }
        if (bytes.isEmpty()) return

        val targetRate = if (sampleRate > 0) sampleRate else 24000
        ensureAudioTrack(targetRate)
        if (!playbackQueue.offer(bytes)) {
            playbackQueue.poll()
            playbackQueue.offer(bytes)
        }
    }

    private fun ensureAudioTrack(sampleRate: Int) {
        synchronized(trackLock) {
            if (audioTrack != null && trackSampleRate == sampleRate) {
                return
            }
            try {
                audioTrack?.stop()
                audioTrack?.release()
            } catch (_: Exception) {}

            trackSampleRate = sampleRate
            val minBuf = AudioTrack.getMinBufferSize(
                sampleRate,
                AudioFormat.CHANNEL_OUT_MONO,
                AudioFormat.ENCODING_PCM_16BIT
            ).coerceAtLeast(sampleRate / 2)

            val track = AudioTrack.Builder()
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(sampleRate)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build()
                )
                .setBufferSizeInBytes(minBuf)
                .setTransferMode(AudioTrack.MODE_STREAM)
                .build()
            track.play()
            audioTrack = track
        }
    }

    fun interruptPlayback() {
        playbackQueue.clear()
        synchronized(trackLock) {
            try {
                audioTrack?.let { track ->
                    if (track.playState == AudioTrack.PLAYSTATE_PLAYING) {
                        track.pause()
                    }
                    track.flush()
                    track.play()
                }
            } catch (_: Exception) {}
        }
    }

    fun stop() {
        if (!isRunning.getAndSet(false)) return
        playbackQueue.clear()
        try { recordThread?.join(500) } catch (_: InterruptedException) { Thread.currentThread().interrupt() }
        recordThread = null
        try { playbackThread?.interrupt(); playbackThread?.join(400) } catch (_: InterruptedException) { Thread.currentThread().interrupt() }
        playbackThread = null

        try {
            audioRecord?.stop()
            audioRecord?.release()
        } catch (_: Exception) {}
        audioRecord = null

        try { echoCanceler?.release() } catch (_: Exception) {}
        echoCanceler = null
        try { noiseSuppressor?.release() } catch (_: Exception) {}
        noiseSuppressor = null

        synchronized(trackLock) {
            try {
                audioTrack?.stop()
                audioTrack?.release()
            } catch (_: Exception) {}
            audioTrack = null
        }
    }

    private fun calculateRMS(buffer: ByteArray, length: Int): Double {
        var sumSquares = 0.0
        val numSamples = length / 2
        if (numSamples == 0) return 0.0
        for (i in 0 until numSamples) {
            val sample = ((buffer[i * 2].toInt() and 0xFF) or (buffer[i * 2 + 1].toInt() shl 8)).toShort()
            sumSquares += (sample * sample).toDouble()
        }
        return sqrt(sumSquares / numSamples)
    }
}
