package com.andrevmp.vito.assistant

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Bundle
import android.speech.RecognitionService
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Base64
import android.util.Log
import androidx.core.content.ContextCompat
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.log10
import kotlin.math.sqrt

/**
 * RecognitionService nativo do Android conectado ao endpoint Gemini Live Transcribe (/api/v1/voice/stream).
 */
class VitoRecognitionService : RecognitionService() {

    companion object {
        private const val TAG = "VitoRecognitionService"
        private const val PREFS_NAME = "vito_voice_bridge"
        private const val KEY_BASE_URL = "base_url"
        private const val KEY_AUTH_TOKEN = "auth_token"
        private const val SAMPLE_RATE = 16000
        private const val CHUNK_BYTES = 1280
        private const val SILENCE_THRESHOLD = 320.0
        private const val SILENCE_DURATION_MS = 650L
    }

    private val httpClient = OkHttpClient.Builder()
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()

    private val isListening = AtomicBoolean(false)
    private var webSocket: WebSocket? = null
    private var audioRecord: AudioRecord? = null
    private var recordThread: Thread? = null
    private var activeCallback: Callback? = null
    private var latestPartial = ""

    override fun onStartListening(recognizerIntent: Intent?, listener: Callback?) {
        if (listener == null) return
        activeCallback = listener

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            try { listener.error(SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) } catch (_: Exception) {}
            return
        }

        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val baseUrl = prefs.getString(KEY_BASE_URL, "")?.trim().orEmpty()
        val token = prefs.getString(KEY_AUTH_TOKEN, "")?.trim().orEmpty()
        if (baseUrl.isEmpty() || token.isEmpty()) {
            Log.w(TAG, "Credenciais de voz ausentes para RecognitionService")
            try { listener.error(SpeechRecognizer.ERROR_CLIENT) } catch (_: Exception) {}
            return
        }

        cleanupSession()
        latestPartial = ""
        val wsUrl = baseUrl.trimEnd('/')
            .replaceFirst("^https://".toRegex(), "wss://")
            .replaceFirst("^http://".toRegex(), "ws://") + "/api/v1/voice/stream"

        val req = Request.Builder()
            .url(wsUrl)
            .addHeader("Authorization", "Bearer $token")
            .build()

        val language = recognizerIntent?.getStringExtra(RecognizerIntent.EXTRA_LANGUAGE) ?: "pt-BR"
        isListening.set(true)

        webSocket = httpClient.newWebSocket(req, object : WebSocketListener() {
            override fun onOpen(ws: WebSocket, response: Response) {
                val initPayload = JSONObject().apply {
                    put("mode", "transcribe")
                    put("trigger_source", "RECOGNITION_SERVICE")
                    put("sample_rate", SAMPLE_RATE)
                    put("screen_context", language)
                }
                ws.send(initPayload.toString())
            }

            override fun onMessage(ws: WebSocket, text: String) {
                try {
                    val ev = JSONObject(text)
                    when (ev.optString("type")) {
                        "TRANSCRIBE_READY" -> {
                            try { listener.readyForSpeech(Bundle()) } catch (_: Exception) {}
                            startAudioCapture(ws, listener)
                        }
                        "USER_TRANSCRIPT" -> {
                            val transcript = ev.optString("text", "").trim()
                            if (transcript.isEmpty()) return
                            val interim = ev.optBoolean("interim", false)
                            val bundle = Bundle().apply {
                                putStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION, arrayListOf(transcript))
                            }
                            if (interim) {
                                latestPartial = transcript
                                try { listener.partialResults(bundle) } catch (_: Exception) {}
                            } else {
                                latestPartial = transcript
                                try { listener.results(bundle) } catch (_: Exception) {}
                                cleanupSession()
                            }
                        }
                        "ERROR" -> {
                            try { listener.error(SpeechRecognizer.ERROR_SERVER) } catch (_: Exception) {}
                            cleanupSession()
                        }
                    }
                } catch (e: Exception) {
                    Log.w(TAG, "Erro ao processar evento de transcrição: ${e.message}")
                }
            }

            override fun onFailure(ws: WebSocket, t: Throwable, response: Response?) {
                if (isListening.get()) {
                    try { listener.error(SpeechRecognizer.ERROR_NETWORK) } catch (_: Exception) {}
                }
                cleanupSession()
            }
        })
    }

    private fun startAudioCapture(ws: WebSocket, listener: Callback) {
        val minBuf = AudioRecord.getMinBufferSize(
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        ).coerceAtLeast(SAMPLE_RATE * 2)

        val recorder = AudioRecord(
            MediaRecorder.AudioSource.VOICE_RECOGNITION,
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            minBuf
        )
        audioRecord = recorder
        recorder.startRecording()

        recordThread = Thread({
            val buf = ByteArray(CHUNK_BYTES)
            var hasSpoken = false
            var silenceStart = 0L
            while (isListening.get() && recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
                val read = recorder.read(buf, 0, buf.size)
                if (read <= 0) continue

                val rms = calculateRMS(buf, read)
                val rmsDb = if (rms > 1.0) (20.0 * log10(rms / 32768.0)).toFloat() else -60f
                try { listener.rmsChanged(rmsDb) } catch (_: Exception) {}

                val payload = JSONObject().apply {
                    put("type", "AUDIO_CHUNK")
                    put("audio_b64", Base64.encodeToString(buf, 0, read, Base64.NO_WRAP))
                    put("sample_rate", SAMPLE_RATE)
                }
                ws.send(payload.toString())

                val now = System.currentTimeMillis()
                if (rms >= SILENCE_THRESHOLD) {
                    if (!hasSpoken) {
                        hasSpoken = true
                        try { listener.beginningOfSpeech() } catch (_: Exception) {}
                    }
                    silenceStart = 0L
                } else if (hasSpoken) {
                    if (silenceStart == 0L) {
                        silenceStart = now
                    } else if (now - silenceStart >= SILENCE_DURATION_MS) {
                        try { listener.endOfSpeech() } catch (_: Exception) {}
                        ws.send(JSONObject().put("type", "AUDIO_END").toString())
                        break
                    }
                }
            }
        }, "VitoTranscribeCapture").apply { start() }
    }

    override fun onStopListening(listener: Callback?) {
        isListening.set(false)
        try { webSocket?.send(JSONObject().put("type", "AUDIO_END").toString()) } catch (_: Exception) {}
        try { listener?.endOfSpeech() } catch (_: Exception) {}
        if (latestPartial.isNotEmpty()) {
            val bundle = Bundle().apply {
                putStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION, arrayListOf(latestPartial))
            }
            try { listener?.results(bundle) } catch (_: Exception) {}
        }
        cleanupSession()
    }

    override fun onCancel(listener: Callback?) {
        cleanupSession()
    }

    override fun onDestroy() {
        cleanupSession()
        super.onDestroy()
    }

    private fun cleanupSession() {
        isListening.set(false)
        try { recordThread?.interrupt(); recordThread?.join(300) } catch (_: InterruptedException) { Thread.currentThread().interrupt() }
        recordThread = null
        try { audioRecord?.stop(); audioRecord?.release() } catch (_: Exception) {}
        audioRecord = null
        try { webSocket?.send(JSONObject().put("type", "STOP").toString()); webSocket?.close(1000, "done") } catch (_: Exception) {}
        webSocket = null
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
