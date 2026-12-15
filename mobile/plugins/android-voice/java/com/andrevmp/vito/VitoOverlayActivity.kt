package com.andrevmp.vito

import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import com.andrevmp.vito.assistant.VitoVoiceInteractionSession
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.bridge.Arguments
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.facebook.react.modules.core.DeviceEventManagerModule
import expo.modules.ReactActivityDelegateWrapper
import java.lang.ref.WeakReference

class VitoOverlayActivity : ReactActivity() {

    companion object {
        @Volatile
        var latestTriggerSource: String = "DEFAULT_ASSISTANT"

        @Volatile
        var latestScreenContext: String = ""

        @Volatile
        var activeInstance: WeakReference<VitoOverlayActivity>? = null
    }

    override fun getMainComponentName(): String = "VitoVoiceOverlay"

    override fun onCreate(savedInstanceState: Bundle?) {
        setTheme(R.style.Theme_App_Translucent)
        activeInstance = WeakReference(this)
        updateLaunchMetadata(intent)
        super.onCreate(null)

        window.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
        window.decorView.setBackgroundColor(Color.TRANSPARENT)
        window.setLayout(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        )

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        }
        window.addFlags(
            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
            WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
            WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
        )

        window.decorView.post {
            clearWhiteBackgrounds(window.decorView)
        }
    }

    override fun onResume() {
        super.onResume()
        activeInstance = WeakReference(this)
        window.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
        window.decorView.post {
            clearWhiteBackgrounds(window.decorView)
        }
        // Notifica a sessão de assistente que a Activity está visível, permitindo fechar o fundo
        VitoVoiceInteractionSession.notifyOverlayDisplayed()
    }

    override fun onDestroy() {
        super.onDestroy()
        if (activeInstance?.get() === this) {
            activeInstance = null
        }
        VitoVoiceInteractionSession.notifyOverlayClosed()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        updateLaunchMetadata(intent)
        emitOverlayIntentEvent()
    }

    private fun updateLaunchMetadata(intent: Intent?) {
        latestTriggerSource = intent?.getStringExtra("trigger_source") ?: "DEFAULT_ASSISTANT"
        latestScreenContext = intent?.getStringExtra("screen_context") ?: ""
    }

    private fun emitOverlayIntentEvent() {
        try {
            val app = application as? MainApplication
            val reactContext = app?.reactHost?.currentReactContext
                ?: try { reactNativeHost.reactInstanceManager.currentReactContext } catch (_: Exception) { null }
            if (reactContext != null && reactContext.hasActiveReactInstance()) {
                val payload = Arguments.createMap().apply {
                    putString("triggerSource", latestTriggerSource)
                    putString("screenContext", latestScreenContext)
                }
                reactContext
                    .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit("onVitoOverlayNewIntent", payload)
            }
        } catch (_: Exception) {}
    }

    private fun clearWhiteBackgrounds(view: View?) {
        if (view == null) return
        view.setBackgroundColor(Color.TRANSPARENT)
        if (view is ViewGroup) {
            for (i in 0 until view.childCount) {
                val child = view.getChildAt(i)
                if (child.javaClass.name.contains("React") || child.id == android.R.id.content || i == 0) {
                    child.setBackgroundColor(Color.TRANSPARENT)
                }
            }
        }
    }

    override fun createReactActivityDelegate(): ReactActivityDelegate {
        return ReactActivityDelegateWrapper(
            this,
            BuildConfig.IS_NEW_ARCHITECTURE_ENABLED,
            object : DefaultReactActivityDelegate(
                this,
                mainComponentName,
                fabricEnabled
            ) {
                override fun getLaunchOptions(): Bundle {
                    return Bundle().apply {
                        putString("triggerSource", intent?.getStringExtra("trigger_source") ?: latestTriggerSource)
                        putString("screenContext", intent?.getStringExtra("screen_context") ?: latestScreenContext)
                    }
                }
            }
        )
    }
}
