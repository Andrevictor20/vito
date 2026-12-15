package com.andrevmp.vito.bridge

import android.app.Activity
import android.app.role.RoleManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import com.andrevmp.vito.MainActivity
import com.andrevmp.vito.VitoOverlayActivity
import com.andrevmp.vito.assistant.VitoVoiceInteractionSession
import com.facebook.react.bridge.*

class VitoAssistantModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    companion object {
        const val NAME = "VitoAssistantModule"
    }

    override fun getName(): String = NAME

    @ReactMethod
    fun isVitoDefaultAssistant(promise: Promise) {
        try {
            val setting = Settings.Secure.getString(
                reactContext.contentResolver,
                "voice_interaction_service"
            )
            val isDefault = setting?.contains(reactContext.packageName) == true
            promise.resolve(isDefault)
        } catch (e: Exception) {
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun requestDefaultAssistantRole(promise: Promise) {
        try {
            val currentAct: Activity? = reactContext.currentActivity
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val roleManager = reactContext.getSystemService(Context.ROLE_SERVICE) as? RoleManager
                if (roleManager != null && roleManager.isRoleAvailable(RoleManager.ROLE_ASSISTANT)) {
                    val intent = roleManager.createRequestRoleIntent(RoleManager.ROLE_ASSISTANT)
                    if (currentAct != null) {
                        currentAct.startActivity(intent)
                    } else {
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        reactContext.startActivity(intent)
                    }
                    promise.resolve(true)
                    return
                }
            }

            val intent = Intent(Settings.ACTION_VOICE_INPUT_SETTINGS).apply {
                if (currentAct == null) {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            }
            if (currentAct != null) {
                currentAct.startActivity(intent)
            } else {
                reactContext.startActivity(intent)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ROLE_ERROR", e.message)
        }
    }

    @ReactMethod
    fun openAssistantSettings(promise: Promise) {
        try {
            val currentAct: Activity? = reactContext.currentActivity
            val intent = Intent(Settings.ACTION_VOICE_INPUT_SETTINGS).apply {
                if (currentAct == null) {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            }
            if (currentAct != null) {
                currentAct.startActivity(intent)
            } else {
                reactContext.startActivity(intent)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SETTINGS_ERROR", e.message)
        }
    }

    @ReactMethod
    fun getOverlayLaunchParams(promise: Promise) {
        try {
            val map = Arguments.createMap().apply {
                putString("triggerSource", VitoOverlayActivity.latestTriggerSource)
                putString("screenContext", VitoOverlayActivity.latestScreenContext)
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("PARAMS_ERROR", e.message)
        }
    }

    @ReactMethod
    fun closeOverlayActivity(promise: Promise) {
        try {
            VitoVoiceInteractionSession.notifyOverlayClosed()
            val act = (reactContext.currentActivity as? VitoOverlayActivity)
                ?: VitoOverlayActivity.activeInstance?.get()
            if (act != null) {
                act.runOnUiThread {
                    act.finish()
                    act.overridePendingTransition(0, 0)
                }
                promise.resolve(true)
                return
            }
            promise.resolve(false)
        } catch (e: Exception) {
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun openMainApp(promise: Promise) {
        openMainAppWithThread(null, promise)
    }

    @ReactMethod
    fun openMainAppWithThread(threadId: String?, promise: Promise) {
        try {
            if (!threadId.isNullOrBlank()) {
                val prefs = reactContext.getSharedPreferences("vito_voice_bridge", Context.MODE_PRIVATE)
                prefs.edit().putString("last_voice_thread_id", threadId).apply()
            }
            val act = (reactContext.currentActivity as? VitoOverlayActivity)
                ?: VitoOverlayActivity.activeInstance?.get()
            val intent = Intent(reactContext, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                if (!threadId.isNullOrBlank()) {
                    putExtra("voice_thread_id", threadId)
                }
            }
            reactContext.startActivity(intent)
            if (act != null) {
                act.runOnUiThread {
                    act.finish()
                }
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("OPEN_APP_ERROR", e.message)
        }
    }

    @ReactMethod
    fun syncVoiceBridgeCredentials(baseUrl: String, token: String?) {
        try {
            val prefs = reactContext.getSharedPreferences("vito_voice_bridge", Context.MODE_PRIVATE)
            prefs.edit()
                .putString("base_url", baseUrl)
                .putString("auth_token", token ?: "")
                .apply()
        } catch (_: Exception) {}
    }
}
