package com.arribavagaso.app

import android.content.Context
import android.content.Intent
import android.os.Build
import com.facebook.react.bridge.*

class RingingServiceModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName() = "RingingServiceControl"

    @ReactMethod
    fun start(stepGoal: Double, audioUri: String, promise: Promise) {
        val intent = Intent(reactApplicationContext, RingingService::class.java)
        intent.putExtra("stepGoal", stepGoal.toInt())
        intent.putExtra("audioUri", audioUri)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            reactApplicationContext.startForegroundService(intent)
        } else {
            reactApplicationContext.startService(intent)
        }
        promise.resolve(null)
    }

    @ReactMethod
    fun stop(promise: Promise) {
        val intent = Intent(reactApplicationContext, RingingService::class.java)
        intent.action = RingingService.ACTION_STOP
        reactApplicationContext.startService(intent)
        promise.resolve(null)
    }

    @ReactMethod
    fun getCurrentSteps(promise: Promise) {
        promise.resolve(RingingService.runningInstance?.currentSteps ?: 0)
    }
}
