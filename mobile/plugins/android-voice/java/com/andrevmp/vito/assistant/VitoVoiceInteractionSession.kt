package com.andrevmp.vito.assistant

import android.app.ActivityOptions
import android.app.PendingIntent
import android.app.assist.AssistContent
import android.app.assist.AssistStructure
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.service.voice.VoiceInteractionSession
import android.util.Log
import android.view.View
import android.view.ViewGroup
import com.andrevmp.vito.VitoOverlayActivity
import java.lang.ref.WeakReference

class VitoVoiceInteractionSession(context: Context) : VoiceInteractionSession(context) {

    private var screenContextText: String? = null
    private val mainHandler = Handler(Looper.getMainLooper())

    companion object {
        private const val TAG = "VitoVoiceSession"
        private const val MAX_CONTEXT_LENGTH = 1500

        @Volatile
        var activeSession: WeakReference<VitoVoiceInteractionSession>? = null

        fun notifyOverlayDisplayed() {
            // Mantém a sessão de assistente ativa para que o Android não descarte a VitoOverlayActivity.
            Log.d(TAG, "VitoOverlayActivity exibida com sucesso na sessão ativa")
        }

        fun notifyOverlayClosed() {
            try {
                activeSession?.get()?.let { session ->
                    session.mainHandler.post {
                        try {
                            session.hide()
                        } catch (_: Exception) {}
                    }
                }
            } catch (_: Exception) {}
        }
    }

    override fun onCreate() {
        super.onCreate()
        activeSession = WeakReference(this)
        try {
            window?.window?.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
        } catch (e: Exception) {
            Log.w(TAG, "Falha ao tornar janela da sessão transparente: ${e.message}")
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        if (activeSession?.get() === this) {
            activeSession = null
        }
    }

    override fun onCreateContentView(): View {
        try {
            window?.window?.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
        } catch (_: Exception) {}
        return View(context).apply {
            setBackgroundColor(Color.TRANSPARENT)
            layoutParams = ViewGroup.LayoutParams(1, 1)
            alpha = 0f
        }
    }

    override fun onPrepareShow(args: Bundle?, showFlags: Int) {
        super.onPrepareShow(args, showFlags)
        setUiEnabled(false)
    }

    override fun onHandleAssist(
        data: Bundle?,
        structure: AssistStructure?,
        content: AssistContent?
    ) {
        super.onHandleAssist(data, structure, content)
        try {
            screenContextText = extractVisibleText(structure)
            Log.d(TAG, "Contexto de tela extraído: ${screenContextText?.take(100)}...")
        } catch (e: Exception) {
            Log.w(TAG, "Falha ao extrair contexto visual da tela: ${e.message}")
            screenContextText = ""
        }
    }

    override fun onShow(args: Bundle?, showFlags: Int) {
        super.onShow(args, showFlags)
        activeSession = WeakReference(this)
        try {
            val intent = Intent(context, VitoOverlayActivity::class.java).apply {
                addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_NO_ANIMATION
                )
                putExtra("trigger_source", "DEFAULT_ASSISTANT")
                putExtra("screen_context", screenContextText ?: "")
            }

            var launched = false
            // 1. Método oficial privilegiado do VoiceInteractionSession que concede isenção de BAL
            try {
                if (Build.VERSION.SDK_INT >= 34) {
                    val bOptions = ActivityOptions.makeBasic()
                    try {
                        val method = ActivityOptions::class.java.getMethod("setPendingIntentBackgroundActivityStartMode", Int::class.javaPrimitiveType)
                        method.invoke(bOptions, 1) // MODE_BACKGROUND_ACTIVITY_START_ALLOWED = 1
                    } catch (_: Exception) {}
                    startAssistantActivity(intent, bOptions.toBundle())
                } else {
                    startAssistantActivity(intent)
                }
                launched = true
                Log.d(TAG, "startAssistantActivity invocado com sucesso")
            } catch (e: Exception) {
                Log.w(TAG, "startAssistantActivity falhou, tentando fallback PendingIntent: ${e.message}")
            }

            // 2. Fallback via PendingIntent com permissão de início em segundo plano
            if (!launched) {
                try {
                    val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                    } else {
                        PendingIntent.FLAG_UPDATE_CURRENT
                    }
                    val pi = PendingIntent.getActivity(context, 1001, intent, flags)
                    val bOptions = ActivityOptions.makeBasic()
                    if (Build.VERSION.SDK_INT >= 34) {
                        try {
                            val method = ActivityOptions::class.java.getMethod("setPendingIntentBackgroundActivityStartMode", Int::class.javaPrimitiveType)
                            method.invoke(bOptions, 1)
                        } catch (_: Exception) {}
                    }
                    pi.send(context, 0, null, null, null, null, bOptions.toBundle())
                    launched = true
                    Log.d(TAG, "PendingIntent de assistente disparado com sucesso")
                } catch (e: Exception) {
                    Log.w(TAG, "PendingIntent falhou, tentando context.startActivity: ${e.message}")
                }
            }

            // 3. Fallback clássico
            if (!launched) {
                context.startActivity(intent)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Erro fatal ao abrir VitoOverlayActivity: ${e.message}")
        }
    }

    private fun extractVisibleText(structure: AssistStructure?): String {
        if (structure == null) return ""
        val sb = StringBuilder()
        for (i in 0 until structure.windowNodeCount) {
            val rootNode = structure.getWindowNodeAt(i).rootViewNode
            traverseNode(rootNode, sb)
            if (sb.length >= MAX_CONTEXT_LENGTH) break
        }
        return sb.toString().take(MAX_CONTEXT_LENGTH)
    }

    private fun traverseNode(node: AssistStructure.ViewNode, sb: StringBuilder) {
        if (sb.length >= MAX_CONTEXT_LENGTH) return
        if (!node.text.isNullOrBlank()) {
            sb.append(node.text).append(" ")
        }
        for (i in 0 until node.childCount) {
            traverseNode(node.getChildAt(i), sb)
        }
    }
}
