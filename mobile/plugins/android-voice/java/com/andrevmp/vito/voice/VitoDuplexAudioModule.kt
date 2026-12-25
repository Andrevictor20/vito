package com.andrevmp.vito.voice

import android.content.Context
import android.media.*
import android.media.audiofx.AcousticEchoCanceler
import android.os.Build
import android.util.Base64
import android.util.Log
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.sqrt

class VitoDuplexAudioModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    private var audioRecord: AudioRecord? = null
    private var mediaPlayer: MediaPlayer? = null
    private var pendingPlaybackPromise: Promise? = null
    private var echoCanceler: AcousticEchoCanceler? = null
    private val isRecording = AtomicBoolean(false)
    private var recordThread: Thread? = null
    private var currentRecordingFile: File? = null
    private var liveEngine: LiveAudioStreamEngine? = null
    private val sampleRate = 16000
    private val channelConfigIn = AudioFormat.CHANNEL_IN_MONO
    private val audioEncoding = AudioFormat.ENCODING_PCM_16BIT

    companion object {
        const val NAME = "VitoDuplexAudioModule"
        private const val TAG = "VitoDuplexAudio"
        private const val EVENT_AUDIO_LEVEL = "onAudioLevel"
        private const val EVENT_LIVE_AUDIO_CHUNK = "onLiveAudioChunk"
    }

    override fun getName(): String = NAME

    private fun sendEvent(eventName: String, params: WritableMap?) {
        try {
            if (reactContext.hasActiveReactInstance()) {
                reactContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(eventName, params)
            }
        } catch (_: Exception) {}
    }

    private fun configureRecordingAudioRouting(audioManager: AudioManager) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val commDevices = audioManager.availableCommunicationDevices
            val extDevice = commDevices.firstOrNull {
                it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
                it.type == AudioDeviceInfo.TYPE_BLE_HEADSET ||
                it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
                it.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES
            }
            if (extDevice != null) {
                audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
                audioManager.setCommunicationDevice(extDevice)
                audioManager.isSpeakerphoneOn = false
                return
            }
        }
        try {
            if (audioManager.isBluetoothScoAvailableOffCall && !audioManager.isBluetoothScoOn) {
                audioManager.startBluetoothSco()
                audioManager.isBluetoothScoOn = true
                audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
                audioManager.isSpeakerphoneOn = false
                return
            }
        } catch (_: Exception) {}
        // Para captura direta sem fone Bluetooth, usa modo normal para não forçar filtro telefônico de ligação
        audioManager.mode = AudioManager.MODE_NORMAL
        audioManager.isSpeakerphoneOn = false
    }

    private fun configurePlaybackAudioRouting(audioManager: AudioManager) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            audioManager.clearCommunicationDevice()
        }
        try {
            if (audioManager.isBluetoothScoOn) {
                audioManager.stopBluetoothSco()
                audioManager.isBluetoothScoOn = false
            }
        } catch (_: Exception) {}
        audioManager.isSpeakerphoneOn = false
        audioManager.mode = AudioManager.MODE_NORMAL
    }

    @ReactMethod
    fun startRecording(promise: Promise) {
        if (isRecording.get()) {
            promise.resolve(currentRecordingFile?.absolutePath ?: "")
            return
        }
        try {
            val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            configureRecordingAudioRouting(audioManager)
            val minBufferSize = AudioRecord.getMinBufferSize(sampleRate, channelConfigIn, audioEncoding)
            val bufferSize = minBufferSize.coerceAtLeast(sampleRate * 2)

            val candidateSources = listOf(
                MediaRecorder.AudioSource.VOICE_RECOGNITION,
                MediaRecorder.AudioSource.MIC,
            )
            var initializedRecord: AudioRecord? = null
            for (source in candidateSources) {
                val candidate = try {
                    AudioRecord(source, sampleRate, channelConfigIn, audioEncoding, bufferSize)
                } catch (_: Exception) {
                    null
                }
                if (candidate != null && candidate.state == AudioRecord.STATE_INITIALIZED) {
                    initializedRecord = candidate
                    break
                }
                try { candidate?.release() } catch (_: Exception) {}
            }
            if (initializedRecord == null) {
                promise.reject("AUDIO_RECORD_INIT_ERROR", "AudioRecord não pôde ser inicializado (verifique permissão RECORD_AUDIO ou microfone)")
                return
            }
            audioRecord = initializedRecord
            val sessionId = audioRecord?.audioSessionId ?: 0
            if (AcousticEchoCanceler.isAvailable() && sessionId != 0) {
                echoCanceler = AcousticEchoCanceler.create(sessionId)?.apply { enabled = true }
            }

            val outputFile = File(reactContext.cacheDir, "vito_voice_${System.currentTimeMillis()}.wav")
            currentRecordingFile = outputFile
            audioRecord?.startRecording()
            isRecording.set(true)

            recordThread = Thread {
                val fos = FileOutputStream(outputFile)
                fos.write(ByteArray(44))
                val audioBuffer = ByteArray(1024)
                var totalBytesWritten = 0L
                var lastEventTime = 0L
                var hasSpoken = false
                var consecutiveSpeechFrames = 0
                var silenceStartTime = 0L
                var ambientRms = 60.0
                val recordStartTime = System.currentTimeMillis()

                try {
                    while (isRecording.get() && audioRecord?.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
                        val readBytes = audioRecord?.read(audioBuffer, 0, audioBuffer.size) ?: 0
                        if (readBytes > 0) {
                            // Pré-ganho digital de 2.4x com soft-clipping para alta sensibilidade sem distorção
                            val numSamples = readBytes / 2
                            for (i in 0 until numSamples) {
                                val s = (audioBuffer[i * 2].toInt() and 0xFF) or (audioBuffer[i * 2 + 1].toInt() shl 8)
                                val amplified = (s.toShort() * 2.4).toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
                                audioBuffer[i * 2] = (amplified.toInt() and 0xFF).toByte()
                                audioBuffer[i * 2 + 1] = ((amplified.toInt() shr 8) and 0xFF).toByte()
                            }

                            fos.write(audioBuffer, 0, readBytes)
                            totalBytesWritten += readBytes
                            val now = System.currentTimeMillis()

                            // VAD adaptativo avaliado em 100% dos frames de 32ms
                            val rms = calculateRMS(audioBuffer, readBytes)
                            if (now - recordStartTime <= 160) {
                                ambientRms = (ambientRms * 0.7 + rms * 0.3).coerceIn(45.0, 180.0)
                            }
                            val speechThreshold = (ambientRms * 2.1).coerceIn(140.0, 260.0)
                            val silenceThreshold = (ambientRms * 1.45).coerceIn(95.0, 175.0)

                            if (!hasSpoken) {
                                if (rms >= speechThreshold) {
                                    consecutiveSpeechFrames++
                                    if (consecutiveSpeechFrames >= 2) {
                                        hasSpoken = true
                                        silenceStartTime = 0L
                                        stopBotPlaybackInternal()
                                        sendEvent("onSpeechStart", null)
                                    }
                                } else {
                                    consecutiveSpeechFrames = 0
                                }
                            } else {
                                if (rms < silenceThreshold) {
                                    if (silenceStartTime == 0L) {
                                        silenceStartTime = now
                                    } else if (now - silenceStartTime >= 520L) {
                                        sendEvent("onSpeechEnd", Arguments.createMap().apply {
                                            putString("reason", "silence_timeout")
                                        })
                                        break
                                    }
                                } else if (rms >= silenceThreshold * 1.15) {
                                    silenceStartTime = 0L
                                }
                            }

                            if (now - recordStartTime >= 20_000L) {
                                sendEvent("onSpeechEnd", Arguments.createMap().apply {
                                    putString("reason", "max_duration_timeout")
                                })
                                break
                            }

                            // Throttled UI event para animação do equalizador
                            if (now - lastEventTime >= 50) {
                                lastEventTime = now
                                val normalized = (rms / 2800.0).coerceIn(0.0, 1.0)
                                sendEvent(EVENT_AUDIO_LEVEL, Arguments.createMap().apply {
                                    putDouble("level", normalized)
                                    putDouble("rms", rms)
                                })
                            }
                        }
                    }
                } catch (e: Exception) {
                    Log.e(TAG, "Erro na leitura do microfone: ${e.message}")
                } finally {
                    try { fos.flush(); fos.close() } catch (_: Exception) {}
                    writeWavHeader(outputFile, totalBytesWritten)
                }
            }
            recordThread?.start()
            promise.resolve(outputFile.absolutePath)
        } catch (e: Exception) {
            Log.e(TAG, "Erro ao iniciar gravação: ${e.message}")
            promise.reject("RECORD_ERROR", e.message)
        }
    }

    private fun stopRecordingInternal(): String {
        isRecording.set(false)
        try { recordThread?.join(800) } catch (e: InterruptedException) { Thread.currentThread().interrupt() }
        recordThread = null
        try {
            audioRecord?.stop()
            audioRecord?.release()
            audioRecord = null
        } catch (_: Exception) {}
        echoCanceler?.release()
        echoCanceler = null
        return currentRecordingFile?.absolutePath ?: ""
    }

    @ReactMethod
    fun stopRecording(promise: Promise) {
        try {
            val filePath = stopRecordingInternal()
            promise.resolve(filePath)
        } catch (e: Exception) {
            promise.reject("STOP_ERROR", e.message)
        }
    }

    @ReactMethod
    fun readAudioFileBase64(filePath: String, promise: Promise) {
        try {
            val cleanPath = filePath.removePrefix("file://")
            val f = File(cleanPath)
            if (!f.exists() || f.length() <= 44) {
                promise.reject("FILE_EMPTY", "Arquivo de áudio inexistente ou vazio")
                return
            }
            val encoded = Base64.encodeToString(f.readBytes(), Base64.NO_WRAP)
            promise.resolve(encoded)
        } catch (e: Exception) {
            promise.reject("READ_B64_ERROR", e.message)
        }
    }

    private fun stopMediaPlayerInternal() {
        try {
            mediaPlayer?.let { mp ->
                if (mp.isPlaying) mp.stop()
                mp.reset()
                mp.release()
            }
        } catch (_: Exception) {}
        mediaPlayer = null
        pendingPlaybackPromise?.let { p ->
            pendingPlaybackPromise = null
            try { p.resolve(true) } catch (_: Exception) {}
        }
    }

    private fun stopBotPlaybackInternal() {
        try {
            if (mediaPlayer?.isPlaying == true) {
                stopMediaPlayerInternal()
            }
        } catch (_: Exception) {}
    }

    @ReactMethod
    fun stopSpeaking() {
        stopBotPlaybackInternal()
    }

    @ReactMethod
    fun playTtsAudio(base64Audio: String, promise: Promise) {
        try {
            // Barge-in Real (Plano 02 Frente 2.1): mantém microfone ativo com AcousticEchoCanceler
            // durante a fala do Vito para permitir interrupção imediata por voz humana.
            stopMediaPlayerInternal()
            val bytes = Base64.decode(base64Audio, Base64.DEFAULT)
            val isWav = bytes.size >= 4 && bytes[0] == 'R'.code.toByte() && bytes[1] == 'I'.code.toByte() && bytes[2] == 'F'.code.toByte() && bytes[3] == 'F'.code.toByte()
            val ext = if (isWav) "wav" else "mp3"
            val tempFile = File(reactContext.cacheDir, "vito_tts_${System.currentTimeMillis()}.$ext")
            FileOutputStream(tempFile).use { fos ->
                fos.write(bytes)
                fos.flush()
            }

            val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            configurePlaybackAudioRouting(audioManager)
            pendingPlaybackPromise = promise

            val mp = MediaPlayer()
            mediaPlayer = mp
            mp.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build()
            )
            mp.setVolume(1.0f, 1.0f)
            mp.setDataSource(tempFile.absolutePath)
            mp.setOnCompletionListener { player ->
                try { player.release() } catch (_: Exception) {}
                if (mediaPlayer === player) mediaPlayer = null
                tempFile.delete()
                val p = pendingPlaybackPromise
                pendingPlaybackPromise = null
                p?.resolve(true)
            }
            mp.setOnErrorListener { player, what, extra ->
                try { player.release() } catch (_: Exception) {}
                if (mediaPlayer === player) mediaPlayer = null
                tempFile.delete()
                val p = pendingPlaybackPromise
                pendingPlaybackPromise = null
                p?.reject("TTS_PLAY_ERROR", "MediaPlayer error $what/$extra")
                true
            }
            mp.prepare()
            mp.start()
        } catch (e: Exception) {
            Log.w(TAG, "Falha ao reproduzir áudio TTS: ${e.message}")
            pendingPlaybackPromise = null
            promise.reject("TTS_PLAY_ERROR", e.message)
        }
    }

    @ReactMethod
    fun stopBotPlaybackImmediately() {
        stopBotPlaybackInternal()
        liveEngine?.interruptPlayback()
    }

    @ReactMethod
    fun startLiveStreaming(promise: Promise) {
        try {
            stopRecordingInternal()
            stopMediaPlayerInternal()
            liveEngine?.stop()

            val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            configureRecordingAudioRouting(audioManager)
            // Mantém comunicação contínua (Bluetooth SCO/BLE ou viva-voz/earpiece sem reconfigurar por turno)
            if (audioManager.mode != AudioManager.MODE_IN_COMMUNICATION) {
                audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
                val hasExternal = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    audioManager.communicationDevice != null
                } else {
                    audioManager.isBluetoothScoOn || audioManager.isWiredHeadsetOn
                }
                audioManager.isSpeakerphoneOn = !hasExternal
            }

            var lastLevelSent = 0L
            val engine = LiveAudioStreamEngine(
                onChunk = { b64, normalized ->
                    sendEvent(EVENT_LIVE_AUDIO_CHUNK, Arguments.createMap().apply {
                        putString("audio_b64", b64)
                        putInt("sample_rate", sampleRate)
                    })
                    val now = System.currentTimeMillis()
                    if (now - lastLevelSent >= 50) {
                        lastLevelSent = now
                        sendEvent(EVENT_AUDIO_LEVEL, Arguments.createMap().apply {
                            putDouble("level", normalized)
                        })
                    }
                },
                onLocalSpeechDetected = {
                    sendEvent("onSpeechStart", null)
                }
            )
            engine.start()
            liveEngine = engine
            promise.resolve(true)
        } catch (e: Exception) {
            Log.e(TAG, "Erro ao iniciar live streaming: ${e.message}")
            promise.reject("LIVE_STREAM_ERROR", e.message)
        }
    }

    @ReactMethod
    fun feedLiveAudioChunk(base64Pcm: String, sampleRateHz: Int) {
        liveEngine?.feedAudioChunk(base64Pcm, sampleRateHz)
    }

    @ReactMethod
    fun interruptLivePlayback() {
        liveEngine?.interruptPlayback()
    }

    @ReactMethod
    fun stopLiveStreaming(promise: Promise) {
        try {
            liveEngine?.stop()
            liveEngine = null
            val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            configurePlaybackAudioRouting(audioManager)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("LIVE_STOP_ERROR", e.message)
        }
    }

    @ReactMethod
    fun releaseDuplexAudio() {
        try {
            liveEngine?.stop()
            liveEngine = null
            isRecording.set(false)
            recordThread?.interrupt()
            recordThread = null
            stopSpeaking()
            echoCanceler?.release()
            echoCanceler = null
            audioRecord?.stop()
            audioRecord?.release()
            audioRecord = null
            val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            configurePlaybackAudioRouting(audioManager)
        } catch (e: Exception) {
            Log.e(TAG, "Erro ao liberar áudio duplex: ${e.message}")
        }
    }

    private fun calculateRMS(buffer: ByteArray, length: Int): Double {
        var sumSquares = 0.0
        val numSamples = length / 2
        if (numSamples == 0) return 0.0
        for (i in 0 until numSamples) {
            val sample = (buffer[i * 2].toInt() and 0xFF) or (buffer[i * 2 + 1].toInt() shl 8)
            val signedSample = sample.toShort()
            sumSquares += (signedSample * signedSample).toDouble()
        }
        return sqrt(sumSquares / numSamples)
    }

    private fun writeWavHeader(wavFile: File, totalAudioLen: Long) {
        try {
            val totalDataLen = (totalAudioLen + 36).toInt()
            val channels = 1
            val byteRate = 16 * sampleRate * channels / 8
            val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN).apply {
                put("RIFF".toByteArray(Charsets.US_ASCII))
                putInt(totalDataLen)
                put("WAVEfmt ".toByteArray(Charsets.US_ASCII))
                putInt(16)
                putShort(1)
                putShort(channels.toShort())
                putInt(sampleRate)
                putInt(byteRate)
                putShort((channels * 16 / 8).toShort())
                putShort(16)
                put("data".toByteArray(Charsets.US_ASCII))
                putInt(totalAudioLen.toInt())
            }.array()
            RandomAccessFile(wavFile, "rw").use { raf ->
                raf.seek(0)
                raf.write(header)
            }
        } catch (_: Exception) {}
    }
}
